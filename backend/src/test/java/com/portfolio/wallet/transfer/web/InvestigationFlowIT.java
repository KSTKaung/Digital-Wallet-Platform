package com.portfolio.wallet.transfer.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.JsonNode;

/**
 * The compliance officer's investigations over real HTTP (documentations/06 MVP-ADR-24 Q13; doc 08
 * §4J.4 criteria 1–6, §4F F2): a risk {@code BLOCK} through the real transfer flow opens one, and
 * orphan assessments (Q4: an assessment without a transfer row) are inserted directly. Every
 * assertion reads only this test's own rows, except the ordering check, which holds for any page.
 */
class InvestigationFlowIT extends TransferReviewFlowSupport {

  static final String INVESTIGATIONS = "/api/v1/admin/investigations";
  private static final String OUTCOME = "Called the sender; the payment was legitimate";

  // Fixtures ------------------------------------------------------------------------------------

  /** A BLOCK through the real transfer flow; returns the transfer id. */
  UUID blockedTransfer(Account sender, Account recipient) throws Exception {
    MockHttpServletResponse blocked = transfer(sender, recipient, BLOCK);
    assertThat(blocked.getStatus()).as(blocked.getContentAsString()).isEqualTo(403);
    return (UUID)
        jdbc.queryForMap(
                "SELECT id FROM transfer.transfers WHERE sender_customer_id = ?"
                    + " AND status = 'BLOCKED' ORDER BY created_at DESC LIMIT 1",
                sender.id())
            .get("id");
  }

  UUID investigationOfTransfer(UUID transferId) {
    return jdbc.queryForObject(
        "SELECT i.id FROM risk.investigations i"
            + " JOIN risk.risk_assessments a ON a.id = i.assessment_id WHERE a.transfer_id = ?",
        UUID.class,
        transferId);
  }

  /**
   * An orphan BLOCK assessment of {@code customerId} with one rule hit and its open investigation,
   * as a lost transfer transaction leaves them (Q4); returns the investigation id.
   */
  UUID orphanInvestigation(UUID customerId) throws SQLException {
    UUID assessment = UUID.randomUUID();
    insert(
        "risk.risk_assessments",
        row(
            "id",
            assessment,
            "transfer_id",
            UUID.randomUUID(),
            "customer_id",
            customerId,
            "amount",
            new BigDecimal("2500.00"),
            "currency",
            THB,
            "score",
            95,
            "decision",
            "BLOCK"));
    insert(
        "risk.risk_rule_hits",
        row("assessment_id", assessment, "rule_code", "TRANSFER_AMOUNT", "weight", 95));
    UUID id = UUID.randomUUID();
    insert("risk.investigations", row("id", id, "assessment_id", assessment));
    return id;
  }

  Map<String, Object> investigationRow(UUID id) {
    return jdbc.queryForMap(
        "SELECT status, closed_at, closed_by, outcome FROM risk.investigations WHERE id = ?", id);
  }

  List<Map<String, Object>> closeAudits(UUID id) {
    return jdbc.queryForList(
        "SELECT actor_id, actor_type, resource, result, client_ip::text AS client_ip,"
            + " old_value::text AS old_value, new_value::text AS new_value FROM audit.audit_logs"
            + " WHERE action = 'INVESTIGATION_CLOSE' AND resource_id = ? ORDER BY id",
        id.toString());
  }

  int auditRowsFor(UUID id) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit.audit_logs WHERE resource_id = ?",
        Integer.class,
        id.toString());
  }

  MockHttpServletResponse closeAs(UUID id, Object body, String token) throws Exception {
    return postAs(INVESTIGATIONS + "/" + id + "/close", body, token);
  }

  static Map<String, Object> outcome(String text) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("outcome", text);
    return body;
  }

  private void assertStillOpen(UUID id) {
    Map<String, Object> row = investigationRow(id);
    assertThat(row.get("status")).isEqualTo("OPEN");
    assertThat(row.get("closed_at")).isNull();
    assertThat(row.get("closed_by")).isNull();
    assertThat(row.get("outcome")).isNull();
    assertThat(auditRowsFor(id)).isZero();
  }

  private List<String> listedIds(String query, String token) throws Exception {
    MockHttpServletResponse response = getAs(INVESTIGATIONS + "?" + query, token);
    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
    List<String> ids = new ArrayList<>();
    body(response).get("items").forEach(item -> ids.add(item.get("investigationId").asString()));
    return ids;
  }

  // List (criterion 1) --------------------------------------------------------------------------

  @Test
  void theListIsNewestFirstThenByIdAndFiltersByStatus() throws Exception {
    Account officer = officer();
    UUID sender = UUID.randomUUID();
    UUID first = orphanInvestigation(sender);
    UUID second = orphanInvestigation(sender);
    UUID third = orphanInvestigation(sender);
    assertThat(closeAs(second, outcome(OUTCOME), officer.token()).getStatus()).isEqualTo(200);

    MockHttpServletResponse response = getAs(INVESTIGATIONS + "?size=100", officer.token());
    assertThat(response.getStatus()).isEqualTo(200);
    JsonNode page = body(response);
    List<JsonNode> items = new ArrayList<>();
    page.get("items").forEach(items::add);
    // Every page is ordered by openedAt descending, then by id.
    Comparator<JsonNode> order =
        Comparator.<JsonNode, Instant>comparing(
                item -> Instant.parse(item.get("openedAt").asString()), Comparator.reverseOrder())
            .thenComparing(item -> UUID.fromString(item.get("investigationId").asString()));
    assertThat(items).isSortedAccordingTo(order);
    List<String> expected =
        jdbc.queryForList(
            "SELECT id::text FROM risk.investigations WHERE id IN (?, ?, ?)"
                + " ORDER BY opened_at DESC, id",
            String.class,
            first,
            second,
            third);
    List<String> listed = items.stream().map(i -> i.get("investigationId").asString()).toList();
    assertThat(listed.stream().filter(expected::contains).toList()).isEqualTo(expected);
    JsonNode item = items.get(listed.indexOf(third.toString()));
    assertThat(item.propertyNames())
        .containsExactlyInAnyOrder(
            "investigationId", "status", "openedAt", "closedAt", "score", "amount", "currency");
    assertThat(item.get("status").asString()).isEqualTo("OPEN");
    assertThat(item.get("closedAt").isNull()).isTrue();
    assertThat(item.get("score").asInt()).isEqualTo(95);
    assertThat(item.get("amount").decimalValue()).isEqualByComparingTo("2500.00");
    // Two decimals on the wire (MVP-ADR-21); the test parser reads numbers as doubles.
    assertThat(response.getContentAsString()).contains("\"amount\":2500.00,");
    assertThat(item.get("currency").asString()).isEqualTo("THB");
    JsonNode closed = items.get(listed.indexOf(second.toString()));
    assertThat(closed.get("status").asString()).isEqualTo("CLOSED");
    assertThat(closed.get("closedAt").isNull()).isFalse();

    // OPEN and CLOSED filter; the newest rows are on the first page.
    List<String> open = listedIds("status=OPEN&size=100", officer.token());
    assertThat(open).contains(first.toString(), third.toString()).doesNotContain(second.toString());
    List<String> closedIds = listedIds("status=CLOSED&size=100", officer.token());
    assertThat(closedIds).contains(second.toString()).doesNotContain(third.toString());
    for (String status : List.of("OPEN", "CLOSED")) {
      body(getAs(INVESTIGATIONS + "?size=100&status=" + status, officer.token()))
          .get("items")
          .forEach(i -> assertThat(i.get("status").asString()).isEqualTo(status));
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"status=open", "status=ALL", "status=", "status=PENDING_REVIEW"})
  void anotherStatusIs400NamingTheParameter(String query) throws Exception {
    MockHttpServletResponse response = getAs(INVESTIGATIONS + "?" + query, officer().token());

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(errorCode(response)).isEqualTo("VALIDATION_ERROR");
    assertThat(body(response).get("message").asString())
        .isEqualTo("status: must be OPEN or CLOSED");
  }

  @Test
  void pagingIsBoundedAndCountsEveryRow() throws Exception {
    Account officer = officer();
    orphanInvestigation(UUID.randomUUID());
    orphanInvestigation(UUID.randomUUID());
    for (String query : List.of("size=0", "size=101", "page=-1")) {
      MockHttpServletResponse response = getAs(INVESTIGATIONS + "?" + query, officer.token());
      assertThat(response.getStatus()).as(query).isEqualTo(400);
      assertThat(errorCode(response)).isEqualTo("VALIDATION_ERROR");
    }

    JsonNode one = body(getAs(INVESTIGATIONS + "?size=1&page=1", officer.token()));
    assertThat(one.get("items")).hasSize(1);
    JsonNode info = one.get("page");
    assertThat(info.get("page").asInt()).isEqualTo(1);
    assertThat(info.get("size").asInt()).isEqualTo(1);
    assertThat(info.get("totalElements").asLong()).isGreaterThanOrEqualTo(2);
    assertThat(info.get("totalPages").asLong()).isEqualTo(info.get("totalElements").asLong());
    assertThat(body(getAs(INVESTIGATIONS + "?size=100", officer.token())).get("items").size())
        .isLessThanOrEqualTo(100);
    assertThat(body(getAs(INVESTIGATIONS + "?page=100000&size=100", officer.token())).get("items"))
        .isEmpty();
  }

  // Detail (criterion 2) ------------------------------------------------------------------------

  @Test
  void theDetailOfABlockedTransferHasTheTransferTheAssessmentAndTheSender() throws Exception {
    Account sender = funded("2000.00");
    Account recipient = withWallet();
    UUID transferId = blockedTransfer(sender, recipient);
    UUID id = investigationOfTransfer(transferId);

    MockHttpServletResponse response = getAs(INVESTIGATIONS + "/" + id, officer().token());

    assertThat(response.getStatus()).isEqualTo(200);
    JsonNode detail = body(response);
    JsonNode investigation = detail.get("investigation");
    assertThat(investigation.get("id").asString()).isEqualTo(id.toString());
    assertThat(investigation.get("status").asString()).isEqualTo("OPEN");
    assertThat(investigation.get("openedAt").isNull()).isFalse();
    for (String field : List.of("closedAt", "closedBy", "outcome")) {
      assertThat(investigation.get(field).isNull()).as(field).isTrue();
    }
    Map<String, Object> assessment =
        jdbc.queryForMap(
            "SELECT id, score, decision FROM risk.risk_assessments WHERE transfer_id = ?",
            transferId);
    JsonNode a = detail.get("assessment");
    assertThat(a.get("assessmentId").asString()).isEqualTo(assessment.get("id").toString());
    assertThat(a.get("transferId").asString()).isEqualTo(transferId.toString());
    assertThat(a.get("score").asInt()).isEqualTo(((Number) assessment.get("score")).intValue());
    assertThat(a.get("decision").asString()).isEqualTo("BLOCK");
    assertThat(a.get("amount").decimalValue()).isEqualByComparingTo(BLOCK);
    assertThat(response.getContentAsString()).contains("\"amount\":" + BLOCK + ",");
    assertThat(a.get("currency").asString()).isEqualTo("THB");
    assertThat(a.get("rules").toString())
        .isEqualTo(
            "[{\"code\":\"TRANSFER_AMOUNT\",\"weight\":87},"
                + "{\"code\":\"NEW_SENDER_WALLET\",\"weight\":2},"
                + "{\"code\":\"NEW_RECIPIENT\",\"weight\":1}]");
    JsonNode transfer = detail.get("transfer");
    assertThat(transfer.get("transferId").asString()).isEqualTo(transferId.toString());
    assertThat(transfer.get("reference").asString())
        .isEqualTo(transferRow(transferId).get("reference"));
    assertThat(transfer.get("status").asString()).isEqualTo("BLOCKED");
    Map<String, Object> names =
        jdbc.queryForMap(
            "SELECT first_name, last_name FROM usr.customers WHERE user_id = ?", sender.id());
    JsonNode senderNode = detail.get("sender");
    assertThat(senderNode.get("customerId").asString()).isEqualTo(sender.id().toString());
    assertThat(senderNode.get("firstName").asString()).isEqualTo(names.get("first_name"));
    assertThat(senderNode.get("lastName").asString()).isEqualTo(names.get("last_name"));
    // No recipient and no wallet numbers (I-Q3), and never the customer's description.
    assertThat(response.getContentAsString())
        .doesNotContain(
            recipient.id().toString(), numberOf(sender), numberOf(recipient), "rent", "recipient");
  }

  @Test
  void theDetailOfAnOrphanAssessmentHasNoTransfer() throws Exception {
    Account sender = withWallet();
    UUID id = orphanInvestigation(sender.id());

    MockHttpServletResponse response = getAs(INVESTIGATIONS + "/" + id, officer().token());

    assertThat(response.getStatus()).isEqualTo(200);
    JsonNode detail = body(response);
    assertThat(detail.has("transfer")).isTrue();
    assertThat(detail.get("transfer").isNull()).isTrue();
    assertThat(detail.get("assessment").get("rules").toString())
        .isEqualTo("[{\"code\":\"TRANSFER_AMOUNT\",\"weight\":95}]");
    assertThat(detail.get("sender").get("customerId").asString()).isEqualTo(sender.id().toString());
    assertThat(detail.get("sender").get("firstName").asString()).isEqualTo("Somchai");
  }

  @Test
  void anUnknownIdIsTheGenericNotFoundForTheDetailAndTheClose() throws Exception {
    Account officer = officer();
    UUID unknown = UUID.randomUUID();

    MockHttpServletResponse detail = getAs(INVESTIGATIONS + "/" + unknown, officer.token());
    MockHttpServletResponse closed = closeAs(unknown, outcome(OUTCOME), officer.token());
    MockHttpServletResponse otherUnknown =
        getAs(INVESTIGATIONS + "/" + UUID.randomUUID(), officer.token());

    for (MockHttpServletResponse response : List.of(detail, closed, otherUnknown)) {
      assertThat(response.getStatus()).isEqualTo(404);
      assertThat(errorCode(response)).isEqualTo("NOT_FOUND");
    }
    assertThat(stable(detail)).isEqualTo(stable(closed)).isEqualTo(stable(otherUnknown));
    assertThat(auditRowsFor(unknown)).isZero();
  }

  // Close (criteria 3 and 4) --------------------------------------------------------------------

  @Test
  void aCloseReturnsTheClosedDetailAndWritesExactlyOneAuditRowWithoutTheOutcome() throws Exception {
    Account sender = funded("2000.00");
    Account recipient = withWallet();
    UUID id = investigationOfTransfer(blockedTransfer(sender, recipient));
    Account officer = officer();

    MockHttpServletResponse response =
        send(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(
                    INVESTIGATIONS + "/" + id + "/close")
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .content(jsonMapper.writeValueAsString(outcome("  " + OUTCOME + " ")))
                .with(
                    r -> {
                      r.setRemoteAddr("203.0.113.77");
                      return r;
                    }),
            officer.token());

    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
    Map<String, Object> row = investigationRow(id);
    assertThat(row.get("status")).isEqualTo("CLOSED");
    assertThat(row.get("closed_by")).isEqualTo(officer.id());
    // Stored normalised (stripped).
    assertThat(row.get("outcome")).isEqualTo(OUTCOME);
    JsonNode investigation = body(response).get("investigation");
    assertThat(investigation.get("status").asString()).isEqualTo("CLOSED");
    assertThat(investigation.get("closedBy").asString()).isEqualTo(officer.id().toString());
    assertThat(investigation.get("outcome").asString()).isEqualTo(OUTCOME);
    // closedAt is the database's time.
    assertThat(Instant.parse(investigation.get("closedAt").asString()))
        .isEqualTo(((java.sql.Timestamp) row.get("closed_at")).toInstant());
    assertThat(body(response).get("transfer").get("status").asString()).isEqualTo("BLOCKED");

    List<Map<String, Object>> audits = closeAudits(id);
    assertThat(audits).hasSize(1);
    Map<String, Object> audit = audits.getFirst();
    assertThat(audit.get("actor_id")).isEqualTo(officer.id());
    assertThat(audit.get("actor_type")).isEqualTo("STAFF");
    assertThat(audit.get("resource")).isEqualTo("INVESTIGATION");
    assertThat(audit.get("result")).isEqualTo("SUCCESS");
    assertThat((String) audit.get("client_ip")).startsWith("203.0.113.77");
    assertThat(audit.get("old_value")).isEqualTo("{\"status\": \"OPEN\"}");
    assertThat(audit.get("new_value")).isEqualTo("{\"status\": \"CLOSED\"}");
    assertThat(auditRowsFor(id)).isOne();
  }

  @Test
  void aSecondCloseIs409AndChangesNothing() throws Exception {
    UUID id = orphanInvestigation(UUID.randomUUID());
    Account first = officer();
    assertThat(closeAs(id, outcome(OUTCOME), first.token()).getStatus()).isEqualTo(200);
    Map<String, Object> closed = investigationRow(id);

    for (Account officer : List.of(first, officer())) {
      MockHttpServletResponse again = closeAs(id, outcome("Another outcome"), officer.token());
      assertThat(again.getStatus()).isEqualTo(409);
      assertThat(errorCode(again)).isEqualTo("INVALID_INVESTIGATION_STATE");
      assertThat(body(again).get("message").asString())
          .isEqualTo("The investigation is no longer OPEN");
    }

    assertThat(investigationRow(id)).isEqualTo(closed);
    assertThat(closeAudits(id)).hasSize(1);
    assertThat(auditRowsFor(id)).isOne();
  }

  /** An invalid outcome is checked first, even for a closed investigation. */
  @Test
  void anInvalidOutcomeOnAClosedInvestigationIsStill400() throws Exception {
    UUID id = orphanInvestigation(UUID.randomUUID());
    Account officer = officer();
    assertThat(closeAs(id, outcome(OUTCOME), officer.token()).getStatus()).isEqualTo(200);

    MockHttpServletResponse response = closeAs(id, outcome(" "), officer.token());

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(auditRowsFor(id)).isOne();
  }

  @ParameterizedTest
  @ValueSource(
      strings = {"MISSING", "NULL", "", "   ", "?!?", "TOO_LONG", "bad\u0007bell", "hidden​space"})
  void anInvalidOutcomeIs400NamingTheFieldAndChangesNothing(String value) throws Exception {
    UUID id = orphanInvestigation(UUID.randomUUID());
    Object body =
        switch (value) {
          case "MISSING" -> Map.of();
          case "NULL" -> outcome(null);
          case "TOO_LONG" -> outcome("a".repeat(501));
          default -> outcome(value);
        };

    MockHttpServletResponse response = closeAs(id, body, officer().token());

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(errorCode(response)).isEqualTo("VALIDATION_ERROR");
    String message = body(response).get("message").asString();
    assertThat(message).startsWith("outcome: ");
    if (!value.isBlank() && !value.equals("MISSING") && !value.equals("NULL")) {
      assertThat(message).doesNotContain(value.equals("TOO_LONG") ? "aaaa" : value);
    }
    assertStillOpen(id);
  }

  @Test
  void anOutcomeOfExactly500CharactersIsAccepted() throws Exception {
    UUID id = orphanInvestigation(UUID.randomUUID());
    String longest = "b".repeat(500);

    assertThat(closeAs(id, outcome(longest), officer().token()).getStatus()).isEqualTo(200);
    assertThat(investigationRow(id).get("outcome")).isEqualTo(longest);
  }

  // Roles (criterion 5) -------------------------------------------------------------------------

  @Test
  void adminsAndCustomersGet403AndAnonymousCallers401OnEveryEndpoint() throws Exception {
    UUID id = orphanInvestigation(UUID.randomUUID());
    String admin = account(com.portfolio.wallet.auth.domain.Role.ADMIN).token();
    String customer = customer().token();
    for (String token : new String[] {admin, customer, null}) {
      int expected = token == null ? 401 : 403;
      String code = token == null ? "UNAUTHORIZED" : "FORBIDDEN";
      for (MockHttpServletResponse response :
          List.of(
              getAs(INVESTIGATIONS, token),
              getAs(INVESTIGATIONS + "/" + id, token),
              closeAs(id, outcome(OUTCOME), token))) {
        assertThat(response.getStatus()).isEqualTo(expected);
        assertThat(errorCode(response)).isEqualTo(code);
      }
    }
    Map<String, Object> row = investigationRow(id);
    assertThat(row.get("status")).isEqualTo("OPEN");
    assertThat(row.get("outcome")).isNull();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM audit.audit_logs WHERE action = 'INVESTIGATION_CLOSE'"
                    + " AND resource_id = ?",
                Integer.class,
                id.toString()))
        .isZero();
  }

  /** Investigations are never deleted: no delete mapping, and the row stays. */
  @Test
  void thereIsNoDelete() throws Exception {
    UUID id = orphanInvestigation(UUID.randomUUID());

    MockHttpServletResponse response = send(delete(INVESTIGATIONS + "/" + id), officer().token());

    assertThat(response.getStatus()).isEqualTo(405);
    assertThat(investigationRow(id).get("status")).isEqualTo("OPEN");
  }

  // Concurrency (criterion 6) -------------------------------------------------------------------

  /**
   * Two officers close the same investigation at once. A third connection holds the row lock until
   * both closes are seen waiting on it (or a short bound passes), so both really race: exactly one
   * {@code 200}, one {@code 409}, one audit row.
   */
  @Test
  void ofTwoConcurrentClosesExactlyOneSucceeds() throws Exception {
    UUID id = orphanInvestigation(UUID.randomUUID());
    Account a = officer();
    Account b = officer();
    ExecutorService pool = Executors.newFixedThreadPool(2);
    List<MockHttpServletResponse> responses = new ArrayList<>();
    try (Connection holder = openTransaction()) {
      queryOne(
          holder, "SELECT id FROM risk.investigations WHERE id = ? FOR UPDATE", UUID.class, id);
      List<Callable<MockHttpServletResponse>> closes =
          List.of(
              () -> closeAs(id, outcome("Outcome A"), a.token()),
              () -> closeAs(id, outcome("Outcome B"), b.token()));
      List<Future<MockHttpServletResponse>> futures = new ArrayList<>();
      closes.forEach(close -> futures.add(pool.submit(close)));
      awaitWaitingCloses(2, 1_500);
      holder.rollback();
      for (Future<MockHttpServletResponse> future : futures) {
        responses.add(future.get(60, TimeUnit.SECONDS));
      }
    } finally {
      pool.shutdownNow();
    }

    List<Integer> statuses = responses.stream().map(MockHttpServletResponse::getStatus).toList();
    assertThat(statuses).containsExactlyInAnyOrder(200, 409);
    MockHttpServletResponse lost = responses.get(statuses.indexOf(409));
    assertThat(errorCode(lost)).isEqualTo("INVALID_INVESTIGATION_STATE");
    MockHttpServletResponse won = responses.get(statuses.indexOf(200));
    Map<String, Object> row = investigationRow(id);
    assertThat(row.get("status")).isEqualTo("CLOSED");
    assertThat(row.get("outcome").toString())
        .isEqualTo(body(won).get("investigation").get("outcome").asString());
    assertThat(closeAudits(id)).hasSize(1);
    assertThat(closeAudits(id).getFirst().get("actor_id")).isEqualTo(row.get("closed_by"));
  }

  /** Polls until {@code count} close statements wait on a lock, for at most {@code millis}. */
  private void awaitWaitingCloses(int count, long millis) throws InterruptedException {
    long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(millis);
    while (System.nanoTime() < deadline) {
      Integer waiting =
          jdbc.queryForObject(
              "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'"
                  + " AND query LIKE 'UPDATE risk.investigations%'",
              Integer.class);
      if (waiting != null && waiting >= count) {
        return;
      }
      Thread.sleep(10);
    }
  }
}
