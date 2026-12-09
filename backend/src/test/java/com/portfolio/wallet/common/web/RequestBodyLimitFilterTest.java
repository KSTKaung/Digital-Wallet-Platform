package com.portfolio.wallet.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import jakarta.servlet.ServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.util.StreamUtils;
import org.springframework.util.unit.DataSize;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** {@link RequestBodyLimitFilter} (documentations/08 §4G criterion 1). */
@ExtendWith(OutputCaptureExtension.class)
class RequestBodyLimitFilterTest {

  private static final int LIMIT = 1024;

  private final JsonMapper jsonMapper = JsonMapper.builder().build();
  private final RequestBodyLimitFilter filter =
      new RequestBodyLimitFilter(jsonMapper, DataSize.ofBytes(LIMIT));

  /** A chain that records the request it was called with and reads its body. */
  private static final class RecordingChain extends MockFilterChain {
    final AtomicReference<ServletRequest> seen = new AtomicReference<>();
    final AtomicReference<byte[]> body = new AtomicReference<>();

    @Override
    public void doFilter(jakarta.servlet.ServletRequest request, jakarta.servlet.ServletResponse r)
        throws java.io.IOException {
      seen.set(request);
      body.set(StreamUtils.copyToByteArray(request.getInputStream()));
    }
  }

  private static MockHttpServletRequest post(byte[] body, boolean declareLength) {
    MockHttpServletRequest request =
        new MockHttpServletRequest("POST", "/api/v1/auth/login") {
          @Override
          public long getContentLengthLong() {
            return declareLength ? super.getContentLengthLong() : -1;
          }

          @Override
          public int getContentLength() {
            return declareLength ? super.getContentLength() : -1;
          }
        };
    request.setContent(body);
    request.setContentType("application/json");
    return request;
  }

  private void assertRefused(MockHttpServletResponse response, RecordingChain chain) {
    assertThat(chain.seen.get()).isNull();
    assertThat(response.getStatus()).isEqualTo(413);
    assertThat(response.getContentType()).startsWith("application/json");
    JsonNode body = jsonMapper.readTree(response.getContentAsByteArray());
    assertThat(body.get("success").asBoolean()).isFalse();
    assertThat(body.get("errorCode").asString()).isEqualTo("PAYLOAD_TOO_LARGE");
    assertThat(body.get("message").asString()).isEqualTo("Request body too large");
  }

  @Test
  void aDeclaredLengthOverTheLimitIsRefusedWithoutReadingTheBody() throws Exception {
    MockHttpServletRequest request = post(new byte[LIMIT + 1], true);
    MockHttpServletResponse response = new MockHttpServletResponse();
    RecordingChain chain = new RecordingChain();

    filter.doFilter(request, response, chain);

    assertRefused(response, chain);
    assertThat(request.getInputStream().available()).isEqualTo(LIMIT + 1); // nothing consumed
  }

  @Test
  void aDeclaredLengthAtTheLimitPasses() throws Exception {
    RecordingChain chain = new RecordingChain();

    filter.doFilter(post(new byte[LIMIT], true), new MockHttpServletResponse(), chain);

    assertThat(chain.body.get()).hasSize(LIMIT);
  }

  @Test
  void aBodyOfUnknownLengthOverTheLimitIsRefused() throws Exception {
    MockHttpServletResponse response = new MockHttpServletResponse();
    RecordingChain chain = new RecordingChain();

    filter.doFilter(post(new byte[LIMIT + 1], false), response, chain);

    assertRefused(response, chain);
  }

  @Test
  void aBodyOfUnknownLengthWithinTheLimitReachesTheChainUnchanged() throws Exception {
    byte[] json = "{\"email\":\"customer@example.test\"}".getBytes(StandardCharsets.UTF_8);
    RecordingChain chain = new RecordingChain();

    filter.doFilter(post(json, false), new MockHttpServletResponse(), chain);

    assertThat(chain.body.get()).isEqualTo(json);
    assertThat(chain.seen.get().getContentLengthLong()).isEqualTo(json.length);
    assertThat(chain.seen.get().getReader().readLine())
        .isEqualTo("{\"email\":\"customer@example.test\"}");
  }

  @Test
  void anUnknownLengthBodyAtExactlyTheLimitPasses() throws Exception {
    RecordingChain chain = new RecordingChain();

    filter.doFilter(post(new byte[LIMIT], false), new MockHttpServletResponse(), chain);

    assertThat(chain.body.get()).hasSize(LIMIT);
  }

  @Test
  void aRequestWithoutABodyPasses() throws Exception {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/wallet");
    RecordingChain chain = new RecordingChain();

    filter.doFilter(request, new MockHttpServletResponse(), chain);

    assertThat(chain.body.get()).isEmpty();
  }

  @Test
  void anUnsupportedCharacterEncodingIsAnIoFailureNotACrash() throws Exception {
    MockHttpServletRequest request = post("{}".getBytes(StandardCharsets.UTF_8), false);
    request.setCharacterEncoding("x-no-such-charset");
    RecordingChain chain = new RecordingChain();

    filter.doFilter(request, new MockHttpServletResponse(), chain);

    assertThatThrownBy(() -> chain.seen.get().getReader())
        .isInstanceOf(java.io.UnsupportedEncodingException.class);
  }

  /** G3: one WARN line with the declared size; the body never reaches the log. */
  @Test
  void aRefusalLogsTheDeclaredSizeButNeverTheBody(CapturedOutput output) throws Exception {
    byte[] body = "SECRET-BODY-CONTENT".repeat(60).getBytes(StandardCharsets.UTF_8);

    filter.doFilter(post(body, true), new MockHttpServletResponse(), new RecordingChain());
    filter.doFilter(post(body, false), new MockHttpServletResponse(), new RecordingChain());

    assertThat(output)
        .contains("REQUEST_BODY_TOO_LARGE: request refused, declaredLength=" + body.length)
        .contains("REQUEST_BODY_TOO_LARGE: request refused, declaredLength=unknown")
        .doesNotContain("SECRET-BODY-CONTENT");
  }

  @Test
  void aLimitThatIsNotPositiveStopsTheStart() {
    assertThatThrownBy(() -> new RequestBodyLimitFilter(jsonMapper, DataSize.ofBytes(0)))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("app.http.max-request-body");
  }
}
