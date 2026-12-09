package com.portfolio.wallet.common.web;

import com.portfolio.wallet.common.correlation.CorrelationId;
import com.portfolio.wallet.common.error.ErrorCode;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UnsupportedEncodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.unit.DataSize;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.json.JsonMapper;

/**
 * Refuses a request body larger than {@code app.http.max-request-body} with {@code 413
 * PAYLOAD_TOO_LARGE} (owner, 2026-11-28 and 2026-12-09; documentations/08 §4F F1, §4G G2–G4).
 *
 * <p>It runs on every path, after the correlation id is set and before security, rate limiting and
 * MVC, so an oversized body is refused before anything parses it, whatever its path or credentials
 * (G2). The refusal depends only on the size, so it reveals nothing about the path.
 *
 * <ul>
 *   <li>A declared {@code Content-Length} over the limit is refused without reading the body.
 *   <li>A body of unknown length (chunked, or no length declared) is read here up to one byte past
 *       the limit: over it, it is refused; within it, the request goes on with the buffered body.
 *       The buffer grows by doubling but never past the limit plus one byte, and the body is passed
 *       on without a copy, so one request keeps at most the limit in memory (and briefly about one
 *       and a half times it while the last growth copies).
 * </ul>
 *
 * A refusal is logged at WARN with the declared size only (the correlation id is in the log
 * context); the body is never logged and no audit row is written (G3).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 2)
public class RequestBodyLimitFilter extends OncePerRequestFilter {

  static final String MESSAGE = "Request body too large";

  private static final Logger log = LoggerFactory.getLogger(RequestBodyLimitFilter.class);

  private final JsonMapper jsonMapper;
  private final long maxBytes;

  public RequestBodyLimitFilter(
      JsonMapper jsonMapper, @Value("${app.http.max-request-body}") DataSize maxRequestBody) {
    if (maxRequestBody == null
        || maxRequestBody.toBytes() <= 0
        || maxRequestBody.toBytes() >= Integer.MAX_VALUE) {
      throw new IllegalArgumentException(
          "app.http.max-request-body must be positive and below 2 GiB");
    }
    this.jsonMapper = jsonMapper;
    this.maxBytes = maxRequestBody.toBytes();
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    long declared = request.getContentLengthLong();
    if (declared > maxBytes) {
      refuse(response, Long.toString(declared));
      return;
    }
    if (declared < 0) {
      Body body = readAtMost(request.getInputStream(), (int) maxBytes + 1);
      if (body.length() > maxBytes) {
        refuse(response, "unknown");
        return;
      }
      chain.doFilter(new BufferedBodyRequest(request, body), response);
      return;
    }
    chain.doFilter(request, response);
  }

  /** The bytes read, in {@code buffer[0, length)}; the buffer may be longer. */
  private record Body(byte[] buffer, int length) {}

  // Grows by doubling, capped at limit, so the buffer never exceeds the limit plus one byte.
  private static Body readAtMost(InputStream in, int limit) throws IOException {
    byte[] buffer = new byte[Math.min(1024, limit)];
    int length = 0;
    while (length < limit) {
      if (length == buffer.length) {
        buffer = Arrays.copyOf(buffer, (int) Math.min((long) buffer.length * 2, limit));
      }
      int read = in.read(buffer, length, buffer.length - length);
      if (read == -1) {
        break;
      }
      length += read;
    }
    return new Body(buffer, length);
  }

  private void refuse(HttpServletResponse response, String declaredSize) throws IOException {
    log.warn("REQUEST_BODY_TOO_LARGE: request refused, declaredLength={}", declaredSize);
    response.setStatus(ErrorCode.PAYLOAD_TOO_LARGE.status().value());
    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
    jsonMapper.writeValue(
        response.getOutputStream(),
        ApiErrorResponse.of(
            ErrorCode.PAYLOAD_TOO_LARGE, MESSAGE, CorrelationId.current().orElse(null)));
  }

  /** The request with its body already read and within the limit. */
  private static final class BufferedBodyRequest extends HttpServletRequestWrapper {

    private final Body body;

    BufferedBodyRequest(HttpServletRequest request, Body body) {
      super(request);
      this.body = body;
    }

    @Override
    public ServletInputStream getInputStream() {
      ByteArrayInputStream in = new ByteArrayInputStream(body.buffer(), 0, body.length());
      return new ServletInputStream() {
        @Override
        public int read() {
          return in.read();
        }

        @Override
        public int read(byte[] buffer, int offset, int length) {
          return in.read(buffer, offset, length);
        }

        @Override
        public boolean isFinished() {
          return in.available() == 0;
        }

        @Override
        public boolean isReady() {
          return true;
        }

        @Override
        public void setReadListener(ReadListener listener) {
          throw new UnsupportedOperationException("Asynchronous reads are not supported");
        }
      };
    }

    @Override
    public BufferedReader getReader() throws UnsupportedEncodingException {
      String encoding = getCharacterEncoding();
      Charset charset;
      try {
        charset = encoding == null ? StandardCharsets.UTF_8 : Charset.forName(encoding);
      } catch (IllegalArgumentException unsupported) {
        throw new UnsupportedEncodingException("Unsupported request character encoding");
      }
      return new BufferedReader(new InputStreamReader(getInputStream(), charset));
    }

    @Override
    public int getContentLength() {
      return body.length();
    }

    @Override
    public long getContentLengthLong() {
      return body.length();
    }
  }
}
