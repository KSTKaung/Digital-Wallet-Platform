package com.portfolio.wallet.transfer.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.assertj.core.api.Assumptions.assumeThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.portfolio.wallet.admin.application.ReconciliationService;
import com.portfolio.wallet.auth.application.AccountDashboardReads;
import com.portfolio.wallet.auth.domain.Role;
import com.portfolio.wallet.ledger.application.LedgerDashboardReads;
import com.portfolio.wallet.ledger.persistence.LedgerDashboardRepository;
import com.portfolio.wallet.notification.application.NotificationDashboardReads;
import com.portfolio.wallet.risk.application.RiskDashboardReads;
import com.portfolio.wallet.transfer.application.TransferDashboardReads;
import com.portfolio.wallet.user.application.KycDashboardReads;
import com.portfolio.wallet.wallet.application.WalletDashboardReads;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.transaction.IllegalTransactionStateException;
import tools.jackson.databind.JsonNode;

/**
 * {@code GET /api/v1/admin/dashboard} end to end (documentations/06 MVP-ADR-30; doc 08 §4S). The
 * test database is shared, so each figure is checked as the change the test's own actions make, and
 * the status figures also against direct counts. Lives with the transfer flow tests for their
 * fixtures: deposits, withdrawals, transfers in every outcome, risk blocks and staff reviews.
 */
class AdminDashboardIT extends TransferReviewFlowSupport {

  static final String DASHBOARD = "/api/v1/admin/dashboard";

  @Autowired ReconciliationService reconciliation;
  @Autowired LedgerDashboardRepository ledgerFigures;
  @Autowired AccountDashboardReads accountReads;
  @Autowired KycDashboardReads kycReads;
  @Autowired WalletDashboardReads walletReads;
  @Autowired NotificationDashboardReads notificationReads;
  @Autowired LedgerDashboardReads ledgerReads;
  @Autowired TransferDashboardReads transferReads;
  @Autowired RiskDashboardReads riskReads;

  private static final Pattern UUID_LIKE =
      Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");

  private Account admin() throws Exception {
    return account(Role.ADMIN);
  }

  private JsonNode dashboard(Account caller) throws Exception {
    MockHttpServletResponse response = getAs(DASHBOARD, caller.token());
    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
    return body(response);
  }

  private static long count(JsonNode figures, String group, String field) {
    return figures.get(group).get(field).asLong();
  }

  private static long moves(JsonNode figures, String type) {
    return figures.get("today").get(type).get("count").asLong();
  }

  private static BigDecimal amount(JsonNode figures, String type) {
    return figures.get("today").get(type).get("amount").decimalValue();
  }

  private void withdraw(Account customer, String amount) throws Exception {
    MockHttpServletResponse response =
        send(
            post("/api/v1/wallet/withdrawals")
                .contentType(MediaType.APPLICATION_JSON)
                .header(KEY_HEADER, UUID.randomUUID().toString())
                .content("{\"amount\":" + amount + ",\"currency\":\"THB\"}"),
            customer.token());
    assertThat(response.getStatus()).as("withdrawal").isEqualTo(201);
  }

  /** A submitted application, not decided. */
  private void pendingKyc() throws Exception {
    Account customer = customer();
    assertThat(
            putAs(
                    "/api/v1/customers/me",
                    Map.of("dateOfBirth", "1990-05-17", "countryCode", "TH"),
                    customer.token())
                .getStatus())
        .isEqualTo(200);
    Map<String, Object> kyc = new LinkedHashMap<>();
    kyc.put("verificationLevel", "BASIC");
    kyc.put("documentType", "ID_CARD");
    kyc.put("documentReference", "AB1234567");
    kyc.put("firstName", "Somchai");
    kyc.put("lastName", "Jaidee");
    MockHttpServletResponse created = postAs("/api/v1/kyc/applications", kyc, customer.token());
    assertThat(created.getStatus()).isEqualTo(201);
    UUID application = UUID.fromString(body(created).get("id").asString());
    assertThat(
            postAs("/api/v1/kyc/applications/" + application + "/submit", null, customer.token())
                .getStatus())
        .isEqualTo(200);
  }

  /** Each sender sends once, so the frequency rule never adds to a decision. */
  private Account sender() throws Exception {
    return funded("5000.00");
  }

  @Test
  void everyFigureChangesExactlyByWhatHappened() throws Exception {
    Account admin = admin();
    JsonNode before = dashboard(admin);

    // Customers: three ACTIVE with wallets below and in the transfers, one pending verification.
    Account first = funded("1000.00");
    withdraw(first, "100.50");
    Account recipient = withWallet();
    insert(
        "auth.users",
        row(
            "id",
            UUID.randomUUID(),
            "email",
            "pending-" + UUID.randomUUID() + "@example.test",
            "phone_number",
            "+" + randomDigits(15),
            "status",
            "PENDING_VERIFICATION",
            "role",
            "CUSTOMER"));
    pendingKyc();

    assertThat(transfer(sender(), recipient, ALLOW).getStatus()).isEqualTo(201);
    UUID rejected = held(sender(), recipient);
    assertThat(rejectReview(rejected, "Not convinced", officer()).getStatus()).isEqualTo(200);
    Account canceller = sender();
    assertThat(cancel(held(canceller, recipient), canceller).getStatus()).isEqualTo(200);
    Account late = sender();
    UUID expired = held(late, recipient);
    overdue(expired, 60);
    assertThat(cancel(expired, late).getStatus()).isEqualTo(409);
    assertThat(transferRow(expired)).containsEntry("status", "EXPIRED");
    held(sender(), recipient);
    MockHttpServletResponse blocked = transfer(sender(), recipient, BLOCK);
    assertThat(errorCode(blocked)).isEqualTo("RISK_BLOCKED");
    assertThat(freeze(first).getStatus()).isEqualTo(200);
    UUID email = UUID.randomUUID();
    insert(
        "notification.notifications",
        row("event_id", email, "user_id", first.id(), "kind", "WALLET_FROZEN"));
    // As the dispatcher leaves an email that used up its retries.
    jdbc.update(
        "UPDATE notification.notifications SET status = 'FAILED', attempts = 5 WHERE event_id = ?",
        email);

    JsonNode after = dashboard(admin);
    assumeThat(after.get("businessDay").asString())
        .as("the Bangkok day changed during the test")
        .isEqualTo(before.get("businessDay").asString());

    // 1 funded + 1 recipient + 6 senders + 1 pending KYC applicant, all ACTIVE.
    assertThat(count(after, "customers", "active") - count(before, "customers", "active"))
        .isEqualTo(9);
    assertThat(
            count(after, "customers", "pendingVerification")
                - count(before, "customers", "pendingVerification"))
        .isEqualTo(1);
    // 8 wallets created (the applicant has none); the first is now frozen.
    assertThat(count(after, "wallets", "active") - count(before, "wallets", "active")).isEqualTo(7);
    assertThat(count(after, "wallets", "frozen") - count(before, "wallets", "frozen")).isEqualTo(1);

    assertThat(moves(after, "deposits") - moves(before, "deposits")).isEqualTo(7);
    assertThat(amount(after, "deposits").subtract(amount(before, "deposits")))
        .isEqualByComparingTo("31000.00");
    assertThat(moves(after, "withdrawals") - moves(before, "withdrawals")).isEqualTo(1);
    assertThat(amount(after, "withdrawals").subtract(amount(before, "withdrawals")))
        .isEqualByComparingTo("100.50");
    // Only the allowed transfer is posted; held, rejected, cancelled, expired and blocked are not.
    assertThat(moves(after, "transfers") - moves(before, "transfers")).isEqualTo(1);
    assertThat(amount(after, "transfers").subtract(amount(before, "transfers")))
        .isEqualByComparingTo(ALLOW);
    assertThat(
            count(after, "today", "transfersRejected")
                - count(before, "today", "transfersRejected"))
        .isEqualTo(1);
    assertThat(
            count(after, "today", "transfersCancelled")
                - count(before, "today", "transfersCancelled"))
        .isEqualTo(1);
    assertThat(
            count(after, "today", "transfersExpired") - count(before, "today", "transfersExpired"))
        .isEqualTo(1);
    assertThat(count(after, "today", "riskBlocks") - count(before, "today", "riskBlocks"))
        .isEqualTo(1);

    assertThat(count(after, "attention", "pendingKyc") - count(before, "attention", "pendingKyc"))
        .isEqualTo(1);
    assertThat(
            count(after, "attention", "heldTransfers")
                - count(before, "attention", "heldTransfers"))
        .isEqualTo(1);
    assertThat(
            count(after, "attention", "openInvestigations")
                - count(before, "attention", "openInvestigations"))
        .isEqualTo(1);
    assertThat(
            count(after, "attention", "failedEmails") - count(before, "attention", "failedEmails"))
        .isEqualTo(1);
  }

  /** The status figures equal direct counts, and staff accounts are never customers. */
  @Test
  void statusFiguresEqualTheirSourceRows() throws Exception {
    Account admin = admin();
    officer();
    JsonNode figures = dashboard(admin);

    for (String[] status :
        List.of(
            new String[] {"pendingVerification", "PENDING_VERIFICATION"},
            new String[] {"active", "ACTIVE"},
            new String[] {"frozen", "FROZEN"},
            new String[] {"suspended", "SUSPENDED"})) {
      assertThat(count(figures, "customers", status[0]))
          .as(status[1])
          .isEqualTo(
              jdbc.queryForObject(
                  "SELECT count(*) FROM auth.users WHERE role = 'CUSTOMER' AND status = ?",
                  Long.class,
                  status[1]));
    }
    assertThat(count(figures, "wallets", "active"))
        .isEqualTo(
            jdbc.queryForObject(
                "SELECT count(*) FROM wallet.wallets WHERE status = 'ACTIVE'", Long.class));
    assertThat(count(figures, "attention", "heldTransfers"))
        .isEqualTo(
            jdbc.queryForObject(
                "SELECT count(*) FROM transfer.transfers WHERE status = 'PENDING_REVIEW'",
                Long.class));
    assertThat(count(figures, "attention", "openInvestigations"))
        .isEqualTo(
            jdbc.queryForObject(
                "SELECT count(*) FROM risk.investigations WHERE status = 'OPEN'", Long.class));
  }

  /** Counts and sums only: no identifier, email or name; THB at scale 2; never cached. */
  @Test
  void theResponseHoldsFiguresOnly() throws Exception {
    Account admin = admin();
    funded("100.00");
    MockHttpServletResponse response = getAs(DASHBOARD, admin.token());

    assertThat(response.getStatus()).isEqualTo(200);
    assertThat(response.getHeader("Cache-Control")).contains("no-store");
    JsonNode figures = body(response);
    assertThat(figures.propertyNames())
        .containsExactlyInAnyOrder(
            "asOf",
            "businessDay",
            "currency",
            "customers",
            "wallets",
            "today",
            "attention",
            "reconciliation");
    assertThat(figures.get("currency").asString()).isEqualTo("THB");
    assertThat(figures.get("today").propertyNames())
        .containsExactlyInAnyOrder(
            "deposits",
            "withdrawals",
            "transfers",
            "transfersRejected",
            "transfersExpired",
            "transfersCancelled",
            "riskBlocks");
    assertThat(figures.get("customers").propertyNames())
        .containsExactlyInAnyOrder("pendingVerification", "active", "frozen", "suspended");
    assertThat(figures.get("wallets").propertyNames())
        .containsExactlyInAnyOrder("active", "frozen");
    assertThat(figures.get("attention").propertyNames())
        .containsExactlyInAnyOrder(
            "pendingKyc", "heldTransfers", "openInvestigations", "failedEmails");
    for (String movement : List.of("deposits", "withdrawals", "transfers")) {
      assertThat(figures.get("today").get(movement).propertyNames())
          .as(movement)
          .containsExactlyInAnyOrder("count", "amount");
    }
    String raw = response.getContentAsString();
    assertThat(UUID_LIKE.matcher(raw).find()).isFalse();
    assertThat(raw).doesNotContain("@", "Somchai", "Jaidee");
    // Exact sums keep their two decimals on the wire.
    assertThat(raw).containsPattern("\"deposits\":\\{\"count\":\\d+,\"amount\":\\d+\\.\\d{2}\\}");
  }

  /** The last reconciliation run, counts per check only, after a run of this instance. */
  @Test
  void theLastReconciliationRunIsShown() throws Exception {
    Account admin = admin();
    Instant started = clock.instant();
    reconciliation.reconcile();

    JsonNode run = dashboard(admin).get("reconciliation");

    assertThat(run.propertyNames())
        .containsExactlyInAnyOrder("finishedAt", "completed", "mismatches", "mismatchesByCheck");
    assertThat(Instant.parse(run.get("finishedAt").asString())).isAfterOrEqualTo(started);
    assertThat(run.get("completed").asBoolean()).isTrue();
    long sum = 0;
    for (String check : run.get("mismatchesByCheck").propertyNames()) {
      assertThat(check).isIn("1", "2", "3", "4", "5", "SUM");
      sum += run.get("mismatchesByCheck").get(check).asLong();
    }
    assertThat(run.get("mismatches").asLong()).isEqualTo(sum);
  }

  /**
   * The day is half-open in PostgreSQL: a posting at the start is in, one at the end is not. One
   * microsecond (PostgreSQL's precision) either side, so no other test's posting falls inside.
   */
  @Test
  void theDayKeepsItsStartAndExcludesItsEnd() throws Exception {
    Account customer = funded("100.00");
    Instant at =
        jdbc.queryForObject(
                "SELECT t.created_at FROM ledger.financial_transactions t"
                    + " JOIN wallet.deposits d ON d.reference = t.transaction_reference"
                    + " WHERE d.customer_id = ?",
                java.time.OffsetDateTime.class,
                customer.id())
            .toInstant();

    assertThat(ledgerFigures.activity(at, at.plusNanos(1_000)))
        .singleElement()
        .satisfies(
            row -> {
              assertThat(row.transactionType()).isEqualTo("DEPOSIT");
              assertThat(row.amount()).isEqualByComparingTo("100.00");
            });
    assertThat(ledgerFigures.activity(at.minusNanos(1_000), at)).isEmpty();
  }

  /** Every reader joins the snapshot's transaction and refuses to run without one. */
  @Test
  void theModuleReadersRunOnlyInsideTheSnapshot() {
    Instant to = clock.instant();
    Instant from = to.minusSeconds(60);
    List<Runnable> reads =
        List.of(
            accountReads::customerAccountsByStatus,
            kycReads::pendingReview,
            walletReads::walletsByStatus,
            notificationReads::failedEmails,
            () -> ledgerReads.activity(from, to),
            transferReads::held,
            () -> transferReads.endedWithoutPosting(from, to),
            () -> transferReads.blocked(from, to),
            riskReads::openInvestigations);
    for (Runnable read : reads) {
      assertThatExceptionOfType(IllegalTransactionStateException.class).isThrownBy(read::run);
    }
  }

  @Test
  void onlyAdminsCanReadIt() throws Exception {
    Account officer = officer();
    MockHttpServletResponse officerDenied = getAs(DASHBOARD, officer.token());
    MockHttpServletResponse customerDenied = getAs(DASHBOARD, customer().token());
    assertThat(officerDenied.getStatus()).isEqualTo(403);
    assertThat(errorCode(officerDenied)).isEqualTo("FORBIDDEN");
    assertThat(customerDenied.getStatus()).isEqualTo(403);
    assertThat(stable(customerDenied)).isEqualTo(stable(officerDenied));
    assertThat(getAs(DASHBOARD, withWallet().token()).getStatus()).isEqualTo(403);
    // The refusal is audited like any other; the read itself never is (P18-Q5).
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM audit.audit_logs"
                    + " WHERE action = 'ACCESS_DENIED' AND actor_id = ? AND new_value ->> 'path' = ?",
                Integer.class,
                officer.id(),
                DASHBOARD))
        .isEqualTo(1);
    // A wrong method for the wrong role is 403, not a 405 that reveals the path.
    assertThat(postAs(DASHBOARD, null, officer.token()).getStatus()).isEqualTo(403);

    MockHttpServletResponse anonymous = getAs(DASHBOARD, null);
    MockHttpServletResponse other = getAs("/api/v1/wallet", null);
    assertThat(anonymous.getStatus()).isEqualTo(401);
    assertThat(stable(anonymous)).isEqualTo(stable(other));

    assertThat(postAs(DASHBOARD, null, admin().token()).getStatus()).isEqualTo(405);
  }

  /** Neighbouring spellings of the path are the generic 404, never the figures. */
  @Test
  void aTrailingSlashOrASuffixIsTheGeneric404() throws Exception {
    String token = admin().token();
    MockHttpServletResponse reference = getAs("/api/v1/no-such-thing", token);
    assertThat(reference.getStatus()).isEqualTo(404);
    for (String path : List.of(DASHBOARD + "/", DASHBOARD + ".json", DASHBOARD + "/today")) {
      MockHttpServletResponse response = getAs(path, token);
      assertThat(response.getStatus()).as(path).isEqualTo(404);
      assertThat(stable(response)).as(path).isEqualTo(stable(reference));
    }
  }
}
