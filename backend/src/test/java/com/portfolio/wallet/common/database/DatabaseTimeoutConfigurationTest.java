package com.portfolio.wallet.common.database;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.boot.DefaultApplicationArguments;

/** How the connection defaults reach the pool, and the startup check (documentations/08 §4G). */
class DatabaseTimeoutConfigurationTest {

  private static final DatabaseTimeoutProperties TIMEOUTS =
      new DatabaseTimeoutProperties(Duration.ofSeconds(2), Duration.ofSeconds(10));

  private static BeanPostProcessor postProcessor() {
    StaticListableBeanFactory beans = new StaticListableBeanFactory();
    beans.addBean("timeouts", TIMEOUTS);
    return DatabaseTimeoutConfiguration.connectionTimeoutDefaults(
        beans.getBeanProvider(DatabaseTimeoutProperties.class));
  }

  /** A DataSource whose connection reports whether each setting matches. */
  private static DataSource reporting(boolean lockMatches, boolean statementMatches)
      throws Exception {
    DataSource dataSource = mock(DataSource.class);
    Connection connection = mock(Connection.class);
    Statement statement = mock(Statement.class);
    ResultSet row = mock(ResultSet.class);
    when(dataSource.getConnection()).thenReturn(connection);
    when(connection.createStatement()).thenReturn(statement);
    when(statement.executeQuery(anyString())).thenReturn(row);
    when(row.next()).thenReturn(true);
    when(row.getBoolean(1)).thenReturn(lockMatches);
    when(row.getBoolean(2)).thenReturn(statementMatches);
    return dataSource;
  }

  @Test
  void theApplicationPoolGetsBothTimeoutsAsStartupOptions() {
    try (HikariDataSource pool = new HikariDataSource()) {
      postProcessor().postProcessAfterInitialization(pool, "dataSource");

      assertThat(pool.getDataSourceProperties().getProperty("options"))
          .isEqualTo("-c lock_timeout=2000ms -c statement_timeout=10000ms");
    }
  }

  @Test
  void optionsFromConfigurationAreKeptAndComeFirst() {
    try (HikariDataSource pool = new HikariDataSource()) {
      pool.addDataSourceProperty("options", "-c search_path=wallet");

      postProcessor().postProcessAfterInitialization(pool, "dataSource");

      assertThat(pool.getDataSourceProperties().getProperty("options"))
          .isEqualTo("-c search_path=wallet -c lock_timeout=2000ms -c statement_timeout=10000ms");
    }
  }

  @Test
  void otherBeansAreLeftAlone() {
    Object other = new Object();

    assertThat(postProcessor().postProcessAfterInitialization(other, "other")).isSameAs(other);
  }

  @Test
  void theStartupCheckPassesWhenBothSettingsMatch() throws Exception {
    DataSource matching = reporting(true, true);

    assertThatCode(() -> DatabaseTimeoutConfiguration.requireDefaults(matching, TIMEOUTS))
        .doesNotThrowAnyException();
  }

  @Test
  void theStartupCheckFailsWhenEitherSettingIsMissing() throws Exception {
    DataSource noLock = reporting(false, true);
    DataSource noStatement = reporting(true, false);

    assertThatThrownBy(() -> DatabaseTimeoutConfiguration.requireDefaults(noLock, TIMEOUTS))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("app.database.lock-timeout");
    assertThatThrownBy(() -> DatabaseTimeoutConfiguration.requireDefaults(noStatement, TIMEOUTS))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void theStartupRunnerChecksTheApplicationDataSourceAndSkipsAContextWithout() throws Exception {
    StaticListableBeanFactory none = new StaticListableBeanFactory();
    StaticListableBeanFactory broken = new StaticListableBeanFactory();
    broken.addBean("dataSource", reporting(false, false));
    DatabaseTimeoutConfiguration configuration = new DatabaseTimeoutConfiguration();

    assertThatCode(
            () ->
                configuration
                    .connectionTimeoutCheck(none.getBeanProvider(DataSource.class), TIMEOUTS)
                    .run(new DefaultApplicationArguments()))
        .doesNotThrowAnyException();
    assertThatThrownBy(
            () ->
                configuration
                    .connectionTimeoutCheck(broken.getBeanProvider(DataSource.class), TIMEOUTS)
                    .run(new DefaultApplicationArguments()))
        .isInstanceOf(IllegalStateException.class);
  }
}
