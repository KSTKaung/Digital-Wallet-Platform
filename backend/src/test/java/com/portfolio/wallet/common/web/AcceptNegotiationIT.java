package com.portfolio.wallet.common.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.portfolio.wallet.auth.application.AccessTokenIssuer;
import com.portfolio.wallet.auth.domain.Role;
import com.portfolio.wallet.support.PostgresTestDatabase;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * A client whose {@code Accept} rules out JSON, over real HTTP (doc 08 §4O P14-Q2, Q7). Only a
 * servlet container shows the failure this guards against: an error body that cannot be written
 * escapes to the container's error dispatch as a {@code 500}, losing the documented code.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ExtendWith(OutputCaptureExtension.class)
class AcceptNegotiationIT {

  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    PostgresTestDatabase.register(registry);
  }

  @LocalServerPort int port;
  @Autowired AccessTokenIssuer issuer;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper jsonMapper;
  @Autowired Clock clock;

  private final HttpClient client = HttpClient.newHttpClient();
  private String token;

  /** A signed-in customer without a wallet (before KYC). */
  @BeforeEach
  void customer() {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO auth.users (id, email, phone_number, status, role)"
            + " VALUES (?, ?, ?, 'ACTIVE', 'CUSTOMER')",
        id,
        "user-" + id + "@example.test",
        "+66" + ThreadLocalRandom.current().nextLong(100_000_000L, 1_000_000_000L));
    UUID session = UUID.randomUUID();
    Instant now = clock.instant();
    jdbc.update(
        "INSERT INTO auth.sessions (id, user_id, last_seen_at) VALUES (?, ?, ?)",
        session,
        id,
        now.atOffset(ZoneOffset.UTC));
    token = issuer.issue(id, Role.CUSTOMER, session, now, now.plus(Duration.ofMinutes(15)));
  }

  private HttpResponse<String> get(String path, String accept, String bearer) throws Exception {
    HttpRequest.Builder request =
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
            .GET()
            .header("Accept", accept);
    if (bearer != null) {
      request.header("Authorization", "Bearer " + bearer);
    }
    return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
  }

  private JsonNode error(HttpResponse<String> response, int status, String errorCode) {
    assertThat(response.statusCode()).isEqualTo(status);
    assertThat(response.headers().firstValue("Content-Type"))
        .hasValueSatisfying(type -> assertThat(type).startsWith("application/json"));
    JsonNode body = jsonMapper.readTree(response.body());
    assertThat(body.get("success").asBoolean()).isFalse();
    assertThat(body.get("errorCode").asString()).isEqualTo(errorCode);
    assertThat(body.get("correlationId").asString()).isNotBlank();
    return body;
  }

  @ParameterizedTest
  @ValueSource(strings = {"text/html", "application/xml"})
  void aBodyTheClientDoesNotAcceptIs406AndNoServerError(String accept, CapturedOutput output)
      throws Exception {
    JsonNode body = error(get("/api/v1/transactions", accept, token), 406, "VALIDATION_ERROR");

    assertThat(body.get("message").asString()).isEqualTo("Invalid request");
    assertThat(output).doesNotContain("Unhandled exception", "Failure in @ExceptionHandler");
  }

  /** Refused before any controller runs (P14-Q7): a read before KYC never reaches its 404. */
  @Test
  void aControllerIsNotReachedWithAnAcceptThatRulesOutJson() throws Exception {
    error(get("/api/v1/wallet", "text/html", token), 406, "VALIDATION_ERROR");
  }

  /** Errors raised before the controller keep their own status and code, as JSON. */
  @Test
  void anErrorRaisedBeforeTheControllerKeepsItsCodeAsJson(CapturedOutput output) throws Exception {
    error(get("/api/v1/nothing-here", "text/html", token), 404, "NOT_FOUND");
    error(get("/api/v1/admin/audit-logs", "text/html", token), 403, "FORBIDDEN");
    HttpResponse<String> method =
        client.send(
            HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/wallet"))
                .DELETE()
                .header("Accept", "text/html")
                .header("Authorization", "Bearer " + token)
                .build(),
            HttpResponse.BodyHandlers.ofString());
    error(method, 405, "METHOD_NOT_ALLOWED");

    assertThat(output).doesNotContain("Unhandled exception", "Failure in @ExceptionHandler");
  }

  @Test
  void theAnonymous401IsTheSameWhateverTheClientAccepts() throws Exception {
    JsonNode html = error(get("/api/v1/wallet", "text/html", null), 401, "UNAUTHORIZED");
    JsonNode json = error(get("/api/v1/wallet", "application/json", null), 401, "UNAUTHORIZED");

    assertThat(html.get("message")).isEqualTo(json.get("message"));
  }

  @Test
  void aJsonClientStillGetsItsBody() throws Exception {
    HttpResponse<String> response = get("/api/v1/transactions", "application/json", token);

    assertThat(response.statusCode()).isEqualTo(200);
    assertThat(jsonMapper.readTree(response.body()).has("items")).isTrue();
  }
}
