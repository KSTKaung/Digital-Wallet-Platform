package com.portfolio.wallet.admin.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.portfolio.wallet.admin.application.CustomerSearchService;
import com.portfolio.wallet.admin.application.CustomerSearchSummary;
import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.error.RateLimitedException;
import com.portfolio.wallet.common.security.JsonSecurityErrorHandler;
import com.portfolio.wallet.common.security.SecurityConfig;
import com.portfolio.wallet.support.RejectingJwtDecoder;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@link CustomerSearchController} in the real security chain, with the service mocked (doc 08
 * §4L.4 criteria 1, 2, 5, 7 and 8 at the web layer): binding, the response keys, the error bodies,
 * {@code Retry-After} and the role rules. The database behaviour is in {@code CustomerSearchIT}.
 */
@WebMvcTest(controllers = CustomerSearchController.class)
@Import({SecurityConfig.class, JsonSecurityErrorHandler.class, RejectingJwtDecoder.class})
class CustomerSearchControllerWebTest {

  private static final String SEARCH = "/api/v1/admin/customers/search";
  private static final UUID ADMIN = UUID.randomUUID();
  private static final UUID CUSTOMER = UUID.randomUUID();
  private static final Instant CREATED = Instant.parse("2026-12-01T03:00:00Z");

  @Autowired MockMvc mvc;
  @Autowired JsonMapper jsonMapper;
  @MockitoBean CustomerSearchService service;

  private static JwtRequestPostProcessor as(String role) {
    return jwt()
        .jwt(token -> token.subject(ADMIN.toString()))
        .authorities(new SimpleGrantedAuthority("ROLE_" + role));
  }

  private static JwtRequestPostProcessor admin() {
    return as("ADMIN");
  }

  private MockHttpServletResponse send(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request).andReturn().getResponse();
  }

  private JsonNode body(MockHttpServletResponse response) throws Exception {
    return jsonMapper.readTree(response.getContentAsString());
  }

  private static MockHttpServletRequestBuilder search(String json) {
    return post(SEARCH).contentType(MediaType.APPLICATION_JSON).content(json);
  }

  private static String walletPath(Object id) {
    return "/api/v1/admin/customers/" + id + "/wallet";
  }

  private static CustomerSearchSummary summary(boolean withWallet) {
    return new CustomerSearchSummary(
        CUSTOMER,
        "s***@example.com",
        withWallet ? "Somchai J." : null,
        "ACTIVE",
        withWallet ? "APPROVED" : "NONE",
        withWallet
            ? new CustomerSearchSummary.Wallet("*******8903", "FROZEN", "BASIC", CREATED)
            : null);
  }

  // Search ------------------------------------------------------------------------------------

  @Test
  void aFoundCustomerHasExactlyTheSummaryKeys() throws Exception {
    when(service.search(eq(ADMIN), eq("s@example.com"), isNull(), any())).thenReturn(summary(true));

    MockHttpServletResponse response = send(search("{\"email\":\"s@example.com\"}").with(admin()));

    assertThat(response.getStatus()).isEqualTo(200);
    JsonNode json = body(response);
    assertThat(json.propertyNames())
        .containsExactlyInAnyOrder(
            "customerId", "maskedEmail", "maskedLegalName", "accountStatus", "kycStatus", "wallet");
    assertThat(json.get("wallet").propertyNames())
        .containsExactlyInAnyOrder("maskedWalletNumber", "status", "tier", "createdAt");
    assertThat(json.get("customerId").asString()).isEqualTo(CUSTOMER.toString());
    assertThat(json.get("wallet").get("status").asString()).isEqualTo("FROZEN");
    assertThat(json.get("wallet").get("createdAt").asString()).isEqualTo(CREATED.toString());
  }

  @Test
  void aCustomerWithoutAWalletHasANullWalletAndName() throws Exception {
    when(service.search(eq(ADMIN), isNull(), eq("12345678903"), any())).thenReturn(summary(false));

    JsonNode json = body(send(search("{\"walletNumber\":\"12345678903\"}").with(admin())));

    assertThat(json.has("wallet")).isTrue();
    assertThat(json.get("wallet").isNull()).isTrue();
    assertThat(json.get("maskedLegalName").isNull()).isTrue();
  }

  @Test
  void bothFieldsReachTheServiceSoTheRequestIsCounted() throws Exception {
    when(service.search(eq(ADMIN), eq("a@b.c"), eq("1"), any()))
        .thenThrow(
            new ApiException(
                ErrorCode.VALIDATION_ERROR,
                "email, walletNumber: exactly one of them is required"));

    MockHttpServletResponse response =
        send(search("{\"email\":\"a@b.c\",\"walletNumber\":\"1\"}").with(admin()));

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("VALIDATION_ERROR");
    assertThat(body(response).get("message").asString())
        .isEqualTo("email, walletNumber: exactly one of them is required");
    verify(service).search(eq(ADMIN), eq("a@b.c"), eq("1"), any());
  }

  @Test
  void anEmptyObjectReachesTheServiceWithBothFieldsNull() throws Exception {
    when(service.search(eq(ADMIN), isNull(), isNull(), any()))
        .thenThrow(
            new ApiException(
                ErrorCode.VALIDATION_ERROR,
                "email, walletNumber: exactly one of them is required"));

    assertThat(send(search("{}").with(admin())).getStatus()).isEqualTo(400);
    verify(service).search(eq(ADMIN), isNull(), isNull(), any());
  }

  @ParameterizedTest
  @ValueSource(strings = {"", "not json", "null"})
  void aMissingOrUnreadableBodyIsTheFrameworks400AndReachesNoService(String json) throws Exception {
    MockHttpServletResponse response = send(search(json).with(admin()));

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("VALIDATION_ERROR");
    verifyNoInteractions(service);
  }

  @Test
  void aNotFoundIsTheGenericBody() throws Exception {
    when(service.search(eq(ADMIN), eq("x@example.com"), isNull(), any()))
        .thenThrow(ApiException.notFound());

    MockHttpServletResponse response = send(search("{\"email\":\"x@example.com\"}").with(admin()));

    assertThat(response.getStatus()).isEqualTo(404);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("NOT_FOUND");
    assertThat(response.getContentAsString()).doesNotContain("x@example.com");
  }

  @Test
  void overTheLimitIs429WithRetryAfter() throws Exception {
    when(service.search(eq(ADMIN), any(), any(), any())).thenThrow(new RateLimitedException(42));

    MockHttpServletResponse response = send(search("{\"email\":\"x@example.com\"}").with(admin()));

    assertThat(response.getStatus()).isEqualTo(429);
    assertThat(response.getHeader("Retry-After")).isEqualTo("42");
    assertThat(body(response).get("errorCode").asString()).isEqualTo("RATE_LIMITED");
  }

  @Test
  void theSearchIsNotAGet() throws Exception {
    MockHttpServletResponse response = send(get(SEARCH + "?email=x@example.com").with(admin()));

    assertThat(response.getStatus()).isNotEqualTo(200);
    verifyNoInteractions(service);
  }

  // Status read -------------------------------------------------------------------------------

  @Test
  void theStatusReadReturnsTheSameSummary() throws Exception {
    when(service.walletRead(eq(ADMIN), eq(CUSTOMER), any())).thenReturn(summary(true));

    MockHttpServletResponse response = send(get(walletPath(CUSTOMER)).with(admin()));

    assertThat(response.getStatus()).isEqualTo(200);
    assertThat(body(response).propertyNames())
        .containsExactlyInAnyOrder(
            "customerId", "maskedEmail", "maskedLegalName", "accountStatus", "kycStatus", "wallet");
  }

  @Test
  void theStatusReadOfAnUnknownCustomerIsTheGenericNotFound() throws Exception {
    when(service.walletRead(eq(ADMIN), eq(CUSTOMER), any())).thenThrow(ApiException.notFound());

    MockHttpServletResponse response = send(get(walletPath(CUSTOMER)).with(admin()));

    assertThat(response.getStatus()).isEqualTo(404);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("NOT_FOUND");
  }

  @Test
  void aPathIdThatIsNotAUuidIs400() throws Exception {
    MockHttpServletResponse response = send(get(walletPath("not-a-uuid")).with(admin()));

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("VALIDATION_ERROR");
    verifyNoInteractions(service);
  }

  // Roles (criterion 8) -----------------------------------------------------------------------

  private static List<MockHttpServletRequestBuilder> endpoints() {
    return List.of(search("{\"email\":\"x@example.com\"}"), get(walletPath(CUSTOMER)));
  }

  @ParameterizedTest
  @ValueSource(strings = {"COMPLIANCE_OFFICER", "CUSTOMER"})
  void otherRolesGet403OnEveryEndpoint(String role) throws Exception {
    for (MockHttpServletRequestBuilder request : endpoints()) {
      MockHttpServletResponse response = send(request.with(as(role)));
      assertThat(response.getStatus()).isEqualTo(403);
      assertThat(body(response).get("errorCode").asString()).isEqualTo("FORBIDDEN");
    }
    verifyNoInteractions(service);
  }

  @Test
  void anonymousCallersGet401OnEveryEndpoint() throws Exception {
    for (MockHttpServletRequestBuilder request : endpoints()) {
      MockHttpServletResponse response = send(request);
      assertThat(response.getStatus()).isEqualTo(401);
      assertThat(body(response).get("errorCode").asString()).isEqualTo("UNAUTHORIZED");
    }
    verifyNoInteractions(service);
  }
}
