package com.portfolio.wallet.common.database;

import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import javax.sql.DataSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Binds {@link DatabaseTimeoutProperties} and makes them the defaults of every application
 * connection (documentations/08 §4F F4, §4G).
 *
 * <p>The application's Hikari pool gets PostgreSQL's {@code options} startup parameter, so every
 * connection it opens starts with {@code lock_timeout} and {@code statement_timeout} set, whatever
 * module uses it: money, KYC, authentication, the email outbox and the scheduled jobs. A startup
 * parameter is the session default, so {@code RESET} and the end of a {@code SET LOCAL} return to
 * it. A role-level {@code ALTER ROLE} is not used: the migration owner may not alter the runtime
 * role.
 *
 * <p>Flyway is not affected: it connects as the migration owner through its own DataSource, which
 * is not a bean and never passes through this post-processor.
 *
 * <p>The application does not start unless a pooled connection really carries both values: a
 * DataSource that is not a plain Hikari pool, or an {@code options} parameter in the JDBC URL
 * (which pgjdbc applies after, and instead of, the pool's), would otherwise drop them without a
 * word.
 *
 * <p>A transaction with a justified need for other values overrides them for itself only with
 * {@link TransactionTimeouts} ({@code SET LOCAL}, doc 07 D14).
 */
@Configuration
@EnableConfigurationProperties(DatabaseTimeoutProperties.class)
class DatabaseTimeoutConfiguration {

  /** pgjdbc's connection property that passes {@code -c name=value} startup parameters. */
  static final String OPTIONS = "options";

  @Bean
  static BeanPostProcessor connectionTimeoutDefaults(
      ObjectProvider<DatabaseTimeoutProperties> properties) {
    return new BeanPostProcessor() {
      @Override
      public Object postProcessAfterInitialization(Object bean, String beanName) {
        // After binding (the spring.datasource.hikari.* properties are already set) and before
        // the pool starts: Hikari seals its configuration at the first connection.
        if (bean instanceof HikariDataSource pool) {
          applyTo(pool, properties.getObject());
        }
        return bean;
      }
    };
  }

  @Bean
  ApplicationRunner connectionTimeoutCheck(
      ObjectProvider<DataSource> dataSource, DatabaseTimeoutProperties timeouts) {
    return arguments -> {
      DataSource pool = dataSource.getIfAvailable();
      if (pool != null) {
        requireDefaults(pool, timeouts);
      }
    };
  }

  /**
   * Fails unless a new connection of {@code dataSource} starts with the configured values. Messages
   * name the setting, never a value.
   */
  static void requireDefaults(DataSource dataSource, DatabaseTimeoutProperties timeouts)
      throws SQLException {
    try (Connection connection = dataSource.getConnection();
        Statement statement = connection.createStatement();
        ResultSet row =
            statement.executeQuery(
                "SELECT current_setting('lock_timeout')::interval = make_interval(secs => "
                    + timeouts.lockTimeout().toMillis() / 1000.0
                    + "), current_setting('statement_timeout')::interval = make_interval(secs => "
                    + timeouts.statementTimeout().toMillis() / 1000.0
                    + ")")) {
      row.next();
      if (!row.getBoolean(1) || !row.getBoolean(2)) {
        throw new IllegalStateException(
            "Application database connections do not start with app.database.lock-timeout and"
                + " app.database.statement-timeout (check the DataSource type and the JDBC URL"
                + " options)");
      }
    }
  }

  /** Adds the timeouts to the pool's {@code options}, after any options set in configuration. */
  static void applyTo(HikariDataSource pool, DatabaseTimeoutProperties timeouts) {
    String defaults =
        "-c lock_timeout="
            + timeouts.lockTimeout().toMillis()
            + "ms -c statement_timeout="
            + timeouts.statementTimeout().toMillis()
            + "ms";
    String existing = pool.getDataSourceProperties().getProperty(OPTIONS);
    pool.addDataSourceProperty(
        OPTIONS, existing == null || existing.isBlank() ? defaults : existing + " " + defaults);
  }
}
