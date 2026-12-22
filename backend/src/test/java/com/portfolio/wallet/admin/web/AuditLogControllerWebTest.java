package com.portfolio.wallet.admin.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.portfolio.wallet.audit.application.AuditCategory;
import com.portfolio.wallet.audit.application.AuditLogFilter;
import com.portfolio.wallet.audit.application.AuditLogPage;
import com.portfolio.wallet.audit.application.AuditLogReadService;
import com.portfolio.wallet.audit.application.AuditLogView;
import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.security.JsonSecurityErrorHandler;
import com.portfolio.wallet.common.security.SecurityConfig;
import com.portfolio.wallet.support.RejectingJwtDecoder;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@link AuditLogController} in the real security chain, with the service mocked (doc 08 §4K.4
 * criteria 1, 3, 6): roles, the category taken from the token, binding, the error body and the
 * response shape. The database behaviour is in {@code AuditLogReadIT}.
 */
@WebMvcTest(controllers = AuditLogController.class)
@Import({SecurityConfig.class, JsonSecurityErrorHandler.class, RejectingJwtDecoder.class})
class AuditLogControllerWebTest {

  private static final String BASE = "/api/v1/admin/audit-logs";
  private static final String FROM = "2026-12-20T00:00:00+07:00";
  private static final UUID STAFF = UUID.randomUUID();
  private static final Instant AT = Instant.parse("2026-12-20T03:00:00Z");

  @Autowired MockMvc mvc;
  @Autowired JsonMapper jsonMapper;
  @MockitoBean AuditLogReadService service;

  private static JwtRequestPostProcessor as(String... roles) {
    return jwt()
        .jwt(token -> token.subject(STAFF.toString()))
        .authorities(
            Arrays.stream(roles)
                .<GrantedAuthority>map(role -> new SimpleGrantedAuthority("ROLE_" + role))
                .toList());
  }

  private MockHttpServletResponse send(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request).andReturn().getResponse();
  }

  private JsonNode body(MockHttpServletResponse response) throws Exception {
    return jsonMapper.readTree(response.getContentAsString());
  }

  private static AuditLogPage onePage() {
    return new AuditLogPage(
        List.of(
            new AuditLogView(
                7, AT, "STAFF", STAFF, "WALLET_FREEZE", "WALLET", null, "SUCCESS", "corr-1")),
        0,
        20,
        1,
        1);
  }

  @ParameterizedTest
  @ValueSource(strings = {"ADMIN", "COMPLIANCE_OFFICER"})
  void eachStaffRoleReadsWithItsOwnCategory(String role) throws Exception {
    when(service.search(any(), any(), any(), any(), anyInt(), anyInt())).thenReturn(onePage());

    MockHttpServletResponse response = send(get(BASE).param("from", FROM).with(as(role)));

    assertThat(response.getStatus()).isEqualTo(200);
    verify(service)
        .search(
            eq(AuditCategory.valueOf(role)),
            eq(STAFF),
            any(),
            eq(new AuditLogFilter("2026-12-20T00:00:00+07:00", null, null, null, null, null, null)),
            eq(0),
            eq(20));
  }

  @Test
  void theItemHasExactlyTheNineFieldsAndThePageItsTotals() throws Exception {
    when(service.search(any(), any(), any(), any(), anyInt(), anyInt())).thenReturn(onePage());

    MockHttpServletResponse response = send(get(BASE).param("from", FROM).with(as("ADMIN")));

    JsonNode json = body(response);
    assertThat(json.propertyNames()).containsExactlyInAnyOrder("items", "page");
    JsonNode item = json.get("items").get(0);
    assertThat(item.propertyNames())
        .containsExactlyInAnyOrder(
            "id",
            "occurredAt",
            "actorType",
            "actorId",
            "action",
            "resource",
            "resourceId",
            "result",
            "correlationId");
    assertThat(item.get("id").asLong()).isEqualTo(7);
    assertThat(item.get("occurredAt").asString()).isEqualTo("2026-12-20T03:00:00Z");
    assertThat(item.get("resourceId").isNull()).isTrue();
    assertThat(json.get("page").propertyNames())
        .containsExactlyInAnyOrder("page", "size", "totalElements", "totalPages");
    assertThat(json.get("page").get("totalElements").asLong()).isEqualTo(1);
  }

  @Test
  void everyFilterAndThePagingArePassedThrough() throws Exception {
    UUID id = UUID.randomUUID();
    when(service.search(any(), any(), any(), any(), anyInt(), anyInt()))
        .thenReturn(new AuditLogPage(List.of(), 2, 5, 0, 0));

    String query =
        "?from=2026-12-20T00:00:00Z&to=2026-12-21T00:00:00Z&action=TRANSFER&resource=TRANSFER"
            + "&resourceId="
            + id
            + "&actorId="
            + id
            + "&result=FAILURE&page=2&size=5";
    assertThat(send(get(BASE + query).with(as("COMPLIANCE_OFFICER"))).getStatus()).isEqualTo(200);

    verify(service)
        .search(
            eq(AuditCategory.COMPLIANCE_OFFICER),
            eq(STAFF),
            any(),
            eq(
                new AuditLogFilter(
                    "2026-12-20T00:00:00Z",
                    "2026-12-21T00:00:00Z",
                    "TRANSFER",
                    "TRANSFER",
                    id.toString(),
                    id.toString(),
                    "FAILURE")),
            eq(2),
            eq(5));
  }

  @Test
  void aMissingFromIs400NamingItAndReachesNoService() throws Exception {
    MockHttpServletResponse response = send(get(BASE).with(as("ADMIN")));

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("VALIDATION_ERROR");
    assertThat(body(response).get("message").asString()).startsWith("from:");
    verifyNoInteractions(service);
  }

  @ParameterizedTest
  @ValueSource(strings = {"page=-1", "size=0", "size=101", "page=x", "size=y"})
  void pageAndSizeOutOfRangeAre400(String query) throws Exception {
    MockHttpServletResponse response =
        send(get(BASE + "?" + query).param("from", FROM).with(as("ADMIN")));

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("VALIDATION_ERROR");
    assertThat(body(response).get("message").asString())
        .startsWith(query.substring(0, query.indexOf('=')) + ":");
    verifyNoInteractions(service);
  }

  @Test
  void aServiceValidationErrorIsTheDocumentedBodyWithoutTheValue() throws Exception {
    when(service.search(any(), any(), any(), any(), anyInt(), anyInt()))
        .thenThrow(new ApiException(ErrorCode.VALIDATION_ERROR, "actorId: must be a UUID"));

    MockHttpServletResponse response =
        send(get(BASE).param("from", FROM).param("actorId", "secret-value").with(as("ADMIN")));

    assertThat(response.getStatus()).isEqualTo(400);
    JsonNode json = body(response);
    assertThat(json.get("success").asBoolean()).isFalse();
    assertThat(json.get("errorCode").asString()).isEqualTo("VALIDATION_ERROR");
    assertThat(json.get("message").asString()).isEqualTo("actorId: must be a UUID");
    assertThat(response.getContentAsString()).doesNotContain("secret-value");
  }

  // Roles (criterion 1) -------------------------------------------------------------------------

  @Test
  void aCustomerGets403() throws Exception {
    MockHttpServletResponse response = send(get(BASE).param("from", FROM).with(as("CUSTOMER")));

    assertThat(response.getStatus()).isEqualTo(403);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("FORBIDDEN");
    verifyNoInteractions(service);
  }

  @Test
  void aTokenWithBothStaffRolesHasNoSingleCategoryAndIsRefused() throws Exception {
    MockHttpServletResponse response =
        send(get(BASE).param("from", FROM).with(as("ADMIN", "COMPLIANCE_OFFICER")));

    assertThat(response.getStatus()).isEqualTo(403);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("FORBIDDEN");
    verifyNoInteractions(service);
  }

  @Test
  void anonymousCallersGet401() throws Exception {
    MockHttpServletResponse response = send(get(BASE).param("from", FROM));

    assertThat(response.getStatus()).isEqualTo(401);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("UNAUTHORIZED");
    verifyNoInteractions(service);
  }

  /** The audit log is append-only: no write method on the path. */
  @ParameterizedTest
  @ValueSource(strings = {"ADMIN", "COMPLIANCE_OFFICER"})
  void thereIsNoWriteMethod(String role) throws Exception {
    for (MockHttpServletRequestBuilder request :
        List.of(post(BASE), put(BASE), patch(BASE), delete(BASE))) {
      assertThat(send(request.with(as(role))).getStatus()).isEqualTo(405);
    }
    // No row resource either: a path below it is the generic 404.
    MockHttpServletResponse row = send(delete(BASE + "/1").with(as(role)));
    assertThat(row.getStatus()).isEqualTo(404);
    assertThat(body(row).get("errorCode").asString()).isEqualTo("NOT_FOUND");
    verifyNoInteractions(service);
  }
}
