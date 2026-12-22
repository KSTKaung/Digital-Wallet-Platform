package com.portfolio.wallet.audit.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.entry;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.audit.persistence.AuditLogCriteria;
import com.portfolio.wallet.audit.persistence.AuditLogRecord;
import com.portfolio.wallet.audit.persistence.AuditLogRepository;
import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import java.net.InetAddress;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;

/** {@link AuditLogReadService} (documentations/06 MVP-ADR-28; doc 08 §4K.4 criteria 2–7). */
class AuditLogReadServiceTest {

  private static final Instant NOW = Instant.parse("2026-12-21T05:00:00Z");
  private static final String FROM = "2026-12-20T00:00:00+07:00";
  private static final UUID STAFF = UUID.randomUUID();
  private static final String UUID_TEXT = "3f2b8a6e-1c4d-4e5f-9a7b-0c1d2e3f4a5b";

  private final AuditLogRepository repository = mock(AuditLogRepository.class);
  private final AuditService audit = mock(AuditService.class);
  private final AuditLogReadService service =
      new AuditLogReadService(repository, audit, Clock.fixed(NOW, ZoneOffset.UTC));
  private InetAddress ip;

  @BeforeEach
  void setUp() throws Exception {
    ip = InetAddress.getByName("192.0.2.7");
    // Enough rows that every page these tests ask for exists, so the page query runs.
    when(repository.count(any())).thenReturn(1_000L);
    when(repository.search(any(), anyInt(), anyLong())).thenReturn(List.of());
  }

  private static AuditLogFilter range(String from, String to) {
    return new AuditLogFilter(from, to, null, null, null, null, null);
  }

  private static AuditLogFilter fromOnly() {
    return range(FROM, null);
  }

  private AuditLogPage search(AuditCategory category, AuditLogFilter filter) {
    return service.search(category, STAFF, ip, filter, 0, 20);
  }

  private AuditLogCriteria criteria() {
    ArgumentCaptor<AuditLogCriteria> criteria = ArgumentCaptor.forClass(AuditLogCriteria.class);
    verify(repository).search(criteria.capture(), anyInt(), anyLong());
    return criteria.getValue();
  }

  private AuditEntry recorded() {
    ArgumentCaptor<AuditEntry> entry = ArgumentCaptor.forClass(AuditEntry.class);
    verify(audit).record(entry.capture());
    return entry.getValue();
  }

  private void assertRefused(Runnable call, String field) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(ErrorCode.VALIDATION_ERROR);
              assertThat(e.getMessage()).startsWith(field + ":");
            });
    verifyNoInteractions(repository, audit);
  }

  // Category (criterion 2) ----------------------------------------------------------------------

  @ParameterizedTest
  @ValueSource(strings = {"ADMIN", "COMPLIANCE_OFFICER"})
  void everyQueryIsLimitedToTheCallersCategory(AuditCategory category) {
    service.search(
        category,
        STAFF,
        ip,
        new AuditLogFilter(FROM, null, null, "WALLET", UUID_TEXT, UUID_TEXT, "SUCCESS"),
        1,
        10);

    assertThat(criteria().categoryActions()).isEqualTo(category.actions());
    ArgumentCaptor<AuditLogCriteria> counted = ArgumentCaptor.forClass(AuditLogCriteria.class);
    verify(repository).count(counted.capture());
    assertThat(counted.getValue().categoryActions()).isEqualTo(category.actions());
  }

  @Test
  void anActionOfTheOtherCategoryIs400ForBothRoles() {
    assertRefused(
        () ->
            search(
                AuditCategory.ADMIN,
                new AuditLogFilter(FROM, null, "TRANSFER", null, null, null, null)),
        "action");
    assertRefused(
        () ->
            search(
                AuditCategory.COMPLIANCE_OFFICER,
                new AuditLogFilter(FROM, null, "LOGIN", null, null, null, null)),
        "action");
    assertRefused(
        () ->
            search(
                AuditCategory.ADMIN,
                new AuditLogFilter(FROM, null, "UNKNOWN_ACTION", null, null, null, null)),
        "action");
  }

  @Test
  void anActionOfTheCallersCategoryIsPassedThrough() {
    search(AuditCategory.ADMIN, new AuditLogFilter(FROM, null, "LOGIN", null, null, null, null));

    assertThat(criteria().action()).isEqualTo("LOGIN");
  }

  // Range (criteria 3, 4) -----------------------------------------------------------------------

  @Test
  void toDefaultsToTheServersCurrentTime() {
    search(AuditCategory.ADMIN, fromOnly());

    AuditLogCriteria criteria = criteria();
    assertThat(criteria.from()).isEqualTo(Instant.parse("2026-12-19T17:00:00Z"));
    assertThat(criteria.to()).isEqualTo(NOW);
  }

  @Test
  void exactly31DaysIsAllowedAndOneSecondMoreIsNot() {
    Instant to = Instant.parse("2026-12-21T00:00:00Z");
    Instant from = to.minus(Duration.ofHours(31L * 24));
    search(AuditCategory.ADMIN, range(from.toString(), to.toString()));
    assertThat(criteria().from()).isEqualTo(from);

    AuditLogReadService fresh =
        new AuditLogReadService(
            mock(AuditLogRepository.class), audit, Clock.fixed(NOW, ZoneOffset.UTC));
    assertThatThrownBy(
            () ->
                fresh.search(
                    AuditCategory.ADMIN,
                    STAFF,
                    ip,
                    range(from.minusSeconds(1).toString(), to.toString()),
                    0,
                    20))
        .isInstanceOfSatisfying(
            ApiException.class, e -> assertThat(e.getMessage()).startsWith("from:"));
  }

  @Test
  void anEmptyRangeIsAllowed() {
    search(AuditCategory.ADMIN, range(FROM, FROM));

    assertThat(criteria().from()).isEqualTo(criteria().to());
  }

  @Test
  void aMissingFromIs400() {
    assertRefused(() -> search(AuditCategory.ADMIN, range(null, null)), "from");
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "2026-12-20T00:00:00",
        "2026-12-20",
        "",
        "yesterday",
        "2026-12-20T00:00:00 07:00",
        "+12026-12-20T00:00:00Z",
        "2026-13-20T00:00:00Z"
      })
  void aFromWithoutAnOffsetOrOtherwiseMalformedIs400(String from) {
    assertRefused(() -> search(AuditCategory.ADMIN, range(from, null)), "from");
  }

  @ParameterizedTest
  @ValueSource(strings = {"2026-12-21T00:00:00", "", "now"})
  void aToWithoutAnOffsetIs400(String to) {
    assertRefused(() -> search(AuditCategory.ADMIN, range(FROM, to)), "to");
  }

  @Test
  void fromAfterToIs400() {
    assertRefused(
        () -> search(AuditCategory.ADMIN, range("2026-12-21T00:00:01Z", "2026-12-21T00:00:00Z")),
        "from");
  }

  @Test
  void aFromInTheFutureWithoutToIs400() {
    assertRefused(
        () -> search(AuditCategory.ADMIN, range(NOW.plusSeconds(1).toString(), null)), "from");
  }

  // Filters (criterion 3) -----------------------------------------------------------------------

  @ParameterizedTest
  @CsvSource(
      delimiter = '|',
      value = {
        "resource | wallet",
        "resource | WALLET-1",
        "resource | ''",
        "resourceId | not-a-uuid",
        "resourceId | 1-1-1-1-1",
        "resourceId | ''",
        "resourceId | 3f2b8a6e1c4d4e5f9a7b0c1d2e3f4a5b",
        "actorId | x",
        "actorId | 1-1-1-1-1",
        "result | success",
        "result | OK",
        "result | ''"
      })
  void aMalformedFilterIs400NamingTheField(String field, String value) {
    AuditLogFilter filter =
        switch (field) {
          case "resource" -> new AuditLogFilter(FROM, null, null, value, null, null, null);
          case "resourceId" -> new AuditLogFilter(FROM, null, null, null, value, null, null);
          case "actorId" -> new AuditLogFilter(FROM, null, null, null, null, value, null);
          default -> new AuditLogFilter(FROM, null, null, null, null, null, value);
        };
    assertRefused(() -> search(AuditCategory.COMPLIANCE_OFFICER, filter), field);
  }

  @Test
  void aSixtyCharacterResourceIsAllowed() {
    String resource = "A".repeat(60);
    search(AuditCategory.ADMIN, new AuditLogFilter(FROM, null, null, resource, null, null, null));

    assertThat(criteria().resource()).isEqualTo(resource);
  }

  @Test
  void aSixtyOneCharacterResourceIs400() {
    String resource = "A".repeat(61);
    assertRefused(
        () ->
            search(
                AuditCategory.ADMIN,
                new AuditLogFilter(FROM, null, null, resource, null, null, null)),
        "resource");
  }

  @Test
  void idFiltersAreNormalisedToTheStoredLowerCaseForm() {
    search(
        AuditCategory.COMPLIANCE_OFFICER,
        new AuditLogFilter(
            FROM, null, null, null, UUID_TEXT.toUpperCase(), UUID_TEXT.toUpperCase(), "DENIED"));

    AuditLogCriteria criteria = criteria();
    assertThat(criteria.resourceId()).isEqualTo(UUID_TEXT);
    assertThat(criteria.actorId()).isEqualTo(UUID.fromString(UUID_TEXT));
    assertThat(criteria.result()).isEqualTo("DENIED");
  }

  @ParameterizedTest
  @CsvSource({"-1, 20, page", "0, 0, size", "0, 101, size"})
  void pageAndSizeOutOfRangeAre400(int page, int size, String field) {
    assertRefused(
        () -> service.search(AuditCategory.ADMIN, STAFF, ip, fromOnly(), page, size), field);
  }

  // Result shape, paging and resourceId (criteria 5, 6) -----------------------------------------

  @Test
  void pagingTotalsAndOffsetAreComputed() {
    when(repository.count(any())).thenReturn(45L);

    AuditLogPage page = service.search(AuditCategory.ADMIN, STAFF, ip, fromOnly(), 2, 20);

    verify(repository).search(any(), eq(20), eq(40L));
    assertThat(page.page()).isEqualTo(2);
    assertThat(page.size()).isEqualTo(20);
    assertThat(page.totalElements()).isEqualTo(45);
    assertThat(page.totalPages()).isEqualTo(3);
  }

  @ParameterizedTest
  @CsvSource({"40, 2", "0, 0", "45, 3", "45, 2147483647"})
  void aPagePastTheEndIsEmptyWithoutThePageQueryAndIsStillAudited(long total, int pageNumber) {
    when(repository.count(any())).thenReturn(total);

    AuditLogPage page = service.search(AuditCategory.ADMIN, STAFF, ip, fromOnly(), pageNumber, 20);

    verify(repository, never()).search(any(), anyInt(), anyLong());
    assertThat(page.items()).isEmpty();
    assertThat(page.page()).isEqualTo(pageNumber);
    assertThat(page.totalElements()).isEqualTo(total);
    assertThat(page.totalPages()).isEqualTo((total + 19) / 20);
    assertThat(recorded().newValue()).containsEntry("page", pageNumber);
  }

  @Test
  void rowsAreMappedAndResourceIdsWithheldUnlessAUuidOrAnEmailKind() {
    UUID actor = UUID.randomUUID();
    Instant at = Instant.parse("2026-12-20T01:00:00Z");
    String hash = "a".repeat(64);
    when(repository.search(any(), anyInt(), anyLong()))
        .thenReturn(
            List.of(
                new AuditLogRecord(
                    3, at, "STAFF", actor, "WALLET_FREEZE", "WALLET", UUID_TEXT, "SUCCESS", "c-1"),
                new AuditLogRecord(
                    2, at, "ANONYMOUS", null, "LOGIN", "USER", hash, "FAILURE", null),
                new AuditLogRecord(
                    1,
                    at,
                    "SYSTEM",
                    null,
                    "EMAIL_SEND_FAILED",
                    "EMAIL",
                    "WALLET_FROZEN",
                    "FAILURE",
                    null)));

    List<AuditLogView> items = search(AuditCategory.ADMIN, fromOnly()).items();

    assertThat(items.get(0))
        .isEqualTo(
            new AuditLogView(
                3, at, "STAFF", actor, "WALLET_FREEZE", "WALLET", UUID_TEXT, "SUCCESS", "c-1"));
    assertThat(items.get(1).resourceId()).isNull();
    assertThat(items.get(2).resourceId()).isEqualTo("WALLET_FROZEN");
  }

  @ParameterizedTest
  @CsvSource(
      nullValues = "null",
      value = {
        "USER, 3f2b8a6e-1c4d-4e5f-9a7b-0c1d2e3f4a5b, 3f2b8a6e-1c4d-4e5f-9a7b-0c1d2e3f4a5b",
        "OTP_CHALLENGE, 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef, null",
        "USER, 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef, null",
        "USER, WALLET_FROZEN, null",
        "EMAIL, WALLET_FROZEN, WALLET_FROZEN",
        "EMAIL, 0123456789abcdef, null",
        "EMAIL, null, null",
        "WALLET, 1-1-1-1-1, null"
      })
  void shownResourceIdFollowsAQ2(String resource, String stored, String shown) {
    assertThat(AuditLogReadService.shownResourceId(resource, stored)).isEqualTo(shown);
  }

  // Audit of the read (criterion 7) -------------------------------------------------------------

  @Test
  void aSuccessfulReadWritesOneAuditRowWithTheFiltersAfterTheQuery() {
    service.search(
        AuditCategory.COMPLIANCE_OFFICER,
        STAFF,
        ip,
        new AuditLogFilter(FROM, null, "TRANSFER", "TRANSFER", UUID_TEXT, null, "FAILURE"),
        3,
        50);

    InOrder order = inOrder(repository, audit);
    order.verify(repository).count(any());
    order.verify(repository).search(any(), anyInt(), anyLong());
    order.verify(audit).record(any());
    AuditEntry entry = recorded();
    assertThat(entry.actorType()).isEqualTo(ActorType.STAFF);
    assertThat(entry.actorId()).isEqualTo(STAFF);
    assertThat(entry.action()).isEqualTo("AUDIT_LOG_READ");
    assertThat(entry.resource()).isEqualTo("AUDIT_LOG");
    assertThat(entry.resourceId()).isNull();
    assertThat(entry.result()).isEqualTo(AuditResult.SUCCESS);
    assertThat(entry.clientIp()).isEqualTo(ip);
    assertThat(entry.oldValue()).isNull();
    assertThat(entry.newValue())
        .containsExactly(
            entry("from", "2026-12-19T17:00:00Z"),
            entry("to", NOW.toString()),
            entry("action", "TRANSFER"),
            entry("resource", "TRANSFER"),
            entry("resourceId", UUID_TEXT),
            entry("actorId", null),
            entry("result", "FAILURE"),
            entry("page", 3),
            entry("size", 50));
  }

  @Test
  void theAuditRowRecordsTheActorIdFilter() {
    search(AuditCategory.ADMIN, new AuditLogFilter(FROM, null, null, null, null, UUID_TEXT, null));

    assertThat(recorded().newValue()).containsEntry("actorId", UUID_TEXT);
  }
}
