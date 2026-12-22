package com.portfolio.wallet.database;

import static com.portfolio.wallet.support.SqlAssertions.NOT_NULL_VIOLATION;
import static com.portfolio.wallet.support.SqlAssertions.assertPermissionDenied;
import static com.portfolio.wallet.support.SqlAssertions.assertSqlState;
import static org.assertj.core.api.Assertions.assertThat;

import com.portfolio.wallet.support.DatabaseIntegrationTest;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * V15 (documentations/06 MVP-ADR-29 F9; doc 08 §4L): {@code admin.customer_search_attempts} is
 * stamped by the database with the time of the INSERT statement (MVP-ADR-20 Y1, as the lookup's
 * since V10), and the runtime role may record and purge attempts but never change them.
 */
class AdminConstraintsIT extends DatabaseIntegrationTest {

  private static final String TABLE = "admin.customer_search_attempts";

  private OffsetDateTime stampOf(UUID admin) {
    return jdbc.queryForObject(
        "SELECT attempted_at FROM " + TABLE + " WHERE admin_id = ?", OffsetDateTime.class, admin);
  }

  @Test
  void clientSuppliedAttemptedAtIsOverwritten() throws SQLException {
    UUID admin = UUID.randomUUID();
    OffsetDateTime[] now = new OffsetDateTime[1];

    inTransaction(
        c -> {
          now[0] = transactionNow(c);
          try (PreparedStatement statement =
              c.prepareStatement(
                  "INSERT INTO " + TABLE + " (admin_id, attempted_at) VALUES (?, ?)")) {
            statement.setObject(1, admin);
            statement.setObject(2, BACKDATED);
            statement.executeUpdate();
          }
        });

    assertThat(stampOf(admin)).isAfterOrEqualTo(now[0]).isNotEqualTo(BACKDATED);
  }

  @Test
  void attemptsAreStampedWithTheirStatementNotTheirTransaction() throws SQLException {
    UUID admin = UUID.randomUUID();
    OffsetDateTime[] start = new OffsetDateTime[1];

    inTransaction(
        c -> {
          start[0] = transactionNow(c);
          queryOne(c, "SELECT pg_sleep(0.2)::text", String.class);
          update(c, "INSERT INTO " + TABLE + " (admin_id) VALUES (?)", admin);
        });

    assertThat(stampOf(admin)).isAfter(start[0].plusNanos(150_000_000));
  }

  @Test
  void anAttemptNeedsItsAdmin() {
    assertSqlState(
        NOT_NULL_VIOLATION,
        () -> jdbc.update("INSERT INTO " + TABLE + " (admin_id) VALUES (NULL)"));
  }

  @Test
  void runtimeRoleCannotUpdateOrTruncateAttemptsButCanPurgeThem() {
    UUID admin = UUID.randomUUID();
    jdbc.update("INSERT INTO " + TABLE + " (admin_id) VALUES (?)", admin);

    assertPermissionDenied(
        () ->
            jdbc.update(
                "UPDATE " + TABLE + " SET attempted_at = attempted_at WHERE admin_id = ?", admin));
    assertPermissionDenied(() -> jdbc.execute("TRUNCATE " + TABLE));
    assertThat(jdbc.update("DELETE FROM " + TABLE + " WHERE admin_id = ?", admin)).isEqualTo(1);
  }
}
