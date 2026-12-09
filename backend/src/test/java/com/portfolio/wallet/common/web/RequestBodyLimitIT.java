package com.portfolio.wallet.common.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.portfolio.wallet.common.correlation.CorrelationId;
import com.portfolio.wallet.support.PostgresTestDatabase;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The 1 MiB request body limit over real HTTP (documentations/08 §4F F1, §4G criterion 1): a
 * declared or chunked body over the limit is {@code 413 PAYLOAD_TOO_LARGE} with the documented
 * body, before authentication; a body of exactly 1 MiB is not refused for its size.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RequestBodyLimitIT {

  private static final int ONE_MIB = 1024 * 1024;
  private static final Set<String> DOCUMENTED_FIELDS =
      Set.of("success", "errorCode", "message", "correlationId", "timestamp");

  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    // The real auth limit (10 per minute per IP), so refusals that counted against it would show.
    PostgresTestDatabase.registerWithRealLimits(registry);
  }

  @LocalServerPort int port;
  @Autowired JsonMapper jsonMapper;

  private final HttpClient client = HttpClient.newHttpClient();

  /** A JSON body of exactly {@code size} bytes that fails ordinary validation (no valid email). */
  private static byte[] jsonOfSize(int size) {
    byte[] prefix = "{\"email\":\"".getBytes(StandardCharsets.US_ASCII);
    byte[] suffix = "\"}".getBytes(StandardCharsets.US_ASCII);
    byte[] body = new byte[size];
    Arrays.fill(body, (byte) 'a');
    System.arraycopy(prefix, 0, body, 0, prefix.length);
    System.arraycopy(suffix, 0, body, size - suffix.length, suffix.length);
    return body;
  }

  private HttpResponse<String> post(String path, HttpRequest.BodyPublisher body)
      throws IOException, InterruptedException {
    return client.send(
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
            .header("Content-Type", "application/json")
            .header(CorrelationId.HEADER, "3f2c9a4e-0000-4000-8000-000000000413")
            .POST(body)
            .build(),
        HttpResponse.BodyHandlers.ofString());
  }

  private void assertPayloadTooLarge(HttpResponse<String> response) {
    assertThat(response.statusCode()).isEqualTo(413);
    assertThat(response.headers().firstValue("Content-Type"))
        .hasValueSatisfying(type -> assertThat(type).startsWith("application/json"));
    JsonNode body = jsonMapper.readTree(response.body());
    assertThat(body.propertyNames()).containsExactlyInAnyOrderElementsOf(DOCUMENTED_FIELDS);
    assertThat(body.get("errorCode").asString()).isEqualTo("PAYLOAD_TOO_LARGE");
    assertThat(body.get("correlationId").asString())
        .isEqualTo("3f2c9a4e-0000-4000-8000-000000000413");
  }

  @Test
  void aDeclaredBodyOverOneMebibyteIsRefusedOnAPublicPath() throws Exception {
    assertPayloadTooLarge(
        post(
            "/api/v1/auth/login", HttpRequest.BodyPublishers.ofByteArray(jsonOfSize(ONE_MIB + 1))));
  }

  @Test
  void anUnauthenticatedOversizedBodyGets413Not401() throws Exception {
    assertPayloadTooLarge(
        post(
            "/api/v1/wallet/deposits",
            HttpRequest.BodyPublishers.ofByteArray(jsonOfSize(ONE_MIB + 1))));
  }

  @Test
  void aChunkedBodyOverOneMebibyteIsRefused() throws Exception {
    byte[] body = jsonOfSize(ONE_MIB + 1);

    // ofInputStream has no known length, so the client sends the body chunked.
    assertPayloadTooLarge(
        post(
            "/api/v1/auth/login",
            HttpRequest.BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(body))));
  }

  @Test
  void aBodyOfExactlyOneMebibyteIsNotRefusedForItsSize() throws Exception {
    HttpResponse<String> response =
        post("/api/v1/auth/login", HttpRequest.BodyPublishers.ofByteArray(jsonOfSize(ONE_MIB)));

    assertThat(response.statusCode()).isEqualTo(400);
    assertThat(jsonMapper.readTree(response.body()).get("errorCode").asString())
        .isEqualTo("VALIDATION_ERROR");
  }

  /** The buffered body reaches MVC and Jackson unchanged: the ordinary validation answers. */
  @Test
  void aChunkedBodyWithinTheLimitReachesTheController() throws Exception {
    byte[] body = jsonOfSize(4096);

    HttpResponse<String> response =
        post(
            "/api/v1/auth/login",
            HttpRequest.BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(body)));

    assertThat(response.statusCode()).isEqualTo(400);
    assertThat(jsonMapper.readTree(response.body()).get("errorCode").asString())
        .isEqualTo("VALIDATION_ERROR");
  }

  /** G2: refused before the per-IP auth limit (10 per minute), so refusals never use it up. */
  @Test
  void refusalsComeBeforeRateLimiting() throws Exception {
    for (int i = 0; i < 12; i++) {
      assertPayloadTooLarge(
          post(
              "/api/v1/auth/register",
              HttpRequest.BodyPublishers.ofByteArray(jsonOfSize(ONE_MIB + 1))));
    }
    // The window is untouched: an ordinary request is still answered, not 429.
    assertThat(
            post("/api/v1/auth/login", HttpRequest.BodyPublishers.ofByteArray(jsonOfSize(64)))
                .statusCode())
        .isEqualTo(400);
  }

  /** G4: every path, actuator included. */
  @Test
  void theActuatorIsCoveredToo() throws Exception {
    assertPayloadTooLarge(
        post("/actuator/health", HttpRequest.BodyPublishers.ofByteArray(jsonOfSize(ONE_MIB + 1))));
  }
}
