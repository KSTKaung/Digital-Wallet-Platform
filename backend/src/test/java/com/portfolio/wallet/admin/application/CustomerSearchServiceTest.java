package com.portfolio.wallet.admin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.admin.persistence.CustomerSearchAttemptRepository;
import com.portfolio.wallet.admin.persistence.CustomerSearchAttemptRepository.WindowCount;
import com.portfolio.wallet.audit.application.ActorType;
import com.portfolio.wallet.audit.application.AuditEntry;
import com.portfolio.wallet.audit.application.AuditResult;
import com.portfolio.wallet.audit.application.AuditService;
import com.portfolio.wallet.auth.application.AccountDirectory;
import com.portfolio.wallet.auth.application.AccountView;
import com.portfolio.wallet.common.database.TransactionTimeouts;
import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.error.RateLimitedException;
import com.portfolio.wallet.user.application.CustomerSummaries;
import com.portfolio.wallet.user.application.CustomerSummaryView;
import com.portfolio.wallet.wallet.application.WalletDirectory;
import com.portfolio.wallet.wallet.application.WalletSummaryView;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.net.InetAddress;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

/** Rules of {@link CustomerSearchService} (documentations/06 MVP-ADR-29; doc 08 §4L). */
@ExtendWith(OutputCaptureExtension.class)
class CustomerSearchServiceTest {

  private static final Validator VALIDATOR =
      Validation.buildDefaultValidatorFactory().getValidator();

  private static final UUID ADMIN = UUID.randomUUID();
  private static final UUID CUSTOMER = UUID.randomUUID();
  private static final String EMAIL = "somchai.marker@example.com";
  private static final String NUMBER = "12345678903";
  private static final Instant CREATED = Instant.parse("2026-12-01T03:00:00Z");
  private static final InetAddress IP = InetAddress.getLoopbackAddress();

  private final CustomerSearchAttemptRepository attempts =
      mock(CustomerSearchAttemptRepository.class);
  private final AccountDirectory accounts = mock(AccountDirectory.class);
  private final WalletDirectory wallets = mock(WalletDirectory.class);
  private final CustomerSummaries customers = mock(CustomerSummaries.class);
  private final AuditService audit = mock(AuditService.class);
  private final PlatformTransactionManager transactions = mock(PlatformTransactionManager.class);
  private final TransactionTimeouts timeouts = mock(TransactionTimeouts.class);

  private final CustomerSearchService service =
      new CustomerSearchService(
          attempts,
          accounts,
          wallets,
          customers,
          audit,
          new CustomerSearchProperties(
              10,
              Duration.ofMinutes(1),
              new CustomerSearchProperties.Purge(true, Duration.ofHours(1), 100)),
          VALIDATOR,
          transactions,
          timeouts);

  private static AccountView account(String role, String status) {
    return new AccountView(CUSTOMER, role, status);
  }

  private static WalletSummaryView wallet(String status) {
    return new WalletSummaryView(CUSTOMER, "*******8903", status, "BASIC", CREATED);
  }

  @BeforeEach
  void setUp() {
    when(transactions.getTransaction(any())).thenAnswer(i -> new SimpleTransactionStatus());
    when(attempts.count(any(), anyLong())).thenReturn(new WindowCount(0, 0));
    when(accounts.findByEmail(EMAIL)).thenReturn(Optional.of(account("CUSTOMER", "ACTIVE")));
    when(accounts.findById(CUSTOMER)).thenReturn(Optional.of(account("CUSTOMER", "ACTIVE")));
    when(customers.find(CUSTOMER))
        .thenReturn(
            Optional.of(new CustomerSummaryView("s***@example.com", "Somchai J.", "APPROVED")));
    when(wallets.findByCustomer(CUSTOMER)).thenReturn(Optional.of(wallet("ACTIVE")));
    when(wallets.findByNumber(NUMBER)).thenReturn(Optional.of(wallet("FROZEN")));
  }

  private AuditEntry onlyAuditEntry() {
    ArgumentCaptor<AuditEntry> entry = ArgumentCaptor.forClass(AuditEntry.class);
    verify(audit).record(entry.capture());
    return entry.getValue();
  }

  private static void assertCode(Runnable call, ErrorCode code, String message) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(code);
              if (message != null) {
                assertThat(e.getMessage()).isEqualTo(message);
              }
            });
  }

  private static void assertNotFound(Runnable call) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              ApiException generic = ApiException.notFound();
              assertThat(e.errorCode()).isEqualTo(generic.errorCode());
              assertThat(e.getMessage()).isEqualTo(generic.getMessage());
            });
  }

  // Found -------------------------------------------------------------------------------------

  @Test
  void aCustomerFoundByEmailIsCountedAuditedAndMaskedInLockOrder() {
    CustomerSearchSummary summary = service.search(ADMIN, "  " + EMAIL + " ", null, IP);

    assertThat(summary.customerId()).isEqualTo(CUSTOMER);
    assertThat(summary.maskedEmail()).isEqualTo("s***@example.com");
    assertThat(summary.maskedLegalName()).isEqualTo("Somchai J.");
    assertThat(summary.accountStatus()).isEqualTo("ACTIVE");
    assertThat(summary.kycStatus()).isEqualTo("APPROVED");
    assertThat(summary.wallet())
        .isEqualTo(new CustomerSearchSummary.Wallet("*******8903", "ACTIVE", "BASIC", CREATED));
    InOrder order = inOrder(timeouts, attempts, accounts, audit);
    order.verify(timeouts).apply();
    order.verify(attempts).lock(ADMIN);
    order.verify(attempts).count(ADMIN, 60);
    order.verify(attempts).insert(ADMIN);
    // The email without its surrounding whitespace; auth canonicalises it.
    order.verify(accounts).findByEmail(EMAIL);
    order.verify(audit).record(any());

    AuditEntry entry = onlyAuditEntry();
    assertThat(entry.actorType()).isEqualTo(ActorType.STAFF);
    assertThat(entry.actorId()).isEqualTo(ADMIN);
    assertThat(entry.action()).isEqualTo("CUSTOMER_SEARCH");
    assertThat(entry.resource()).isEqualTo("CUSTOMER");
    assertThat(entry.resourceId()).isEqualTo(CUSTOMER.toString());
    assertThat(entry.result()).isEqualTo(AuditResult.SUCCESS);
    assertThat(entry.clientIp()).isEqualTo(IP);
    assertThat(entry.newValue()).isEqualTo(Map.of("by", "EMAIL", "outcome", "FOUND"));
    assertThat(entry.toString()).doesNotContain(EMAIL);
  }

  @Test
  void aWalletFoundByNumberIsShownWithItsRealStatusAndItsOwner() {
    CustomerSearchSummary summary = service.search(ADMIN, null, NUMBER, IP);

    assertThat(summary.customerId()).isEqualTo(CUSTOMER);
    assertThat(summary.wallet().status()).isEqualTo("FROZEN");
    verify(wallets, never()).findByCustomer(any());
    verify(accounts).findById(CUSTOMER);
    assertThat(onlyAuditEntry().newValue())
        .isEqualTo(Map.of("by", "WALLET_NUMBER", "outcome", "FOUND"));
  }

  @Test
  void aCustomerWithoutAWalletHasANullWallet() {
    when(wallets.findByCustomer(CUSTOMER)).thenReturn(Optional.empty());
    when(customers.find(CUSTOMER))
        .thenReturn(Optional.of(new CustomerSummaryView("s***@example.com", null, "NONE")));

    CustomerSearchSummary summary = service.search(ADMIN, EMAIL, null, IP);

    assertThat(summary.wallet()).isNull();
    assertThat(summary.maskedLegalName()).isNull();
    assertThat(summary.kycStatus()).isEqualTo("NONE");
  }

  @ParameterizedTest
  @ValueSource(strings = {"FROZEN", "SUSPENDED"})
  void aCustomerWhoseAccountIsNotActiveIsShownWithItsRealStatus(String status) {
    when(accounts.findByEmail(EMAIL)).thenReturn(Optional.of(account("CUSTOMER", status)));

    assertThat(service.search(ADMIN, EMAIL, null, IP).accountStatus()).isEqualTo(status);
  }

  @Test
  void aBlankFieldCountsAsNotGiven() {
    service.search(ADMIN, "   ", NUMBER, IP);

    verify(wallets).findByNumber(NUMBER);
    assertThat(onlyAuditEntry().newValue()).containsEntry("by", "WALLET_NUMBER");
  }

  // Not found: the identical 404 --------------------------------------------------------------

  @Test
  void anUnknownEmailIsTheIdenticalNotFoundCountedAndAuditedWithoutAResourceId() {
    when(accounts.findByEmail(EMAIL)).thenReturn(Optional.empty());

    assertNotFound(() -> service.search(ADMIN, EMAIL, null, IP));

    verify(attempts).insert(ADMIN);
    AuditEntry entry = onlyAuditEntry();
    assertThat(entry.result()).isEqualTo(AuditResult.FAILURE);
    assertThat(entry.resourceId()).isNull();
    assertThat(entry.newValue()).isEqualTo(Map.of("by", "EMAIL", "outcome", "NOT_FOUND"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"ADMIN", "COMPLIANCE_OFFICER"})
  void aStaffAccountIsNotFound(String role) {
    when(accounts.findByEmail(EMAIL)).thenReturn(Optional.of(account(role, "ACTIVE")));

    assertNotFound(() -> service.search(ADMIN, EMAIL, null, IP));

    verifyNoInteractions(customers);
    assertThat(onlyAuditEntry().newValue()).containsEntry("outcome", "NOT_FOUND");
  }

  @Test
  void anUnverifiedAccountIsNotFound() {
    when(accounts.findByEmail(EMAIL))
        .thenReturn(Optional.of(account("CUSTOMER", "PENDING_VERIFICATION")));

    assertNotFound(() -> service.search(ADMIN, EMAIL, null, IP));

    verifyNoInteractions(customers);
  }

  @Test
  void anUnknownWalletNumberIsNotFound() {
    when(wallets.findByNumber(NUMBER)).thenReturn(Optional.empty());

    assertNotFound(() -> service.search(ADMIN, null, NUMBER, IP));

    verify(accounts, never()).findById(any());
    assertThat(onlyAuditEntry().newValue())
        .isEqualTo(Map.of("by", "WALLET_NUMBER", "outcome", "NOT_FOUND"));
  }

  @Test
  void aWalletWhoseOwnerHasNoAccountIsNotFound() {
    when(accounts.findById(CUSTOMER)).thenReturn(Optional.empty());

    assertNotFound(() -> service.search(ADMIN, null, NUMBER, IP));
  }

  @Test
  void anAccountWithoutContactDetailsIsNotFound() {
    when(customers.find(CUSTOMER)).thenReturn(Optional.empty());

    assertNotFound(() -> service.search(ADMIN, EMAIL, null, IP));
  }

  // Validation after counting (B-Q5) ----------------------------------------------------------

  @Test
  void bothFieldsAreA400CountedAndAuditedAsInvalid() {
    assertCode(
        () -> service.search(ADMIN, EMAIL, NUMBER, IP),
        ErrorCode.VALIDATION_ERROR,
        CustomerSearchService.EXACTLY_ONE);

    verify(attempts).insert(ADMIN);
    verifyNoInteractions(accounts, wallets, customers);
    AuditEntry entry = onlyAuditEntry();
    assertThat(entry.action()).isEqualTo("CUSTOMER_SEARCH");
    assertThat(entry.result()).isEqualTo(AuditResult.FAILURE);
    assertThat(entry.resourceId()).isNull();
    assertThat(entry.newValue()).isEqualTo(Map.of("by", "BOTH", "outcome", "INVALID"));
  }

  @Test
  void neitherFieldIsA400CountedAndAuditedAsInvalid() {
    assertCode(
        () -> service.search(ADMIN, null, " ", IP),
        ErrorCode.VALIDATION_ERROR,
        CustomerSearchService.EXACTLY_ONE);

    verify(attempts).insert(ADMIN);
    assertThat(onlyAuditEntry().newValue()).isEqualTo(Map.of("by", "NONE", "outcome", "INVALID"));
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "not-an-email",
        "two@@example.com",
        "space inside@example.com",
        "nul\u0000@example.com"
      })
  void aMalformedEmailIsA400NamingTheFieldCountedAndAudited(String email) {
    assertCode(
        () -> service.search(ADMIN, email, null, IP),
        ErrorCode.VALIDATION_ERROR,
        CustomerSearchService.INVALID_EMAIL);

    verify(attempts).insert(ADMIN);
    verifyNoInteractions(accounts);
    assertThat(onlyAuditEntry().newValue()).isEqualTo(Map.of("by", "EMAIL", "outcome", "INVALID"));
  }

  @Test
  void aFormatCharacterThatRegistrationAcceptsIsSearchedFor() {
    String email = "zero\u200Bwidth@example.com";
    when(accounts.findByEmail(email)).thenReturn(Optional.empty());

    assertCode(() -> service.search(ADMIN, email, null, IP), ErrorCode.NOT_FOUND, null);

    verify(accounts).findByEmail(email);
  }

  @Test
  void anEmailOverTheColumnSizeIsA400() {
    // 320 characters, each part within the address rules: only the size refuses it.
    String email = "a".repeat(64) + "@" + ("b".repeat(63) + ".").repeat(3) + "c".repeat(63);

    assertCode(
        () -> service.search(ADMIN, email, null, IP),
        ErrorCode.VALIDATION_ERROR,
        CustomerSearchService.INVALID_EMAIL);
  }

  @ParameterizedTest
  @ValueSource(
      strings = {"1234567890", "123456789012", "1234567890a", "١٢٣٤٥٦٧٨٩٠١", " 12345678903"})
  void aWalletNumberThatIsNot11AsciiDigitsIsA400NamingTheFieldCountedAndAudited(String number) {
    assertCode(
        () -> service.search(ADMIN, null, number, IP),
        ErrorCode.VALIDATION_ERROR,
        CustomerSearchService.INVALID_WALLET_NUMBER);

    verify(attempts).insert(ADMIN);
    verifyNoInteractions(wallets);
    assertThat(onlyAuditEntry().newValue())
        .isEqualTo(Map.of("by", "WALLET_NUMBER", "outcome", "INVALID"));
  }

  @Test
  void validationMessagesNameTheFieldNeverTheValue() {
    assertThat(CustomerSearchService.INVALID_EMAIL).startsWith("email:");
    assertThat(CustomerSearchService.INVALID_WALLET_NUMBER).startsWith("walletNumber:");
    assertThat(CustomerSearchService.EXACTLY_ONE).startsWith("email, walletNumber:");
  }

  // Rate limit (F9, B-Q8) ---------------------------------------------------------------------

  @Test
  void overTheLimitIs429WithRetryAfterAndNeitherCountedNorAudited(CapturedOutput output) {
    when(attempts.count(any(), anyLong())).thenReturn(new WindowCount(10, 37));

    assertThatThrownBy(() -> service.search(ADMIN, EMAIL, null, IP))
        .isInstanceOfSatisfying(
            RateLimitedException.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(ErrorCode.RATE_LIMITED);
              assertThat(e.retryAfterSeconds()).isEqualTo(37);
            });

    verify(attempts, never()).insert(any());
    verifyNoInteractions(audit, accounts, wallets, customers);
    assertThat(output.getAll())
        .contains("Refused a customer search by the rate limit")
        .doesNotContain(ADMIN.toString(), EMAIL);
  }

  @Test
  void aRequestOverTheLimitIsRefusedEvenWhenItsInputIsInvalid() {
    when(attempts.count(any(), anyLong())).thenReturn(new WindowCount(10, 5));

    assertThatThrownBy(() -> service.search(ADMIN, null, null, IP))
        .isInstanceOf(RateLimitedException.class);
    verify(attempts, never()).insert(any());
    verifyNoInteractions(audit);
  }

  @Test
  void theNinthAndTenthSearchesStillPass() {
    when(attempts.count(any(), anyLong())).thenReturn(new WindowCount(9, 12));

    assertThat(service.search(ADMIN, EMAIL, null, IP).customerId()).isEqualTo(CUSTOMER);
    verify(attempts).insert(ADMIN);
  }

  @Test
  void theRetryAfterIsAtLeastOneSecond() {
    when(attempts.count(any(), anyLong())).thenReturn(new WindowCount(10, 0));

    assertThatThrownBy(() -> service.search(ADMIN, EMAIL, null, IP))
        .isInstanceOfSatisfying(
            RateLimitedException.class, e -> assertThat(e.retryAfterSeconds()).isEqualTo(1));
  }

  @Test
  void nothingLogsTheSearchTerms(CapturedOutput output) {
    service.search(ADMIN, EMAIL, null, IP);
    service.search(ADMIN, null, NUMBER, IP);
    when(accounts.findByEmail(EMAIL)).thenReturn(Optional.empty());
    assertNotFound(() -> service.search(ADMIN, EMAIL, null, IP));

    assertThat(output.getAll()).doesNotContain(EMAIL, NUMBER, CUSTOMER.toString());
  }

  // Status read (B-Q4) ------------------------------------------------------------------------

  @Test
  void theStatusReadIsNotLimitedAndIsAuditedAsAWalletRead() {
    CustomerSearchSummary summary = service.walletRead(ADMIN, CUSTOMER, IP);

    assertThat(summary.wallet().status()).isEqualTo("ACTIVE");
    verifyNoInteractions(attempts);
    AuditEntry entry = onlyAuditEntry();
    assertThat(entry.action()).isEqualTo("CUSTOMER_WALLET_READ");
    assertThat(entry.resource()).isEqualTo("CUSTOMER");
    assertThat(entry.resourceId()).isEqualTo(CUSTOMER.toString());
    assertThat(entry.result()).isEqualTo(AuditResult.SUCCESS);
    assertThat(entry.newValue()).isEqualTo(Map.of("by", "CUSTOMER_ID", "outcome", "FOUND"));
  }

  @Test
  void theStatusReadOfAnUnknownCustomerIsTheIdenticalNotFoundAndAudited() {
    UUID unknown = UUID.randomUUID();
    when(accounts.findById(unknown)).thenReturn(Optional.empty());

    assertNotFound(() -> service.walletRead(ADMIN, unknown, IP));

    AuditEntry entry = onlyAuditEntry();
    assertThat(entry.result()).isEqualTo(AuditResult.FAILURE);
    assertThat(entry.resourceId()).isNull();
    assertThat(entry.newValue()).isEqualTo(Map.of("by", "CUSTOMER_ID", "outcome", "NOT_FOUND"));
  }

  @Test
  void theStatusReadOfAStaffOrUnverifiedAccountIsNotFound() {
    when(accounts.findById(CUSTOMER)).thenReturn(Optional.of(account("ADMIN", "ACTIVE")));
    assertNotFound(() -> service.walletRead(ADMIN, CUSTOMER, IP));

    when(accounts.findById(CUSTOMER))
        .thenReturn(Optional.of(account("CUSTOMER", "PENDING_VERIFICATION")));
    assertNotFound(() -> service.walletRead(ADMIN, CUSTOMER, IP));
  }

  // Values that leave the service -------------------------------------------------------------

  @Test
  void neitherTheQueryNorTheSummaryPrintsAnythingButIds() {
    assertThat(CustomerSearchService.Query.of(EMAIL, null).toString()).isEqualTo("Query[by=EMAIL]");
    CustomerSearchSummary summary = service.search(ADMIN, EMAIL, null, IP);
    assertThat(summary.toString()).doesNotContain("s***", "Somchai", "8903");
  }
}
