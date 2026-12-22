package com.portfolio.wallet.database;

import static org.assertj.core.api.Assertions.assertThat;

import com.portfolio.wallet.support.DatabaseIntegrationTest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Catalogue checks on the functions and indexes the migrations create (documentations/06
 * MVP-ADR-02; doc 01 §7.7 access paths).
 */
class SchemaObjectsIT extends DatabaseIntegrationTest {

  private static final String[] MODULE_SCHEMAS = {
    "auth", "usr", "wallet", "transfer", "ledger", "risk", "audit", "notification", "admin"
  };

  /**
   * V10 (Y4, AA2) for the wallet table and V11 (PR 5 plan Q2) for the transfer table: the four
   * idempotency checks exist on each module's own table and are validated against existing rows.
   */
  @ParameterizedTest(name = "{0}")
  @CsvSource({"wallet", "transfer"})
  void theIdempotencyRecordChecksExistAndAreValidated(String module) {
    String prefix = "ck_" + module + "_idempotency_records_";
    List<Map<String, Object>> checks =
        jdbc.queryForList(
            """
            SELECT conname, convalidated FROM pg_constraint
            WHERE conrelid = (? || '.idempotency_records')::regclass AND contype = 'c'
              AND conname = ANY (?::text[])
            """,
            module,
            (Object)
                new String[] {
                  prefix + "outcome", prefix + "status", prefix + "request_hash", prefix + "expiry"
                });

    assertThat(checks)
        .extracting(row -> row.get("conname"))
        .containsExactlyInAnyOrder(
            prefix + "outcome", prefix + "status", prefix + "request_hash", prefix + "expiry");
    assertThat(checks).allSatisfy(row -> assertThat(row.get("convalidated")).isEqualTo(true));
  }

  /** V11 (D1): the transfer category check and the one-assessment-per-transfer rule, validated. */
  @Test
  void theTransferIntegrityConstraintsExistAndAreValidated() {
    List<Map<String, Object>> constraints =
        jdbc.queryForList(
            """
            SELECT conname, contype::text AS type, convalidated FROM pg_constraint
            WHERE conrelid = 'transfer.transfers'::regclass
              AND conname IN ('ck_transfers_rejection_reason_category',
                              'uq_transfers_risk_assessment')
            """);

    assertThat(constraints)
        .extracting(row -> row.get("conname") + ":" + row.get("type"))
        .containsExactlyInAnyOrder(
            "ck_transfers_rejection_reason_category:c", "uq_transfers_risk_assessment:u");
    assertThat(constraints).allSatisfy(row -> assertThat(row.get("convalidated")).isEqualTo(true));
  }

  /** V12: the rule-code check exists on the rule hits and is validated against existing rows. */
  @Test
  void theRuleCodeCheckExistsAndIsValidated() {
    List<Map<String, Object>> checks =
        jdbc.queryForList(
            """
            SELECT conname, convalidated FROM pg_constraint
            WHERE conrelid = 'risk.risk_rule_hits'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%rule_code%'
            """);

    assertThat(checks)
        .extracting(row -> row.get("conname"))
        .containsExactly("ck_risk_rule_hits_rule_code");
    assertThat(checks).allSatisfy(row -> assertThat(row.get("convalidated")).isEqualTo(true));
  }

  /** V11 replaced the outbox kind check in place: one check on the column, validated. */
  @Test
  void theOutboxHasExactlyOneValidatedKindCheck() {
    List<Map<String, Object>> checks =
        jdbc.queryForList(
            """
            SELECT conname, convalidated FROM pg_constraint
            WHERE conrelid = 'notification.notifications'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%kind%'
            """);

    assertThat(checks)
        .extracting(row -> row.get("conname"))
        .containsExactly("ck_notifications_kind");
    assertThat(checks).allSatisfy(row -> assertThat(row.get("convalidated")).isEqualTo(true));
  }

  /** Pinning search_path stops a caller from shadowing pg_catalog objects in a trigger. */
  @Test
  void everyFunctionInTheModuleSchemasPinsItsSearchPath() {
    List<Map<String, Object>> functions =
        jdbc.queryForList(
            "SELECT n.nspname || '.' || p.proname AS name,"
                + " coalesce(array_to_string(p.proconfig, ';'), '') AS config"
                + " FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace"
                + " WHERE n.nspname = ANY (?::text[])",
            (Object) MODULE_SCHEMAS);

    assertThat(functions).isNotEmpty();
    assertThat(functions)
        .allSatisfy(
            f ->
                assertThat((String) f.get("config"))
                    .as("proconfig of %s", f.get("name"))
                    .contains("search_path=pg_catalog, pg_temp"));
  }

  /** A SECURITY DEFINER function would run a {@code wallet_app} call with the owner's rights. */
  @Test
  void noFunctionInTheModuleSchemasIsSecurityDefiner() {
    assertThat(
            jdbc.queryForList(
                "SELECT n.nspname || '.' || p.proname"
                    + " FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace"
                    + " WHERE n.nspname = ANY (?::text[]) AND p.prosecdef",
                String.class,
                (Object) MODULE_SCHEMAS))
        .isEmpty();
  }

  @ParameterizedTest(name = "{0}")
  @CsvSource(
      delimiter = '|',
      // The predicate contains single quotes, CsvSource's default quote character.
      quoteCharacter = '"',
      value = {
        "ledger.ix_ledger_entries_account_created | (account_id, created_at, id) | ",
        "transfer.ix_transfers_completed_sender_receiver"
            + " | (sender_customer_id, receiver_customer_id)"
            + " | WHERE ((status)::text = 'COMPLETED'::text)",
        "wallet.ix_lookup_attempts_attempted | (attempted_at) | ",
        "auth.ix_users_pending_created | (created_at)"
            + " | WHERE ((status)::text = 'PENDING_VERIFICATION'::text)",
        "auth.ix_password_history_user_created | (user_id, created_at) | ",
        "auth.ix_login_failure_counters_updated | (updated_at) | ",
        "auth.ix_sessions_user | (user_id) | ",
        "auth.ix_refresh_tokens_session | (session_id) | ",
        "auth.ix_refresh_tokens_expires | (expires_at) | ",
        "auth.uq_otp_challenges_live | (identifier_hash, purpose)"
            + " | WHERE ((consumed_at IS NULL) AND (cancelled_at IS NULL) AND (used_up_at IS NULL))",
        "auth.ix_otp_challenges_identifier_sent | (identifier_hash, purpose, sent_at) | ",
        "auth.ix_otp_challenges_identifier_used_up | (identifier_hash, used_up_at)"
            + " | WHERE (used_up_at IS NOT NULL)",
        "auth.ix_otp_challenges_sent | (sent_at) | ",
        "auth.ix_password_reset_tokens_user | (user_id) | ",
        "auth.ix_password_reset_tokens_expires | (expires_at) | ",
        // The predicate is checked in UserConstraintsIT, by behaviour: its rendering is verbose.
        "usr.uq_kyc_applications_active | UNIQUE INDEX uq_kyc_applications_active"
            + " | 'PENDING_REVIEW'",
        // K3, P2, N5: the review queue filter and oldest-first sort, drafts left out.
        "usr.ix_kyc_applications_status_submitted | (status, submitted_at, id)"
            + " | WHERE ((status)::text <> 'DRAFT'::text)",
        "usr.ix_kyc_applications_customer_created | (customer_id, created_at) | ",
        // MVP-ADR-25: the dispatcher claims due PENDING rows.
        "notification.ix_notifications_pending_due | (next_attempt_at, event_id)"
            + " | WHERE ((status)::text = 'PENDING'::text)",
        // MVP-ADR-27: the retention purge deletes final rows, oldest first.
        "notification.ix_notifications_final_updated | (updated_at, event_id)"
            + " | WHERE ((status)::text = ANY ((ARRAY['SENT'::character varying, 'FAILED'::character varying])::text[]))",
        // MVP-ADR-28 (A-Q6): the staff audit-log read, a time range newest first, by category.
        "audit.ix_audit_logs_occurred | (occurred_at, id) | ",
        "audit.ix_audit_logs_action_occurred | (action, occurred_at) | ",
        // MVP-ADR-29 (F9): the per-admin search window, and its purge by time.
        "admin.ix_customer_search_attempts_admin_attempted | (admin_id, attempted_at) | ",
        "admin.ix_customer_search_attempts_attempted | (attempted_at) | "
      })
  void accessPathIndexExists(String index, String columns, String predicate) {
    String definition =
        jdbc.queryForObject("SELECT pg_get_indexdef(?::regclass)", String.class, index);

    assertThat(definition).contains(columns);
    if (predicate != null) {
      assertThat(definition).contains(predicate);
    }
  }
}
