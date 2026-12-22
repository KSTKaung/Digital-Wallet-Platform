package com.portfolio.wallet.admin.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.portfolio.wallet.admin.application.CustomerSearchPurgeService;
import com.portfolio.wallet.admin.application.CustomerSearchService;
import com.portfolio.wallet.auth.domain.Role;
import com.portfolio.wallet.common.error.ApiException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.JsonNode;

/**
 * The ADMIN customer search and status read over real HTTP and PostgreSQL (documentations/06
 * MVP-ADR-29; doc 08 §4L.4 acceptance criteria 1–10).
 *
 * <p>The limiter counts per ADMIN, so every test that searches uses a fresh admin account, and
 * every assertion on attempts or audit rows is scoped to that admin's id. Customers are fresh too.
 */
@ExtendWith(OutputCaptureExtension.class)
class CustomerSearchIT extends AdminFlowSupport {

  private static final String SEARCH = "/api/v1/admin/customers/search";
  private static final String CUSTOMERS = "/api/v1/admin/customers/";
  private static final List<String> SUMMARY_KEYS =
      List.of(
          "customerId", "maskedEmail", "maskedLegalName", "accountStatus", "kycStatus", "wallet");
  private static final List<String> WALLET_KEYS =
      List.of("maskedWalletNumber", "status", "tier", "createdAt");

  @Autowired CustomerSearchService searchService;
  @Autowired CustomerSearchPurgeService purge;

  // Fixtures ------------------------------------------------------------------------------------

  record Approved(Account customer, UUID walletId, String walletNumber) {}

  /** A customer with an approved application, and so an ACTIVE wallet. */
  Approved approved() throws Exception {
    Account customer = customer();
    assertThat(approve(pending(customer), officer().token()).getStatus()).isEqualTo(200);
    Map<String, Object> wallet = walletsOf(customer.id()).getFirst();
    return new Approved(customer, (UUID) wallet.get("id"), (String) wallet.get("wallet_number"));
  }

  MockHttpServletResponse search(String email, String walletNumber, String token) throws Exception {
    Map<String, Object> body = new LinkedHashMap<>();
    if (email != null) {
      body.put("email", email);
    }
    if (walletNumber != null) {
      body.put("walletNumber", walletNumber);
    }
    return postAs(SEARCH, body, token);
  }

  MockHttpServletResponse byEmail(String email, String token) throws Exception {
    return search(email, null, token);
  }

  MockHttpServletResponse byNumber(String number, String token) throws Exception {
    return search(null, number, token);
  }

  MockHttpServletResponse walletRead(UUID customerId, String token) throws Exception {
    return getAs(CUSTOMERS + customerId + "/wallet", token);
  }

  JsonNode ok(MockHttpServletResponse response) throws Exception {
    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
    return body(response);
  }

  int attempts(UUID adminId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM admin.customer_search_attempts WHERE admin_id = ?",
        Integer.class,
        adminId);
  }

  /** The admin's search and status-read audit rows, oldest first. */
  List<Map<String, Object>> searchAudit(UUID adminId) {
    return jdbc.queryForList(
        "SELECT actor_type, action, resource, resource_id, result, client_ip::text AS client_ip,"
            + " new_value::text AS new_value FROM audit.audit_logs WHERE actor_id = ?"
            + " AND action IN ('CUSTOMER_SEARCH', 'CUSTOMER_WALLET_READ') ORDER BY id",
        adminId);
  }

  JsonNode newValue(Map<String, Object> row) throws Exception {
    return jsonMapper.readTree((String) row.get("new_value"));
  }

  /** Commits {@code count} attempts {@code age} old, with the stamp trigger off (test fixture). */
  void backdatedAttempts(UUID adminId, int count, String age) throws Exception {
    withTriggersDisabled(
        superuser -> {
          for (int i = 0; i < count; i++) {
            update(
                superuser,
                "INSERT INTO admin.customer_search_attempts (admin_id, attempted_at)"
                    + " VALUES (?, statement_timestamp() - CAST(? AS interval))",
                adminId,
                age);
          }
        });
  }

  /** A Luhn-valid 11-digit number that no wallet has (10 random digits and the check digit). */
  static String unknownValidNumber() {
    StringBuilder digits = new StringBuilder();
    for (int i = 0; i < 10; i++) {
      digits.append(ThreadLocalRandom.current().nextInt(10));
    }
    int sum = 0;
    for (int i = digits.length() - 1, position = 0; i >= 0; i--, position++) {
      int digit = digits.charAt(i) - '0';
      if (position % 2 == 0) {
        digit *= 2;
        if (digit > 9) {
          digit -= 9;
        }
      }
      sum += digit;
    }
    return digits.append((10 - sum % 10) % 10).toString();
  }

  /** The same number with another check digit, which can never be valid. */
  static String wrongCheckDigit(String number) {
    int last = number.charAt(10) - '0';
    return number.substring(0, 10) + (last + 1) % 10;
  }

  // Criterion 1: 400 naming the field, counted and audited --------------------------------------

  @Test
  void bothNeitherAMalformedEmailOrABadNumberAre400NamingTheFieldAndAreCountedAndAudited()
      throws Exception {
    Account admin = account(Role.ADMIN);
    List<MockHttpServletResponse> responses =
        List.of(
            search("a@example.com", "12345678903", admin.token()),
            search(null, null, admin.token()),
            byEmail("not-an-email", admin.token()),
            byNumber("1234567890", admin.token()),
            byNumber("1234567890x", admin.token()));
    List<String> prefixes =
        List.of(
            "email, walletNumber:",
            "email, walletNumber:",
            "email:",
            "walletNumber:",
            "walletNumber:");

    for (int i = 0; i < responses.size(); i++) {
      MockHttpServletResponse response = responses.get(i);
      assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(400);
      assertThat(errorCode(response)).isEqualTo("VALIDATION_ERROR");
      assertThat(body(response).get("message").asString()).startsWith(prefixes.get(i));
      assertThat(response.getContentAsString())
          .doesNotContain("not-an-email", "1234567890x", "a@example.com");
    }
    assertThat(attempts(admin.id())).isEqualTo(5);
    List<Map<String, Object>> rows = searchAudit(admin.id());
    assertThat(rows).hasSize(5);
    List<String> by = new ArrayList<>();
    for (Map<String, Object> row : rows) {
      assertThat(row).containsEntry("result", "FAILURE").containsEntry("resource_id", null);
      assertThat(newValue(row).get("outcome").asString()).isEqualTo("INVALID");
      by.add(newValue(row).get("by").asString());
    }
    assertThat(by).containsExactly("BOTH", "NONE", "EMAIL", "WALLET_NUMBER", "WALLET_NUMBER");
  }

  // Criteria 2 and 6: found, masked, audited --------------------------------------------------

  @Test
  void aCustomerIsFoundByCanonicalEmailWithExactlyTheMaskedSummaryAndAnAuditRow() throws Exception {
    Approved found = approved();
    Account admin = account(Role.ADMIN);
    String typed = "  " + found.customer().email().toUpperCase(java.util.Locale.ROOT) + " ";

    MockHttpServletResponse response = byEmail(typed, admin.token());

    JsonNode json = ok(response);
    assertThat(json.propertyNames()).containsExactlyInAnyOrderElementsOf(SUMMARY_KEYS);
    assertThat(json.get("wallet").propertyNames()).containsExactlyInAnyOrderElementsOf(WALLET_KEYS);
    assertThat(json.get("customerId").asString()).isEqualTo(found.customer().id().toString());
    assertThat(json.get("maskedEmail").asString()).isEqualTo("u***@example.test");
    assertThat(json.get("maskedLegalName").asString()).isEqualTo(FIRST_NAME + " J.");
    assertThat(json.get("accountStatus").asString()).isEqualTo("ACTIVE");
    assertThat(json.get("kycStatus").asString()).isEqualTo("APPROVED");
    assertThat(json.get("wallet").get("maskedWalletNumber").asString())
        .isEqualTo("*******" + found.walletNumber().substring(7));
    assertThat(json.get("wallet").get("status").asString()).isEqualTo("ACTIVE");
    assertThat(json.get("wallet").get("tier").asString()).isEqualTo("BASIC");
    assertThat(json.get("wallet").get("createdAt").isString()).isTrue();
    assertThat(response.getContentAsString())
        .doesNotContain(
            found.customer().email(),
            found.walletNumber(),
            LAST_NAME,
            "balance",
            "phone",
            "dateOfBirth");

    List<Map<String, Object>> rows = searchAudit(admin.id());
    assertThat(rows).hasSize(1);
    assertThat(rows.getFirst())
        .containsEntry("actor_type", "STAFF")
        .containsEntry("action", "CUSTOMER_SEARCH")
        .containsEntry("resource", "CUSTOMER")
        .containsEntry("resource_id", found.customer().id().toString())
        .containsEntry("result", "SUCCESS");
    assertThat(newValue(rows.getFirst()).propertyNames())
        .containsExactlyInAnyOrder("by", "outcome");
    assertThat(newValue(rows.getFirst()).get("by").asString()).isEqualTo("EMAIL");
    assertThat(newValue(rows.getFirst()).get("outcome").asString()).isEqualTo("FOUND");
    assertThat((String) rows.getFirst().get("new_value"))
        .doesNotContainIgnoringCase(found.customer().email());
  }

  @Test
  void aCustomerIsFoundByWalletNumberAndTheAuditRowHoldsNoNumber() throws Exception {
    Approved found = approved();
    Account admin = account(Role.ADMIN);

    JsonNode json = ok(byNumber(found.walletNumber(), admin.token()));

    assertThat(json.get("customerId").asString()).isEqualTo(found.customer().id().toString());
    Map<String, Object> row = searchAudit(admin.id()).getFirst();
    assertThat(row).containsEntry("resource_id", found.customer().id().toString());
    assertThat(newValue(row).get("by").asString()).isEqualTo("WALLET_NUMBER");
    assertThat((String) row.get("new_value")).doesNotContain(found.walletNumber());
  }

  @Test
  void aCustomerWithoutAWalletHasANullWalletNoNameAndTheirKycStatus() throws Exception {
    Account admin = account(Role.ADMIN);
    Account fresh = customer();
    Account pendingKyc = customer();
    pending(pendingKyc);

    JsonNode none = ok(byEmail(fresh.email(), admin.token()));
    JsonNode waiting = ok(byEmail(pendingKyc.email(), admin.token()));

    assertThat(none.propertyNames()).containsExactlyInAnyOrderElementsOf(SUMMARY_KEYS);
    assertThat(none.get("wallet").isNull()).isTrue();
    assertThat(none.get("maskedLegalName").isNull()).isTrue();
    assertThat(none.get("kycStatus").asString()).isEqualTo("NONE");
    assertThat(waiting.get("wallet").isNull()).isTrue();
    assertThat(waiting.get("maskedLegalName").isNull()).isTrue();
    assertThat(waiting.get("kycStatus").asString()).isEqualTo("PENDING_REVIEW");
  }

  // Criterion 3: the identical 404 ------------------------------------------------------------

  @Test
  void unknownEmailUnknownNumberBadCheckDigitStaffAndUnverifiedAccountsGetTheIdentical404()
      throws Exception {
    Approved found = approved();
    Account admin = account(Role.ADMIN);
    Account staff = officer();
    UUID pendingId = UUID.randomUUID();
    String pendingEmail = "pending-" + pendingId + "@example.test";
    insert(
        "auth.users",
        row(
            "id",
            pendingId,
            "email",
            pendingEmail,
            "phone_number",
            "+" + randomDigits(15),
            "status",
            "PENDING_VERIFICATION",
            "role",
            "CUSTOMER"));

    List<MockHttpServletResponse> responses =
        List.of(
            byEmail("nobody-" + UUID.randomUUID() + "@example.test", admin.token()),
            byNumber(unknownValidNumber(), admin.token()),
            byNumber(wrongCheckDigit(found.walletNumber()), admin.token()),
            byEmail(staff.email(), admin.token()),
            byEmail(account(Role.ADMIN).email(), admin.token()),
            byEmail(pendingEmail, admin.token()));

    String first = stable(responses.getFirst());
    for (MockHttpServletResponse response : responses) {
      assertThat(response.getStatus()).isEqualTo(404);
      assertThat(errorCode(response)).isEqualTo("NOT_FOUND");
      assertThat(stable(response)).isEqualTo(first);
    }
    // Each was counted and audited as NOT_FOUND, with no resource id.
    assertThat(attempts(admin.id())).isEqualTo(6);
    for (Map<String, Object> row : searchAudit(admin.id())) {
      assertThat(row).containsEntry("result", "FAILURE").containsEntry("resource_id", null);
      assertThat(newValue(row).get("outcome").asString()).isEqualTo("NOT_FOUND");
    }
    // The status read of the same accounts is the same 404.
    for (UUID id : List.of(UUID.randomUUID(), staff.id(), pendingId)) {
      MockHttpServletResponse response = walletRead(id, admin.token());
      assertThat(response.getStatus()).isEqualTo(404);
      assertThat(stable(response)).isEqualTo(first);
    }
  }

  // Criterion 4: any wallet status ------------------------------------------------------------

  @Test
  void frozenAndClosedWalletsAreFoundByNumberWithTheirRealStatus() throws Exception {
    Account admin = account(Role.ADMIN);
    Approved frozen = approved();
    Map<String, Object> reason = Map.of("reason", "Reported stolen phone");
    assertThat(
            postAs(CUSTOMERS + frozen.customer().id() + "/freeze", reason, admin.token())
                .getStatus())
        .isEqualTo(200);
    Approved closed = approved();
    // CLOSED has no writer in the MVP (doc 07 D21): set directly, triggers off (test fixture).
    withTriggersDisabled(
        superuser ->
            update(
                superuser,
                "UPDATE wallet.wallets SET status = 'CLOSED' WHERE id = ?",
                closed.walletId()));

    assertThat(
            ok(byNumber(frozen.walletNumber(), admin.token()))
                .get("wallet")
                .get("status")
                .asString())
        .isEqualTo("FROZEN");
    assertThat(
            ok(byNumber(closed.walletNumber(), admin.token()))
                .get("wallet")
                .get("status")
                .asString())
        .isEqualTo("CLOSED");
    assertThat(
            ok(byEmail(closed.customer().email(), admin.token()))
                .get("wallet")
                .get("status")
                .asString())
        .isEqualTo("CLOSED");
  }

  @Test
  void aFrozenAccountIsShownWithItsRealStatus() throws Exception {
    Account admin = account(Role.ADMIN);
    Account customer = customer();
    // User FROZEN has no writer in the MVP (MVP-ADR-23 amendment, B-Q7): set directly.
    jdbc.update("UPDATE auth.users SET status = 'FROZEN' WHERE id = ?", customer.id());

    assertThat(ok(byEmail(customer.email(), admin.token())).get("accountStatus").asString())
        .isEqualTo("FROZEN");
  }

  // Criterion 5: the limit --------------------------------------------------------------------

  @Test
  void tenSearchesPassAndTheEleventhIs429WithRetryAfterNeitherCountedNorAudited() throws Exception {
    Approved found = approved();
    Account admin = account(Role.ADMIN);
    for (int i = 0; i < 10; i++) {
      MockHttpServletResponse response =
          switch (i % 3) {
            case 0 -> byEmail(found.customer().email(), admin.token());
            case 1 -> byNumber(unknownValidNumber(), admin.token());
            default -> search(null, null, admin.token());
          };
      assertThat(response.getStatus()).as("search %d", i + 1).isIn(200, 400, 404);
    }

    MockHttpServletResponse limited = byEmail(found.customer().email(), admin.token());

    assertThat(limited.getStatus()).isEqualTo(429);
    assertThat(errorCode(limited)).isEqualTo("RATE_LIMITED");
    assertThat(Long.parseLong(limited.getHeader("Retry-After"))).isBetween(1L, 60L);
    assertThat(limited.getContentAsString()).doesNotContain(found.customer().id().toString());
    assertThat(attempts(admin.id())).isEqualTo(10);
    assertThat(searchAudit(admin.id())).hasSize(10);
    // An invalid request over the limit is refused the same way, before validation.
    assertThat(search(null, null, admin.token()).getStatus()).isEqualTo(429);
    assertThat(attempts(admin.id())).isEqualTo(10);
    // Another admin has a window of their own.
    assertThat(byEmail(found.customer().email(), anotherAdminToken()).getStatus()).isEqualTo(200);
  }

  private String anotherAdminToken() throws Exception {
    return account(Role.ADMIN).token();
  }

  @Test
  void theWindowSlidesAndRetryAfterIsWhenTheOldestAttemptLeavesIt() throws Exception {
    Account customer = customer();
    Account admin = account(Role.ADMIN);
    // Ten attempts just outside the window no longer count.
    backdatedAttempts(admin.id(), 10, "61 seconds");
    assertThat(byEmail(customer.email(), admin.token()).getStatus()).isEqualTo(200);

    Account full = account(Role.ADMIN);
    backdatedAttempts(full.id(), 10, "50 seconds");
    MockHttpServletResponse limited = byEmail(customer.email(), full.token());

    assertThat(limited.getStatus()).isEqualTo(429);
    // The oldest attempt leaves the window in about 10 seconds.
    assertThat(Long.parseLong(limited.getHeader("Retry-After"))).isBetween(8L, 10L);
  }

  @Test
  void concurrentSearchesByOneAdminNeverExceedTheLimit() throws Exception {
    Account customer = customer();
    Account admin = account(Role.ADMIN);
    int threads = 15;
    ExecutorService pool = Executors.newFixedThreadPool(threads);
    try {
      CyclicBarrier start = new CyclicBarrier(threads);
      List<Future<String>> outcomes = new ArrayList<>();
      for (int i = 0; i < threads; i++) {
        outcomes.add(
            pool.submit(
                () -> {
                  start.await(30, TimeUnit.SECONDS);
                  try {
                    searchService.search(admin.id(), customer.email(), null, null);
                    return "OK";
                  } catch (ApiException e) {
                    return e.errorCode().name();
                  }
                }));
      }
      List<String> results = new ArrayList<>();
      for (Future<String> outcome : outcomes) {
        results.add(outcome.get(60, TimeUnit.SECONDS));
      }
      assertThat(results).filteredOn("OK"::equals).hasSize(10);
      assertThat(results).filteredOn("RATE_LIMITED"::equals).hasSize(5);
    } finally {
      pool.shutdownNow();
    }
    assertThat(attempts(admin.id())).isEqualTo(10);
    assertThat(searchAudit(admin.id())).hasSize(10);
  }

  // Criterion 7: the status read --------------------------------------------------------------

  @Test
  void theStatusReadIsTheSameSummaryNotLimitedAndAudited() throws Exception {
    Approved found = approved();
    Account admin = account(Role.ADMIN);
    JsonNode searched = ok(byEmail(found.customer().email(), admin.token()));
    backdatedAttempts(admin.id(), 9, "1 second");
    assertThat(byEmail(found.customer().email(), admin.token()).getStatus()).isEqualTo(429);

    MockHttpServletResponse read = walletRead(found.customer().id(), admin.token());

    assertThat(ok(read)).isEqualTo(searched);
    assertThat(attempts(admin.id())).isEqualTo(10);
    List<Map<String, Object>> rows = searchAudit(admin.id());
    Map<String, Object> last = rows.getLast();
    assertThat(last)
        .containsEntry("action", "CUSTOMER_WALLET_READ")
        .containsEntry("resource", "CUSTOMER")
        .containsEntry("resource_id", found.customer().id().toString())
        .containsEntry("result", "SUCCESS");
    assertThat(newValue(last).get("by").asString()).isEqualTo("CUSTOMER_ID");
    assertThat(newValue(last).get("outcome").asString()).isEqualTo("FOUND");
    // The search over the limit wrote nothing: one search row and one read row.
    assertThat(rows)
        .extracting(r -> r.get("action"))
        .containsExactly("CUSTOMER_SEARCH", "CUSTOMER_WALLET_READ");
  }

  @Test
  void theStatusReadShowsTheWalletAfterAFreeze() throws Exception {
    Approved found = approved();
    Account admin = account(Role.ADMIN);
    postAs(
        CUSTOMERS + found.customer().id() + "/freeze",
        Map.of("reason", "Reported stolen phone"),
        admin.token());

    assertThat(
            ok(walletRead(found.customer().id(), admin.token()))
                .get("wallet")
                .get("status")
                .asString())
        .isEqualTo("FROZEN");
    Map<String, Object> row = searchAudit(admin.id()).getLast();
    assertThat(row).containsEntry("action", "CUSTOMER_WALLET_READ");
  }

  @Test
  void theStatusReadOfAnUnknownCustomerIsAuditedAsNotFound() throws Exception {
    Account admin = account(Role.ADMIN);

    assertThat(walletRead(UUID.randomUUID(), admin.token()).getStatus()).isEqualTo(404);

    Map<String, Object> row = searchAudit(admin.id()).getFirst();
    assertThat(row).containsEntry("result", "FAILURE").containsEntry("resource_id", null);
    assertThat(newValue(row).get("outcome").asString()).isEqualTo("NOT_FOUND");
  }

  // Criterion 8: ADMIN only -------------------------------------------------------------------

  @Test
  void complianceOfficersAndCustomersGet403AndNothingIsCounted() throws Exception {
    Account customer = customer();
    for (Account caller : List.of(officer(), customer())) {
      MockHttpServletResponse searched = byEmail(customer.email(), caller.token());
      MockHttpServletResponse read = walletRead(customer.id(), caller.token());
      assertThat(searched.getStatus()).isEqualTo(403);
      assertThat(read.getStatus()).isEqualTo(403);
      assertThat(errorCode(searched)).isEqualTo("FORBIDDEN");
      assertThat(attempts(caller.id())).isZero();
      assertThat(searchAudit(caller.id())).isEmpty();
    }
  }

  @Test
  void anonymousCallersGetTheIdentical401() throws Exception {
    MockHttpServletResponse searched = byEmail("x@example.test", null);
    MockHttpServletResponse read = walletRead(UUID.randomUUID(), null);
    MockHttpServletResponse elsewhere = send(get("/api/v1/wallet"), null);

    assertThat(searched.getStatus()).isEqualTo(401);
    assertThat(read.getStatus()).isEqualTo(401);
    assertThat(stable(searched)).isEqualTo(stable(elsewhere));
    assertThat(stable(read)).isEqualTo(stable(elsewhere));
  }

  // Criterion 9: no search term in logs -------------------------------------------------------

  @Test
  void noLogLineHoldsASearchTerm(CapturedOutput output) throws Exception {
    Approved found = approved();
    Account admin = account(Role.ADMIN);
    String typed = "Log.Marker." + found.customer().email();
    String unknownNumber = unknownValidNumber();

    byEmail(found.customer().email(), admin.token());
    byEmail(typed, admin.token());
    byNumber(found.walletNumber(), admin.token());
    byNumber(unknownNumber, admin.token());
    byNumber(wrongCheckDigit(found.walletNumber()), admin.token());
    byEmail("malformed-marker", admin.token());
    backdatedAttempts(admin.id(), 5, "1 second");
    assertThat(byEmail(found.customer().email(), admin.token()).getStatus()).isEqualTo(429);
    walletRead(found.customer().id(), admin.token());

    assertThat(output.getAll())
        .doesNotContainIgnoringCase(found.customer().email())
        .doesNotContainIgnoringCase(typed)
        .doesNotContain(found.walletNumber())
        .doesNotContain(unknownNumber)
        .doesNotContain(wrongCheckDigit(found.walletNumber()))
        .doesNotContain("malformed-marker");
  }

  // Criterion 10: purge -----------------------------------------------------------------------

  @Test
  void thePurgeDeletesOnlyAttemptsOutsideTheWindow() throws Exception {
    UUID oldAdmin = UUID.randomUUID();
    UUID recentAdmin = UUID.randomUUID();
    backdatedAttempts(oldAdmin, 2, "2 minutes");
    jdbc.update("INSERT INTO admin.customer_search_attempts (admin_id) VALUES (?)", recentAdmin);

    assertThat(purge.purgeExpired()).isGreaterThanOrEqualTo(2);

    assertThat(attempts(oldAdmin)).isZero();
    assertThat(attempts(recentAdmin)).isEqualTo(1);
  }
}
