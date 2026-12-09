package com.portfolio.wallet.common.database;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.portfolio.wallet.support.DatabaseIntegrationTest;
import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;

/**
 * The connection defaults of documentations/08 §4F F4 (§4G criteria 3 and 4): every connection of
 * the application pool starts with {@code lock_timeout} 2 s and {@code statement_timeout} 10 s,
 * both take effect outside any D14 transaction, and Flyway's own connection keeps the server
 * defaults.
 */
class ConnectionTimeoutDefaultsIT extends DatabaseIntegrationTest {

  private static final String LOCK_TIMEOUT = "55P03";
  private static final String QUERY_CANCELED = "57014";

  @Autowired DatabaseTimeoutProperties timeouts;

  @Test
  void aPooledConnectionStartsWithTheDefaults() throws SQLException {
    try (Connection connection = dataSource.getConnection()) {
      assertThat(show(connection, "lock_timeout")).isEqualTo("2s");
      assertThat(show(connection, "statement_timeout")).isEqualTo("10s");
    }
  }

  @Test
  void aLockWaitOutsideAnyTransactionTimeoutEndsAfterTwoSeconds() throws SQLException {
    long key = ThreadLocalRandom.current().nextLong();
    try (Connection holder = dataSource.getConnection()) {
      holder.setAutoCommit(false);
      try (Statement statement = holder.createStatement()) {
        statement.execute("SELECT pg_advisory_xact_lock(" + key + ")");
      }
      long start = System.nanoTime();

      // A plain call, with no TransactionTimeouts: only the connection default bounds the wait.
      assertThatThrownBy(() -> jdbc.execute("SELECT pg_advisory_lock(" + key + ")"))
          .isInstanceOf(DataAccessException.class)
          .satisfies(e -> assertThat(sqlState(e)).isEqualTo(LOCK_TIMEOUT));

      assertThat(Duration.ofNanos(System.nanoTime() - start))
          .isBetween(Duration.ofMillis(1500), Duration.ofSeconds(5));
      holder.rollback();
    }
  }

  @Test
  void aStatementOverTenSecondsIsCancelled() {
    long start = System.nanoTime();

    assertThatThrownBy(() -> jdbc.execute("SELECT pg_sleep(11)"))
        .isInstanceOf(DataAccessException.class)
        .satisfies(e -> assertThat(sqlState(e)).isEqualTo(QUERY_CANCELED));

    assertThat(Duration.ofNanos(System.nanoTime() - start))
        .isBetween(Duration.ofMillis(9500), Duration.ofSeconds(11));
  }

  @Test
  void flywaysOwnConnectionKeepsTheServerDefaults() throws SQLException {
    try (Connection connection = flyway.getConfiguration().getDataSource().getConnection()) {
      assertThat(show(connection, "lock_timeout")).isEqualTo("0");
      assertThat(show(connection, "statement_timeout")).isEqualTo("0");
    }
  }

  @Test
  void theStartupCheckAcceptsTheApplicationPool() {
    assertThatCode(() -> DatabaseTimeoutConfiguration.requireDefaults(dataSource, timeouts))
        .doesNotThrowAnyException();
  }

  @Test
  void theStartupCheckRefusesAConnectionWithoutTheDefaults() {
    // Flyway's DataSource is not the pool: it stands for a DataSource the post-processor missed.
    assertThatThrownBy(
            () ->
                DatabaseTimeoutConfiguration.requireDefaults(
                    flyway.getConfiguration().getDataSource(), timeouts))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("app.database.lock-timeout");
  }

  /** An {@code options} parameter in the JDBC URL replaces the pool's: the check catches it. */
  @Test
  void aUrlOptionsParameterDropsTheDefaultsAndTheStartupCheckRefusesIt() throws SQLException {
    HikariDataSource app = dataSource.unwrap(HikariDataSource.class);
    String url = app.getJdbcUrl();
    try (HikariDataSource probe = new HikariDataSource()) {
      probe.setJdbcUrl(
          url + (url.contains("?") ? "&" : "?") + "options=-c%20application_name%3Dprobe");
      probe.setUsername(app.getUsername());
      probe.setPassword(app.getPassword());
      probe.setMaximumPoolSize(1);
      DatabaseTimeoutConfiguration.applyTo(probe, timeouts);

      try (Connection connection = probe.getConnection()) {
        assertThat(show(connection, "lock_timeout")).isEqualTo("0");
      }
      assertThatThrownBy(() -> DatabaseTimeoutConfiguration.requireDefaults(probe, timeouts))
          .isInstanceOf(IllegalStateException.class);
    }
  }

  private static String show(Connection connection, String setting) throws SQLException {
    try (Statement statement = connection.createStatement();
        ResultSet row = statement.executeQuery("SHOW " + setting)) {
      row.next();
      return row.getString(1);
    }
  }

  private static String sqlState(Throwable failure) {
    for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
      if (cause instanceof SQLException sql && sql.getSQLState() != null) {
        return sql.getSQLState();
      }
    }
    return null;
  }
}
