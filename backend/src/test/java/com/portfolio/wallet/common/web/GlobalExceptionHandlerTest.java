package com.portfolio.wallet.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.portfolio.wallet.common.correlation.CorrelationId;
import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.security.AccessDenialAuditor;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.authorization.AuthorizationDeniedException;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.NoHandlerFoundException;

/** Error-body shape and mapping (documentations/02 §1.7), without a Spring context. */
@ExtendWith(OutputCaptureExtension.class)
class GlobalExceptionHandlerTest {

  private final MockMvc mvc =
      MockMvcBuilders.standaloneSetup(new ProbeController())
          .setControllerAdvice(
              new GlobalExceptionHandler(
                  new StaticListableBeanFactory().getBeanProvider(AccessDenialAuditor.class)))
          .addFilters(new CorrelationIdFilter())
          .build();

  @Test
  void apiExceptionUsesItsCodeStatusAndDocumentedShape() throws Exception {
    mvc.perform(get("/probe/insufficient").header(CorrelationId.HEADER, "corr-1"))
        .andExpect(status().isConflict())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
        .andExpect(jsonPath("$.success").value(false))
        .andExpect(jsonPath("$.errorCode").value("INSUFFICIENT_BALANCE"))
        .andExpect(jsonPath("$.message").value("Available balance is lower than the amount"))
        .andExpect(jsonPath("$.correlationId").value("corr-1"))
        .andExpect(jsonPath("$.timestamp").isNotEmpty());
  }

  @Test
  void validationErrorNamesTheFieldButNotTheRejectedValue() throws Exception {
    mvc.perform(
            post("/probe/amount")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"amount\": -99.5}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.message").value(containsString("amount")))
        .andExpect(jsonPath("$.message").value(not(containsString("-99.5"))));
  }

  @Test
  void malformedBodyIsValidationError() throws Exception {
    mvc.perform(post("/probe/amount").contentType(MediaType.APPLICATION_JSON).content("{"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"));
  }

  @Test
  void unexpectedExceptionHidesInternals() throws Exception {
    mvc.perform(get("/probe/boom"))
        .andExpect(status().isInternalServerError())
        .andExpect(jsonPath("$.errorCode").value("SYSTEM_ERROR"))
        .andExpect(jsonPath("$.message").value(not(containsString("secret-detail"))));
  }

  /** D14 (Q6): a lock or statement timeout is the generic 500, with nothing about SQL. */
  @ParameterizedTest
  @ValueSource(strings = {"lock", "uncategorized", "pessimistic", "statement"})
  void aLockOrStatementTimeoutIsTheGenericSystemError(String kind) throws Exception {
    mvc.perform(get("/probe/timeout/" + kind))
        .andExpect(status().isInternalServerError())
        .andExpect(jsonPath("$.errorCode").value("SYSTEM_ERROR"))
        .andExpect(jsonPath("$.message").value("An unexpected error occurred"))
        .andExpect(content().string(not(containsString("SQL"))))
        .andExpect(content().string(not(containsString("secret_column"))))
        .andExpect(content().string(not(containsString("timeout"))))
        .andExpect(content().string(not(containsString("55P03"))));
  }

  @Test
  void unsupportedMethodIs405MethodNotAllowed() throws Exception {
    mvc.perform(post("/probe/insufficient"))
        .andExpect(status().isMethodNotAllowed())
        .andExpect(jsonPath("$.success").value(false))
        .andExpect(jsonPath("$.errorCode").value("METHOD_NOT_ALLOWED"));
  }

  /** A missing id and another user's id must be indistinguishable (no existence disclosure). */
  @Test
  void missingAndForeignResourcesProduceIdenticalNotFound() throws Exception {
    String missing =
        mvc.perform(get("/probe/wallets/missing").header(CorrelationId.HEADER, "same"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.errorCode").value("NOT_FOUND"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String foreign =
        mvc.perform(get("/probe/wallets/foreign").header(CorrelationId.HEADER, "same"))
            .andExpect(status().isNotFound())
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(withoutTimestamp(foreign)).isEqualTo(withoutTimestamp(missing));
    assertThat(foreign).doesNotContain("foreign", "owner", "exists");
  }

  // Deferred gaps from the PR 1 security review (documentations/06 MVP-ADR-19) -----------------

  private static void authenticateAsUser() {
    SecurityContextHolder.getContext()
        .setAuthentication(
            UsernamePasswordAuthenticationToken.authenticated(
                "user", null, AuthorityUtils.createAuthorityList("ROLE_CUSTOMER")));
  }

  @AfterEach
  void clearSecurityContext() {
    SecurityContextHolder.clearContext();
  }

  @ParameterizedTest(name = "{0}")
  @ValueSource(strings = {"/probe/authorization-denied", "/probe/access-denied"})
  void accessDeniedIsForbiddenForAnAuthenticatedCaller(String path) throws Exception {
    authenticateAsUser();

    mvc.perform(get(path))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.errorCode").value("FORBIDDEN"))
        .andExpect(jsonPath("$.message").value(not(containsString("secret-detail"))));
  }

  @ParameterizedTest(name = "{0}")
  @ValueSource(strings = {"/probe/authorization-denied", "/probe/access-denied"})
  void accessDeniedIsUnauthorizedWithNoAuthentication(String path) throws Exception {
    mvc.perform(get(path))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.errorCode").value("UNAUTHORIZED"))
        .andExpect(jsonPath("$.message").value("Authentication required"));
  }

  @Test
  void accessDeniedIsUnauthorizedForTheAnonymousToken() throws Exception {
    SecurityContextHolder.getContext()
        .setAuthentication(
            new AnonymousAuthenticationToken(
                "key", "anonymous", AuthorityUtils.createAuthorityList("ROLE_ANONYMOUS")));

    mvc.perform(get("/probe/authorization-denied"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.errorCode").value("UNAUTHORIZED"));
  }

  @Test
  void authenticationExceptionFromMethodSecurityIsUnauthorized() throws Exception {
    mvc.perform(get("/probe/no-credentials"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.errorCode").value("UNAUTHORIZED"))
        .andExpect(jsonPath("$.message").value(not(containsString("secret-detail"))));
  }

  @Test
  void missingHeaderIsValidationErrorNamingTheHeader() throws Exception {
    mvc.perform(get("/probe/header"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.message").value(containsString("Idempotency-Key")));
  }

  @Test
  void headerOfTheWrongTypeNamesTheHeaderButNotTheValue() throws Exception {
    mvc.perform(get("/probe/header").header("Idempotency-Key", "secret-value"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.message").value(containsString("Idempotency-Key")))
        .andExpect(jsonPath("$.message").value(not(containsString("secret-value"))));
  }

  @Test
  void pathVariableOfTheWrongTypeNamesTheFieldButNotTheValue() throws Exception {
    mvc.perform(get("/probe/typed/secret-value"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.message").value(containsString("id")))
        .andExpect(jsonPath("$.message").value(not(containsString("secret-value"))));
  }

  @Test
  void unsupportedMediaTypeIs415() throws Exception {
    mvc.perform(post("/probe/amount").contentType(MediaType.TEXT_PLAIN).content("secret-value"))
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.success").value(false))
        .andExpect(jsonPath("$.errorCode").value("UNSUPPORTED_MEDIA_TYPE"))
        .andExpect(jsonPath("$.message").value(not(containsString("text/plain"))));
  }

  @Test
  void missingParameterIsValidationErrorNamingTheParameter() throws Exception {
    mvc.perform(get("/probe/param"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.message").value(containsString("count")));
  }

  @Test
  void missingCookieIsValidationErrorNamingTheCookie() throws Exception {
    mvc.perform(get("/probe/cookie"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.message").value(containsString("probe_cookie")));
  }

  @Test
  void methodValidationNamesTheParameterButNotTheValue() throws Exception {
    mvc.perform(get("/probe/param").param("count", "-98765"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.message").value(containsString("count")))
        .andExpect(jsonPath("$.message").value(not(containsString("98765"))));
  }

  private static String withoutTimestamp(String body) {
    return body.replaceAll("\"timestamp\":\"[^\"]*\"", "");
  }

  // PR 14 (doc 08 §4O): an Accept that rules out JSON, and Spring's own 4xx exceptions.

  @ParameterizedTest
  @ValueSource(strings = {"text/html", "application/xml"})
  void anErrorIsTheDocumentedJsonBodyWhateverTheClientAccepts(String accept) throws Exception {
    mvc.perform(get("/probe/insufficient").header(HttpHeaders.ACCEPT, accept))
        .andExpect(status().isConflict())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
        .andExpect(jsonPath("$.errorCode").value("INSUFFICIENT_BALANCE"));
    mvc.perform(get("/probe/typed/not-a-uuid").header(HttpHeaders.ACCEPT, accept))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("id: invalid value"));
    mvc.perform(get("/probe/wallets/x").header(HttpHeaders.ACCEPT, accept))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.errorCode").value("NOT_FOUND"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"text/html", "application/xml"})
  void aBodyTheClientDoesNotAcceptIs406WithoutAnErrorLog(String accept, CapturedOutput output)
      throws Exception {
    mvc.perform(get("/probe/record").header(HttpHeaders.ACCEPT, accept))
        .andExpect(status().isNotAcceptable())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
        .andExpect(jsonPath("$.success").value(false))
        .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.message").value("Invalid request"))
        .andExpect(jsonPath("$.correlationId").isNotEmpty());

    assertThat(output).doesNotContain("Unhandled exception");
  }

  @Test
  void anUnmetParameterConditionIsAGeneric400(CapturedOutput output) throws Exception {
    mvc.perform(get("/probe/mode"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errorCode").value("VALIDATION_ERROR"))
        .andExpect(jsonPath("$.message").value("Invalid request"));

    assertThat(output).doesNotContain("Unhandled exception");
  }

  @Test
  void aBindingFailureNeverEchoesTheExceptionText() throws Exception {
    String body =
        mvc.perform(get("/probe/binding"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("Invalid request"))
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(body).doesNotContain("secret-detail", "Exception");
  }

  @Test
  void noHandlerIsTheGeneric404() throws Exception {
    mvc.perform(get("/probe/no-handler"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.errorCode").value("NOT_FOUND"))
        .andExpect(jsonPath("$.message").value("Resource not found"));
  }

  /** The same table as {@code ApiErrorControllerWebTest}: one answer per status. */
  @ParameterizedTest(name = "{0} is {1}")
  @CsvSource({
    "400, VALIDATION_ERROR, Invalid request",
    "401, UNAUTHORIZED, Authentication required",
    "403, FORBIDDEN, Access denied",
    "404, NOT_FOUND, Resource not found",
    "405, METHOD_NOT_ALLOWED, Method not allowed",
    "406, VALIDATION_ERROR, Invalid request",
    "409, VALIDATION_ERROR, Invalid request",
    "413, PAYLOAD_TOO_LARGE, " + RequestBodyLimitFilter.MESSAGE,
    "415, UNSUPPORTED_MEDIA_TYPE, Unsupported media type",
    "429, RATE_LIMITED, Too many requests"
  })
  void aSpringClientErrorKeepsItsStatusUnderTheSharedCode(int status, String code, String message)
      throws Exception {
    mvc.perform(get("/probe/status/" + status))
        .andExpect(status().is(status))
        .andExpect(jsonPath("$.errorCode").value(code))
        .andExpect(jsonPath("$.message").value(message));
  }

  @ParameterizedTest
  @ValueSource(ints = {500, 503})
  void aSpringServerErrorStaysASystemErrorAndIsLogged(int status, CapturedOutput output)
      throws Exception {
    mvc.perform(get("/probe/status/" + status))
        .andExpect(status().isInternalServerError())
        .andExpect(jsonPath("$.errorCode").value("SYSTEM_ERROR"));

    assertThat(output).contains("Unhandled exception");
  }

  @RestController
  static class ProbeController {

    record Probe(String value) {}

    @GetMapping("/probe/record")
    Probe record() {
      return new Probe("ok");
    }

    @GetMapping(path = "/probe/mode", params = "mode=a")
    String mode() {
      return "ok";
    }

    @GetMapping("/probe/binding")
    String binding() throws ServletRequestBindingException {
      throw new ServletRequestBindingException("secret-detail");
    }

    @GetMapping("/probe/no-handler")
    String noHandler() throws NoHandlerFoundException {
      throw new NoHandlerFoundException("GET", "/secret-detail", new HttpHeaders());
    }

    @GetMapping("/probe/status/{status}")
    String status(@PathVariable int status) {
      throw new ErrorResponseException(HttpStatus.valueOf(status));
    }

    // Simulates a service that must not reveal whether another user's wallet exists.
    @GetMapping("/probe/wallets/{id}")
    String wallet(@PathVariable String id) {
      throw ApiException.notFound();
    }

    @GetMapping("/probe/insufficient")
    String insufficient() {
      throw new ApiException(
          ErrorCode.INSUFFICIENT_BALANCE, "Available balance is lower than the amount");
    }

    @PostMapping("/probe/amount")
    String amount(@Valid @RequestBody AmountRequest request) {
      return "ok";
    }

    @GetMapping("/probe/authorization-denied")
    String authorizationDenied() {
      throw new AuthorizationDeniedException("secret-detail");
    }

    @GetMapping("/probe/access-denied")
    String accessDenied() {
      throw new AccessDeniedException("secret-detail");
    }

    @GetMapping("/probe/no-credentials")
    String noCredentials() {
      throw new AuthenticationCredentialsNotFoundException("secret-detail");
    }

    @GetMapping("/probe/header")
    String header(@RequestHeader("Idempotency-Key") UUID key) {
      return "ok";
    }

    @GetMapping("/probe/param")
    String param(@RequestParam @Positive int count) {
      return "ok";
    }

    @GetMapping("/probe/cookie")
    String cookie(@CookieValue("probe_cookie") String value) {
      return "ok";
    }

    @GetMapping("/probe/typed/{id}")
    String typed(@PathVariable UUID id) {
      return "ok";
    }

    @GetMapping("/probe/boom")
    String boom() {
      throw new IllegalStateException("secret-detail");
    }

    // What Spring makes of PostgreSQL 55P03 (lock_timeout) and 57014 (statement_timeout).
    @GetMapping("/probe/timeout/{kind}")
    String timeout(@PathVariable String kind) {
      String sql = "SELECT secret_column FROM wallet.wallets WHERE id = ? FOR UPDATE";
      java.sql.SQLException cause =
          new java.sql.SQLException("canceling statement due to lock timeout", "55P03");
      throw switch (kind) {
        case "lock" ->
            new org.springframework.dao.CannotAcquireLockException(
                "PreparedStatementCallback; SQL [" + sql + "]", cause);
        // What Spring 7 actually raises for 55P03 today (LockContentionIT).
        case "uncategorized" ->
            new org.springframework.jdbc.UncategorizedSQLException(
                "PreparedStatementCallback", sql, cause);
        case "pessimistic" ->
            new org.springframework.dao.PessimisticLockingFailureException(
                "SQL [" + sql + "]", cause);
        default ->
            new org.springframework.dao.QueryTimeoutException(
                "PreparedStatementCallback; SQL ["
                    + sql
                    + "]; canceling statement due to"
                    + " statement timeout",
                cause);
      };
    }
  }

  record AmountRequest(@Positive BigDecimal amount) {}
}
