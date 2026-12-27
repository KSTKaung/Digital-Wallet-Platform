package com.portfolio.wallet.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.mock.env.MockEnvironment;

/**
 * The opt-in in {@code .env.example} and the README sets {@code APP_CORS_ALLOWED_ORIGINS} to a
 * comma-separated list, which {@code application.yaml} passes to {@code app.cors.allowed-origins}
 * as one string (documentations/08 §4Q).
 */
class CorsPropertiesBindingTest {

  private static CorsProperties bind(String value) {
    MockEnvironment environment = new MockEnvironment();
    environment.setProperty("app.cors.allowed-origins", value);
    return Binder.get(environment).bindOrCreate("app.cors", CorsProperties.class);
  }

  @Test
  void commaSeparatedValueBindsAsSeparateExactOrigins() {
    assertThat(bind("http://localhost:5173,http://127.0.0.1:5173").allowedOrigins())
        .containsExactly("http://localhost:5173", "http://127.0.0.1:5173");
  }

  @Test
  void singleValueBindsAsOneOrigin() {
    assertThat(bind("http://localhost:5173").allowedOrigins())
        .containsExactly("http://localhost:5173");
  }
}
