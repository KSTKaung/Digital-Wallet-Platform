package com.portfolio.wallet.admin.application;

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
import jakarta.validation.Validator;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.net.InetAddress;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The ADMIN customer search and the status read (documentations/06 MVP-ADR-29; doc 08 §4L, F9,
 * B-Q1…B-Q5, B-Q8).
 *
 * <h2>Search: one transaction</h2>
 *
 * <ol>
 *   <li>The D14 timeouts, then the admin's advisory lock, in statements of their own (MVP-ADR-20
 *       Y1), so concurrent searches by one admin are serialised and cannot exceed the limit.
 *   <li>The sliding window (limit and window from {@link CustomerSearchProperties}): over the limit
 *       is {@code 429 RATE_LIMITED} with {@code Retry-After} until the oldest attempt leaves the
 *       window; nothing is recorded or audited (B-Q5).
 *   <li>The attempt is recorded: every request that reaches the service counts, a {@code 400}
 *       included (B-Q5). So the input is validated <b>after</b> counting: exactly one of email and
 *       wallet number; the email's format (as registration checks it); the wallet number's format,
 *       11 ASCII digits (the lookup's first step, X2).
 *   <li>The customer is resolved: the email in its canonical form, the wallet number exactly, with
 *       a wrong check digit a miss without a wallet query (X2), and a wallet in any status. A
 *       missing account or wallet, a staff account and a {@code PENDING_VERIFICATION} account are
 *       all the identical {@code 404} of {@link ApiException#notFound()} (MVP-ADR-19, B-Q3). A
 *       {@code FROZEN} or {@code SUSPENDED} account is shown with its real status.
 *   <li>One {@code CUSTOMER_SEARCH} audit row per counted search (AC 6): resource {@code CUSTOMER},
 *       the customer id when found, {@code newValue {by, outcome}} with {@code by} {@code EMAIL},
 *       {@code WALLET_NUMBER}, or for a request without exactly one field {@code NONE} or {@code
 *       BOTH}, and {@code outcome} {@code FOUND} ({@code SUCCESS}), {@code NOT_FOUND} or {@code
 *       INVALID} (both {@code FAILURE}). Never the email or the wallet number.
 * </ol>
 *
 * The outcome becomes a response or an exception only after the commit, so the attempt and its
 * audit row stay whatever the answer.
 *
 * <h2>Status read</h2>
 *
 * {@link #walletRead} returns the same summary by customer id, for reading the wallet's status
 * again after a freeze (B-Q4). Not counted by the search limit; audited as {@code
 * CUSTOMER_WALLET_READ} ({@code by} {@code CUSTOMER_ID}); the same identical {@code 404}.
 *
 * <p>No search term, and no customer id next to one, is ever logged (AC 9).
 */
@Service
public class CustomerSearchService {

  static final String SEARCH = "CUSTOMER_SEARCH";
  static final String WALLET_READ = "CUSTOMER_WALLET_READ";
  static final String CUSTOMER = "CUSTOMER";
  static final String EXACTLY_ONE = "email, walletNumber: exactly one of them is required";
  static final String INVALID_EMAIL = "email: must be a well-formed email address";
  static final String INVALID_WALLET_NUMBER = "walletNumber: must be 11 digits";

  private static final Logger log = LoggerFactory.getLogger(CustomerSearchService.class);

  private final CustomerSearchAttemptRepository attempts;
  private final AccountDirectory accounts;
  private final WalletDirectory wallets;
  private final CustomerSummaries customers;
  private final AuditService audit;
  private final CustomerSearchProperties properties;
  private final Validator validator;
  private final TransactionTemplate transactions;
  private final TransactionTimeouts timeouts;

  public CustomerSearchService(
      CustomerSearchAttemptRepository attempts,
      AccountDirectory accounts,
      WalletDirectory wallets,
      CustomerSummaries customers,
      AuditService audit,
      CustomerSearchProperties properties,
      Validator validator,
      PlatformTransactionManager transactionManager,
      TransactionTimeouts timeouts) {
    this.attempts = Objects.requireNonNull(attempts, "attempts");
    this.accounts = Objects.requireNonNull(accounts, "accounts");
    this.wallets = Objects.requireNonNull(wallets, "wallets");
    this.customers = Objects.requireNonNull(customers, "customers");
    this.audit = Objects.requireNonNull(audit, "audit");
    this.properties = Objects.requireNonNull(properties, "properties");
    this.validator = Objects.requireNonNull(validator, "validator");
    this.transactions = new TransactionTemplate(transactionManager);
    this.timeouts = Objects.requireNonNull(timeouts, "timeouts");
  }

  /**
   * @param adminId the ADMIN, the JWT subject
   * @param email the exact email, or null
   * @param walletNumber the exact wallet number, or null
   * @param clientIp recorded in the audit row; may be null
   * @throws ApiException {@code VALIDATION_ERROR} (counted and audited) or the identical {@code
   *     NOT_FOUND}
   * @throws RateLimitedException over the limit (neither counted nor audited)
   */
  public CustomerSearchSummary search(
      UUID adminId, String email, String walletNumber, InetAddress clientIp) {
    Objects.requireNonNull(adminId, "adminId");
    Outcome outcome =
        Objects.requireNonNull(
            transactions.execute(status -> attempt(adminId, email, walletNumber, clientIp)));
    return outcome.result();
  }

  /**
   * @param adminId the ADMIN, the JWT subject
   * @param clientIp recorded in the audit row; may be null
   * @throws ApiException the identical {@code NOT_FOUND}
   */
  public CustomerSearchSummary walletRead(UUID adminId, UUID customerId, InetAddress clientIp) {
    Objects.requireNonNull(adminId, "adminId");
    Objects.requireNonNull(customerId, "customerId");
    Outcome outcome =
        Objects.requireNonNull(
            transactions.execute(
                status -> {
                  Optional<CustomerSearchSummary> found =
                      accounts.findById(customerId).flatMap(account -> summary(account, null));
                  audit.record(entry(WALLET_READ, adminId, clientIp, By.CUSTOMER_ID, found));
                  return found.<Outcome>map(Outcome.Found::new).orElse(Outcome.NotFound.INSTANCE);
                }));
    return outcome.result();
  }

  private Outcome attempt(UUID adminId, String email, String walletNumber, InetAddress clientIp) {
    // D14: bounds the advisory-lock wait below; the first statement.
    timeouts.apply();
    attempts.lock(adminId);
    WindowCount window = attempts.count(adminId, properties.window().toSeconds());
    if (window.count() >= properties.limit()) {
      // The admin id stays out of the log, as the lookup's (X3).
      log.warn("Refused a customer search by the rate limit");
      return new Outcome.Limited(window.secondsUntilOldestLeaves());
    }
    // Every request that reaches the service counts, 400 included (B-Q5). Inserted by a statement
    // after the lock and the count, so its stamp keeps Y1.
    attempts.insert(adminId);

    Query query = Query.of(email, walletNumber);
    String invalid = invalidReason(query);
    if (invalid != null) {
      audit.record(invalidEntry(adminId, clientIp, query.by()));
      return new Outcome.Invalid(invalid);
    }
    Optional<CustomerSearchSummary> found =
        query.by() == By.EMAIL ? byEmail(query.email()) : byWalletNumber(query.walletNumber());
    audit.record(entry(SEARCH, adminId, clientIp, query.by(), found));
    return found.<Outcome>map(Outcome.Found::new).orElse(Outcome.NotFound.INSTANCE);
  }

  /** The validation after counting (B-Q5); messages name the field, never the value. */
  private String invalidReason(Query query) {
    return switch (query.by()) {
      case NONE, BOTH -> EXACTLY_ONE;
      case EMAIL ->
          validator.validateValue(EmailField.class, "email", query.email()).isEmpty()
              ? null
              : INVALID_EMAIL;
      case WALLET_NUMBER ->
          WalletDirectory.hasValidNumberFormat(query.walletNumber()) ? null : INVALID_WALLET_NUMBER;
      case CUSTOMER_ID -> throw new IllegalStateException("not a search field");
    };
  }

  private Optional<CustomerSearchSummary> byEmail(String email) {
    return accounts.findByEmail(email).flatMap(account -> summary(account, null));
  }

  private Optional<CustomerSearchSummary> byWalletNumber(String walletNumber) {
    return wallets
        .findByNumber(walletNumber)
        .flatMap(
            wallet ->
                accounts
                    .findById(wallet.customerId())
                    .flatMap(account -> summary(account, wallet)));
  }

  /**
   * The summary of a searchable account: a customer's that has been verified (B-Q3). Staff and
   * {@code PENDING_VERIFICATION} accounts are not found.
   *
   * @param wallet the wallet already found by number, or null to read the customer's own
   */
  private Optional<CustomerSearchSummary> summary(AccountView account, WalletSummaryView wallet) {
    if (!account.isCustomer() || account.isPendingVerification()) {
      return Optional.empty();
    }
    Optional<CustomerSummaryView> customer = customers.find(account.id());
    if (customer.isEmpty()) {
      return Optional.empty();
    }
    WalletSummaryView own =
        wallet != null ? wallet : wallets.findByCustomer(account.id()).orElse(null);
    return Optional.of(
        new CustomerSearchSummary(
            account.id(),
            customer.get().maskedEmail(),
            customer.get().maskedLegalName(),
            account.status(),
            customer.get().kycStatus(),
            own == null
                ? null
                : new CustomerSearchSummary.Wallet(
                    own.maskedWalletNumber(), own.status(), own.tier(), own.createdAt())));
  }

  private static AuditEntry entry(
      String action,
      UUID adminId,
      InetAddress clientIp,
      By by,
      Optional<CustomerSearchSummary> found) {
    return AuditEntry.of(
            ActorType.STAFF,
            action,
            CUSTOMER,
            found.isPresent() ? AuditResult.SUCCESS : AuditResult.FAILURE)
        .withActor(adminId)
        .withResourceId(found.map(summary -> summary.customerId().toString()).orElse(null))
        .withClientIp(clientIp)
        .withNewValue(
            Map.of("by", by.name(), "outcome", found.isPresent() ? "FOUND" : "NOT_FOUND"));
  }

  private static AuditEntry invalidEntry(UUID adminId, InetAddress clientIp, By by) {
    return AuditEntry.of(ActorType.STAFF, SEARCH, CUSTOMER, AuditResult.FAILURE)
        .withActor(adminId)
        .withClientIp(clientIp)
        .withNewValue(Map.of("by", by.name(), "outcome", "INVALID"));
  }

  /** What a request searched by, as recorded in the audit row. */
  enum By {
    EMAIL,
    WALLET_NUMBER,
    /** Neither field given. */
    NONE,
    /** Both fields given. */
    BOTH,
    /** The status read's path id. */
    CUSTOMER_ID
  }

  /**
   * The request's fields: a null or blank field is not given. The email is taken without leading
   * and trailing whitespace, so a pasted address with a stray space still matches; the wallet
   * number is taken as it is, exactly as the lookup takes it.
   */
  record Query(By by, String email, String walletNumber) {

    static Query of(String email, String walletNumber) {
      boolean hasEmail = email != null && !email.isBlank();
      boolean hasNumber = walletNumber != null && !walletNumber.isBlank();
      if (hasEmail && hasNumber) {
        return new Query(By.BOTH, null, null);
      }
      if (hasEmail) {
        return new Query(By.EMAIL, email.strip(), null);
      }
      if (hasNumber) {
        return new Query(By.WALLET_NUMBER, null, walletNumber);
      }
      return new Query(By.NONE, null, null);
    }

    @Override
    public String toString() {
      return "Query[by=" + by + "]";
    }
  }

  /**
   * The email rules of registration ({@code auth.web.RegisterRequest}): a well-formed address of at
   * most 254 characters (the size of {@code auth.users.email}) without control or surrogate
   * characters, exactly as registration accepts it, so every registered address can be searched for
   * (code review Minor 2). Validated with {@link Validator#validateValue}, never instantiated.
   */
  record EmailField(@Email @Size(max = 254) @Pattern(regexp = "[^\\p{Cc}\\p{Cs}]*") String email) {}

  /** Turned into a response or an exception only after the commit, so the attempt stays. */
  private sealed interface Outcome {

    CustomerSearchSummary result();

    record Found(CustomerSearchSummary summary) implements Outcome {
      @Override
      public CustomerSearchSummary result() {
        return summary;
      }
    }

    record Limited(long retryAfterSeconds) implements Outcome {
      @Override
      public CustomerSearchSummary result() {
        throw new RateLimitedException(retryAfterSeconds);
      }
    }

    record Invalid(String message) implements Outcome {
      @Override
      public CustomerSearchSummary result() {
        throw new ApiException(ErrorCode.VALIDATION_ERROR, message);
      }
    }

    enum NotFound implements Outcome {
      INSTANCE;

      @Override
      public CustomerSearchSummary result() {
        throw ApiException.notFound();
      }
    }
  }
}
