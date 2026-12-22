package com.portfolio.wallet.admin.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.portfolio.wallet.audit.application.AuditCategory;
import com.portfolio.wallet.auth.domain.Role;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;

/**
 * The staff audit-log read over real HTTP and PostgreSQL (documentations/06 MVP-ADR-28; doc 08
 * §4K.4 criteria 1–8).
 *
 * <p>The audit table is shared by every test and append-only, so each test inserts its own rows,
 * backdated with the triggers disabled to a random second between 1980 and 2000 that nothing else
 * writes, and reads only a window around them. Two tests' random windows can still overlap, so
 * every exact-result assertion also filters by a marker only that test's rows carry: a fresh {@code
 * actorId} per test (also on anonymous and system rows, which carry none in production), or a fresh
 * {@code resourceId}. Only assertions of the form "contains this row, not that one" read without a
 * marker, because they hold whatever else is in the window. The {@code AUDIT_LOG_READ} checks use a
 * fresh staff account per test.
 */
class AuditLogReadIT extends AdminFlowSupport {

  static final String AUDIT_LOGS = "/api/v1/admin/audit-logs";
  private static final String HASH = "0123456789abcdef".repeat(4);
  private static final String CLIENT_IP_MARKER = "203.0.113.77";
  private static final String VALUE_MARKER = "value-marker-7f3a";
  private static final String DEVICE_MARKER = "device-marker-9c1e";

  // Fixtures ------------------------------------------------------------------------------------

  /** A random whole second between 1980 and 2000, far from every other test's audit rows. */
  static Instant window() {
    long span = Duration.ofDays(20L * 365).toSeconds();
    return Instant.parse("1980-01-01T00:00:00Z")
        .plusSeconds(ThreadLocalRandom.current().nextLong(span));
  }

  /** Commits one audit row at {@code at}, triggers disabled so the time stays; returns its id. */
  long auditRow(
      Instant at,
      String actorType,
      UUID actorId,
      String action,
      String resource,
      String resourceId,
      String result)
      throws Exception {
    long[] id = new long[1];
    withTriggersDisabled(
        c ->
            id[0] =
                queryOne(
                    c,
                    "INSERT INTO audit.audit_logs (occurred_at, actor_type, actor_id, action,"
                        + " resource, resource_id, result, client_ip, device, correlation_id,"
                        + " old_value, new_value)"
                        + " VALUES (?, ?, ?, ?, ?, ?, ?, ?::inet, ?, ?, ?::jsonb, ?::jsonb)"
                        + " RETURNING id",
                    Long.class,
                    at.atOffset(ZoneOffset.UTC),
                    actorType,
                    actorId,
                    action,
                    resource,
                    resourceId,
                    result,
                    CLIENT_IP_MARKER,
                    DEVICE_MARKER,
                    "corr-" + action,
                    "{\"old\":\"" + VALUE_MARKER + "\"}",
                    "{\"new\":\"" + VALUE_MARKER + "\"}"));
    return id[0];
  }

  /** A staff row of {@code marker}, the test's own actor id. */
  long auditRow(Instant at, UUID marker, String action) throws Exception {
    return auditRow(at, "STAFF", marker, action, "TEST", null, "SUCCESS");
  }

  /** {@code params} narrowed to the rows of {@code marker}. */
  static Map<String, String> only(Map<String, String> params, UUID marker) {
    return param(params, "actorId", marker.toString());
  }

  String staffToken(AuditCategory category) throws Exception {
    return account(Role.valueOf(category.name())).token();
  }

  MockHttpServletResponse read(String token, Map<String, String> params) throws Exception {
    MockHttpServletRequestBuilder request = get(AUDIT_LOGS);
    params.forEach(request::param);
    return send(request, token);
  }

  static Map<String, String> range(Instant from, Instant to) {
    Map<String, String> params = new LinkedHashMap<>();
    params.put("from", from.toString());
    if (to != null) {
      params.put("to", to.toString());
    }
    return params;
  }

  static Map<String, String> param(Map<String, String> params, String name, String value) {
    Map<String, String> copy = new LinkedHashMap<>(params);
    copy.put(name, value);
    return copy;
  }

  JsonNode okBody(MockHttpServletResponse response) throws Exception {
    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
    return body(response);
  }

  static List<JsonNode> items(JsonNode page) {
    List<JsonNode> items = new ArrayList<>();
    page.get("items").forEach(items::add);
    return items;
  }

  static List<Long> ids(JsonNode page) {
    return items(page).stream().map(item -> item.get("id").asLong()).toList();
  }

  List<Map<String, Object>> readAudits(UUID staffId) {
    return jdbc.queryForList(
        "SELECT actor_type, action, resource, resource_id, result, client_ip::text AS client_ip,"
            + " old_value::text AS old_value, new_value::text AS new_value"
            + " FROM audit.audit_logs WHERE action = 'AUDIT_LOG_READ' AND actor_id = ?",
        staffId);
  }

  // Roles (criterion 1) -------------------------------------------------------------------------

  @ParameterizedTest
  @EnumSource(AuditCategory.class)
  void bothStaffRolesGet200(AuditCategory category) throws Exception {
    Instant from = window();
    JsonNode page =
        okBody(
            read(
                staffToken(category),
                only(range(from, from.plus(Duration.ofHours(1))), UUID.randomUUID())));

    assertThat(page.get("items")).isEmpty();
    assertThat(page.get("page").get("totalElements").asLong()).isZero();
  }

  @Test
  void aCustomerGets403AndAnAnonymousCallerTheSame401AsAnyPath() throws Exception {
    Instant from = window();
    MockHttpServletResponse customer = read(customer().token(), range(from, null));
    assertThat(customer.getStatus()).isEqualTo(403);
    assertThat(errorCode(customer)).isEqualTo("FORBIDDEN");

    MockHttpServletResponse anonymous = read(null, range(from, null));
    assertThat(anonymous.getStatus()).isEqualTo(401);
    assertThat(stable(anonymous)).isEqualTo(stable(getAs("/api/v1/no-such-path", null)));
  }

  @ParameterizedTest
  @EnumSource(AuditCategory.class)
  void thereIsNoWriteMethod(AuditCategory category) throws Exception {
    String token = staffToken(category);
    for (MockHttpServletRequestBuilder request :
        List.of(post(AUDIT_LOGS), put(AUDIT_LOGS), delete(AUDIT_LOGS))) {
      assertThat(send(request, token).getStatus()).isEqualTo(405);
    }
  }

  // Category isolation (criterion 2) ------------------------------------------------------------

  @Test
  void eachRoleSeesOnlyItsCategoryWhateverTheFilters() throws Exception {
    Instant from = window();
    UUID actor = UUID.randomUUID();
    String shared = UUID.randomUUID().toString();
    long adminRow = auditRow(from, "STAFF", actor, "WALLET_FREEZE", "WALLET", shared, "SUCCESS");
    long complianceRow =
        auditRow(from.plusSeconds(1), "STAFF", actor, "TRANSFER", "WALLET", shared, "SUCCESS");
    long unknownRow =
        auditRow(from.plusSeconds(2), "STAFF", actor, "SOMETHING_NEW", "WALLET", shared, "SUCCESS");
    Map<String, String> window = range(from, from.plus(Duration.ofHours(1)));
    List<Map<String, String>> filters =
        List.of(
            window,
            param(window, "actorId", actor.toString()),
            param(window, "resourceId", shared),
            param(param(window, "actorId", actor.toString()), "resourceId", shared),
            param(window, "resource", "WALLET"),
            param(window, "result", "SUCCESS"),
            param(
                param(param(window, "resource", "WALLET"), "result", "SUCCESS"),
                "actorId",
                actor.toString()));

    for (AuditCategory category : AuditCategory.values()) {
      String token = staffToken(category);
      long own = category == AuditCategory.ADMIN ? adminRow : complianceRow;
      long other = category == AuditCategory.ADMIN ? complianceRow : adminRow;
      for (Map<String, String> filter : filters) {
        JsonNode page = okBody(read(token, filter));
        assertThat(ids(page)).as("%s %s", category, filter).contains(own);
        assertThat(ids(page)).as("%s %s", category, filter).doesNotContain(other, unknownRow);
        items(page)
            .forEach(item -> assertThat(category.contains(item.get("action").asString())).isTrue());
      }
      // The own action as a filter narrows to it; this test's actor keeps other tests' rows out.
      String ownAction = category == AuditCategory.ADMIN ? "WALLET_FREEZE" : "TRANSFER";
      assertThat(ids(okBody(read(token, only(param(window, "action", ownAction), actor)))))
          .containsExactly(own);
    }
  }

  @Test
  void anActionOfTheOtherCategoryIs400ForBothRoles() throws Exception {
    Instant from = window();
    UUID marker = UUID.randomUUID();
    auditRow(from, marker, "TRANSFER");
    auditRow(from, marker, "LOGIN");
    Map<String, String> window = range(from, from.plusSeconds(60));

    MockHttpServletResponse admin =
        read(staffToken(AuditCategory.ADMIN), param(window, "action", "TRANSFER"));
    MockHttpServletResponse officer =
        read(staffToken(AuditCategory.COMPLIANCE_OFFICER), param(window, "action", "LOGIN"));

    for (MockHttpServletResponse response : List.of(admin, officer)) {
      assertThat(response.getStatus()).isEqualTo(400);
      assertThat(errorCode(response)).isEqualTo("VALIDATION_ERROR");
      assertThat(body(response).get("message").asString()).startsWith("action:");
    }
  }

  // Validation (criterion 3) --------------------------------------------------------------------

  @Test
  void everyInvalidRequestIs400NamingTheFieldNotTheValueAndIsNotAudited() throws Exception {
    Account staff = account(Role.ADMIN);
    Instant to = window();
    Instant from = to.minus(Duration.ofHours(31L * 24));
    Map<String, String> ok = range(from, to);
    Map<String, Map<String, String>> cases = new LinkedHashMap<>();
    cases.put("from", Map.of());
    cases.put("from ", Map.of("from", "1990-01-01T00:00:00"));
    cases.put("to", Map.of("from", from.toString(), "to", "1990-01-01T00:00:00"));
    cases.put("from  ", range(to, from));
    cases.put("from   ", range(from.minusSeconds(1), to));
    cases.put("action", param(ok, "action", "TRANSFER"));
    cases.put("resource", param(ok, "resource", "bad-resource"));
    cases.put("resourceId", param(ok, "resourceId", "bad-resource-id"));
    cases.put("actorId", param(ok, "actorId", "bad-actor-id"));
    cases.put("result", param(ok, "result", "bad-result"));
    cases.put("size", param(ok, "size", "101"));
    cases.put("size ", param(ok, "size", "0"));
    cases.put("page", param(ok, "page", "-1"));

    for (Map.Entry<String, Map<String, String>> entry : cases.entrySet()) {
      String field = entry.getKey().strip();
      MockHttpServletResponse response = read(staff.token(), entry.getValue());
      assertThat(response.getStatus()).as(entry.getKey()).isEqualTo(400);
      assertThat(errorCode(response)).isEqualTo("VALIDATION_ERROR");
      assertThat(body(response).get("message").asString())
          .as(entry.getKey())
          .startsWith(field + ":");
      assertThat(response.getContentAsString()).doesNotContain("bad-", "1990-01-01T00:00:00");
    }
    assertThat(readAudits(staff.id())).isEmpty();

    // Exactly 31 × 24 hours is allowed.
    okBody(read(staff.token(), ok));
  }

  // Range (criterion 4) -------------------------------------------------------------------------

  @Test
  void theRangeIsHalfOpen() throws Exception {
    Instant from = window();
    Instant boundary = from.plus(Duration.ofHours(1));
    UUID marker = UUID.randomUUID();
    long atFrom = auditRow(from, marker, "LOGIN");
    long atBoundary = auditRow(boundary, marker, "LOGIN");
    String token = staffToken(AuditCategory.ADMIN);

    assertThat(ids(okBody(read(token, only(range(from, boundary), marker)))))
        .containsExactly(atFrom);
    assertThat(ids(okBody(read(token, only(range(boundary, boundary.plusSeconds(1)), marker)))))
        .containsExactly(atBoundary);
    assertThat(ids(okBody(read(token, only(range(boundary, boundary), marker))))).isEmpty();
  }

  @Test
  void anAbsentToMeansTheServersCurrentTime() throws Exception {
    // Ten minutes either side of now, so a small difference between the database's and the
    // application's clocks cannot decide the outcome.
    Instant now = clock.instant().truncatedTo(ChronoUnit.SECONDS);
    UUID actor = UUID.randomUUID();
    long past =
        auditRow(
            now.minus(Duration.ofMinutes(10)), "STAFF", actor, "LOGIN", "USER", null, "SUCCESS");
    long future =
        auditRow(
            now.plus(Duration.ofMinutes(10)), "STAFF", actor, "LOGIN", "USER", null, "SUCCESS");

    JsonNode page =
        okBody(
            read(
                staffToken(AuditCategory.ADMIN),
                param(range(now.minus(Duration.ofHours(1)), null), "actorId", actor.toString())));

    assertThat(ids(page)).containsExactly(past).doesNotContain(future);
  }

  @Test
  void anOffsetOtherThanUtcIsTheSameInstant() throws Exception {
    Instant from = window();
    UUID marker = UUID.randomUUID();
    long row = auditRow(from.plusSeconds(30), marker, "LOGIN");
    Map<String, String> bangkok = new LinkedHashMap<>();
    bangkok.put("from", from.atOffset(ZoneOffset.ofHours(7)).toString());
    bangkok.put("to", from.plusSeconds(60).atOffset(ZoneOffset.ofHours(7)).toString());

    JsonNode page = okBody(read(staffToken(AuditCategory.ADMIN), only(bangkok, marker)));

    assertThat(ids(page)).containsExactly(row);
  }

  // Order and paging (criterion 5) --------------------------------------------------------------

  @Test
  void newestFirstThenIdDescendingWithCorrectTotals() throws Exception {
    Instant from = window();
    UUID marker = UUID.randomUUID();
    long oldest = auditRow(from, marker, "DEPOSIT");
    long tieLow = auditRow(from.plusSeconds(5), marker, "TRANSFER");
    long tieHigh = auditRow(from.plusSeconds(5), marker, "WITHDRAWAL");
    long newest = auditRow(from.plusSeconds(9), marker, "RISK_DECISION");
    long middle = auditRow(from.plusSeconds(3), marker, "WALLET_LOOKUP");
    String token = staffToken(AuditCategory.COMPLIANCE_OFFICER);
    Map<String, String> window = only(range(from, from.plusSeconds(60)), marker);

    List<Long> expected = List.of(newest, tieHigh, tieLow, middle, oldest);
    assertThat(ids(okBody(read(token, window)))).isEqualTo(expected);

    List<Long> paged = new ArrayList<>();
    for (int page = 0; page < 3; page++) {
      JsonNode body =
          okBody(read(token, param(param(window, "size", "2"), "page", Integer.toString(page))));
      assertThat(body.get("page").get("page").asInt()).isEqualTo(page);
      assertThat(body.get("page").get("size").asInt()).isEqualTo(2);
      assertThat(body.get("page").get("totalElements").asLong()).isEqualTo(5);
      assertThat(body.get("page").get("totalPages").asLong()).isEqualTo(3);
      paged.addAll(ids(body));
    }
    assertThat(paged).isEqualTo(expected);

    // A page past the end is empty, with the same totals (no page query is run for it).
    for (String pastTheEnd : List.of("3", "1000000", Integer.toString(Integer.MAX_VALUE))) {
      JsonNode body = okBody(read(token, param(param(window, "size", "2"), "page", pastTheEnd)));
      assertThat(body.get("items")).as(pastTheEnd).isEmpty();
      assertThat(body.get("page").get("page").asInt()).isEqualTo(Integer.parseInt(pastTheEnd));
      assertThat(body.get("page").get("totalElements").asLong()).isEqualTo(5);
      assertThat(body.get("page").get("totalPages").asLong()).isEqualTo(3);
    }
  }

  // Fields and resourceId (criterion 6) ---------------------------------------------------------

  @Test
  void itemsHaveExactlyTheNineFieldsAndNeverTheIpDeviceOrValues() throws Exception {
    Instant from = window();
    UUID actor = UUID.randomUUID();
    UUID wallet = UUID.randomUUID();
    long id =
        auditRow(from, "STAFF", actor, "WALLET_FREEZE", "WALLET", wallet.toString(), "DENIED");

    MockHttpServletResponse response =
        read(staffToken(AuditCategory.ADMIN), only(range(from, from.plusSeconds(1)), actor));

    List<JsonNode> found = items(okBody(response));
    assertThat(found).hasSize(1);
    JsonNode item = found.get(0);
    assertThat(item.propertyNames())
        .containsExactlyInAnyOrder(
            "id",
            "occurredAt",
            "actorType",
            "actorId",
            "action",
            "resource",
            "resourceId",
            "result",
            "correlationId");
    assertThat(item.get("id").asLong()).isEqualTo(id);
    assertThat(Instant.parse(item.get("occurredAt").asString())).isEqualTo(from);
    assertThat(item.get("actorType").asString()).isEqualTo("STAFF");
    assertThat(item.get("actorId").asString()).isEqualTo(actor.toString());
    assertThat(item.get("action").asString()).isEqualTo("WALLET_FREEZE");
    assertThat(item.get("resource").asString()).isEqualTo("WALLET");
    assertThat(item.get("resourceId").asString()).isEqualTo(wallet.toString());
    assertThat(item.get("result").asString()).isEqualTo("DENIED");
    assertThat(item.get("correlationId").asString()).isEqualTo("corr-WALLET_FREEZE");
    assertThat(response.getContentAsString())
        .doesNotContain(CLIENT_IP_MARKER, DEVICE_MARKER, VALUE_MARKER);
  }

  @Test
  void resourceIdIsShownOnlyForAUuidOrTheEmailKind() throws Exception {
    Instant from = window();
    // Every row carries the user's id as its actor: the marker that keeps other tests' rows out.
    UUID user = UUID.randomUUID();
    long uuidRow = auditRow(from, "STAFF", user, "LOGIN", "USER", user.toString(), "SUCCESS");
    long unknownLogin =
        auditRow(from.plusSeconds(1), "ANONYMOUS", user, "LOGIN", "USER", HASH, "FAILURE");
    long lockout =
        auditRow(from.plusSeconds(2), "ANONYMOUS", user, "LOGIN_LOCKOUT", "USER", HASH, "DENIED");
    long otp =
        auditRow(
            from.plusSeconds(3), "ANONYMOUS", user, "OTP_ISSUE", "OTP_CHALLENGE", HASH, "SUCCESS");
    long email =
        auditRow(
            from.plusSeconds(4),
            "SYSTEM",
            user,
            "EMAIL_SEND_FAILED",
            "EMAIL",
            "WALLET_FROZEN",
            "FAILURE");

    MockHttpServletResponse response =
        read(staffToken(AuditCategory.ADMIN), only(range(from, from.plusSeconds(10)), user));

    Map<Long, JsonNode> byId = new LinkedHashMap<>();
    items(okBody(response)).forEach(item -> byId.put(item.get("id").asLong(), item));
    assertThat(byId.keySet()).containsExactlyInAnyOrder(uuidRow, unknownLogin, lockout, otp, email);
    assertThat(byId.get(uuidRow).get("resourceId").asString()).isEqualTo(user.toString());
    assertThat(byId.get(email).get("resourceId").asString()).isEqualTo("WALLET_FROZEN");
    for (long hashed : List.of(unknownLogin, lockout, otp)) {
      assertThat(byId.get(hashed).get("resourceId").isNull()).isTrue();
    }
    assertThat(response.getContentAsString()).doesNotContain(HASH);
  }

  @Test
  void aResourceIdFilterMatchesTheStoredUuidWhateverItsCase() throws Exception {
    Instant from = window();
    UUID wallet = UUID.randomUUID();
    long row =
        auditRow(from, "STAFF", null, "WALLET_CREATE", "WALLET", wallet.toString(), "SUCCESS");

    JsonNode page =
        okBody(
            read(
                staffToken(AuditCategory.COMPLIANCE_OFFICER),
                param(
                    range(from, from.plusSeconds(1)),
                    "resourceId",
                    wallet.toString().toUpperCase())));

    assertThat(ids(page)).containsExactly(row);
  }

  // The read is audited (criterion 7) -----------------------------------------------------------

  @Test
  void aSuccessfulReadWritesExactlyOneAuditRowWithTheFiltersAndNeverSeesItself() throws Exception {
    Account staff = account(Role.ADMIN);
    Instant now = clock.instant();
    Instant from = now.minus(Duration.ofHours(1));
    Instant to = now.plus(Duration.ofHours(1));
    Map<String, String> own =
        param(param(range(from, to), "action", "AUDIT_LOG_READ"), "actorId", staff.id().toString());

    JsonNode first = okBody(read(staff.token(), own));
    assertThat(first.get("page").get("totalElements").asLong()).isZero();

    List<Map<String, Object>> rows = readAudits(staff.id());
    assertThat(rows).hasSize(1);
    Map<String, Object> row = rows.get(0);
    assertThat(row.get("actor_type")).isEqualTo("STAFF");
    assertThat(row.get("resource")).isEqualTo("AUDIT_LOG");
    assertThat(row.get("resource_id")).isNull();
    assertThat(row.get("result")).isEqualTo("SUCCESS");
    assertThat(row.get("client_ip")).isNotNull();
    assertThat(row.get("old_value")).isNull();
    JsonNode recorded = jsonMapper.readTree((String) row.get("new_value"));
    assertThat(recorded.propertyNames())
        .containsExactlyInAnyOrder(
            "from", "to", "action", "resource", "resourceId", "actorId", "result", "page", "size");
    assertThat(Instant.parse(recorded.get("from").asString())).isEqualTo(from);
    assertThat(Instant.parse(recorded.get("to").asString())).isEqualTo(to);
    assertThat(recorded.get("action").asString()).isEqualTo("AUDIT_LOG_READ");
    assertThat(recorded.get("actorId").asString()).isEqualTo(staff.id().toString());
    assertThat(recorded.get("resource").isNull()).isTrue();
    assertThat(recorded.get("resourceId").isNull()).isTrue();
    assertThat(recorded.get("result").isNull()).isTrue();
    assertThat(recorded.get("page").asInt()).isZero();
    assertThat(recorded.get("size").asInt()).isEqualTo(20);

    // The second read sees the first one's row, not its own.
    JsonNode second = okBody(read(staff.token(), own));
    assertThat(items(second)).hasSize(1);
    assertThat(items(second).get(0).get("action").asString()).isEqualTo("AUDIT_LOG_READ");
    assertThat(readAudits(staff.id())).hasSize(2);
  }

  @Test
  void theReadRowRecordsTheResolvedToWhenItWasAbsent() throws Exception {
    Account staff = account(Role.COMPLIANCE_OFFICER);
    Instant before = clock.instant();

    okBody(read(staff.token(), range(before.minus(Duration.ofDays(1)), null)));

    Instant after = clock.instant();
    JsonNode recorded =
        jsonMapper.readTree((String) readAudits(staff.id()).get(0).get("new_value"));
    assertThat(Instant.parse(recorded.get("to").asString())).isBetween(before, after);
  }

  // V14 (criterion 8) ---------------------------------------------------------------------------

  @Test
  void theV14IndexesExist() {
    assertThat(
            jdbc.queryForList(
                "SELECT indexname FROM pg_indexes WHERE schemaname = 'audit'"
                    + " AND tablename = 'audit_logs'",
                String.class))
        .contains("ix_audit_logs_occurred", "ix_audit_logs_action_occurred");
  }
}
