package com.portfolio.wallet.admin.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.portfolio.wallet.admin.application.InvestigationReviewDetail;
import com.portfolio.wallet.admin.application.InvestigationReviewPage;
import com.portfolio.wallet.admin.application.InvestigationReviewService;
import com.portfolio.wallet.admin.application.InvestigationReviewSummary;
import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.security.JsonSecurityErrorHandler;
import com.portfolio.wallet.common.security.SecurityConfig;
import com.portfolio.wallet.support.RejectingJwtDecoder;
import java.math.BigDecimal;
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
 * {@link InvestigationController} in the real security chain, with the service mocked (doc 08 §4J.4
 * criteria 1–5): request binding and validation, the error body, the response shape and the role
 * rules. The database behaviour is in {@code InvestigationFlowIT}.
 */
@WebMvcTest(controllers = InvestigationController.class)
@Import({SecurityConfig.class, JsonSecurityErrorHandler.class, RejectingJwtDecoder.class})
class InvestigationControllerWebTest {

  private static final String BASE = "/api/v1/admin/investigations";
  private static final UUID OFFICER = UUID.randomUUID();
  private static final UUID ID = UUID.randomUUID();
  private static final Instant OPENED = Instant.parse("2026-12-20T03:00:00Z");
  private static final Instant CLOSED = Instant.parse("2026-12-21T04:00:00Z");

  @Autowired MockMvc mvc;
  @Autowired JsonMapper jsonMapper;
  @MockitoBean InvestigationReviewService service;

  private static JwtRequestPostProcessor as(String role) {
    return jwt()
        .jwt(token -> token.subject(OFFICER.toString()))
        .authorities(new SimpleGrantedAuthority("ROLE_" + role));
  }

  private static JwtRequestPostProcessor officer() {
    return as("COMPLIANCE_OFFICER");
  }

  private MockHttpServletResponse send(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request).andReturn().getResponse();
  }

  private JsonNode body(MockHttpServletResponse response) throws Exception {
    return jsonMapper.readTree(response.getContentAsString());
  }

  private static MockHttpServletRequestBuilder close(UUID id, String json) {
    return post(BASE + "/" + id + "/close").contentType(MediaType.APPLICATION_JSON).content(json);
  }

  private static InvestigationReviewDetail detail(boolean withTransfer) {
    return new InvestigationReviewDetail(
        new InvestigationReviewDetail.Investigation(ID, "CLOSED", OPENED, CLOSED, OFFICER, "Done"),
        new InvestigationReviewDetail.Assessment(
            UUID.randomUUID(),
            UUID.randomUUID(),
            90,
            "BLOCK",
            OPENED,
            new BigDecimal("1500.00"),
            "THB",
            List.of(new InvestigationReviewDetail.RuleHit("TRANSFER_AMOUNT", 87))),
        withTransfer
            ? new InvestigationReviewDetail.Transfer(UUID.randomUUID(), "TRF-1", "BLOCKED")
            : null,
        new InvestigationReviewDetail.Sender(UUID.randomUUID(), "Somchai", "Jaidee"));
  }

  // List ----------------------------------------------------------------------------------------

  @Test
  void theListDefaultsToEveryStatusPage0AndSize20() throws Exception {
    when(service.list(null, 0, 20))
        .thenReturn(
            new InvestigationReviewPage(
                List.of(
                    new InvestigationReviewSummary(
                        ID, "OPEN", OPENED, null, 90, new BigDecimal("1500.00"), "THB")),
                0,
                20,
                1,
                1));

    MockHttpServletResponse response = send(get(BASE).with(officer()));

    assertThat(response.getStatus()).isEqualTo(200);
    JsonNode json = body(response);
    JsonNode item = json.get("items").get(0);
    assertThat(item.propertyNames())
        .containsExactlyInAnyOrder(
            "investigationId", "status", "openedAt", "closedAt", "score", "amount", "currency");
    assertThat(item.get("investigationId").asString()).isEqualTo(ID.toString());
    assertThat(item.get("closedAt").isNull()).isTrue();
    assertThat(item.get("amount").decimalValue()).isEqualByComparingTo("1500.00");
    assertThat(json.get("page").get("totalElements").asLong()).isEqualTo(1);
  }

  @Test
  void theStatusFilterIsPassedThrough() throws Exception {
    when(service.list("CLOSED", 2, 5))
        .thenReturn(new InvestigationReviewPage(List.of(), 2, 5, 0, 0));

    assertThat(send(get(BASE + "?status=CLOSED&page=2&size=5").with(officer())).getStatus())
        .isEqualTo(200);
    verify(service).list("CLOSED", 2, 5);
  }

  @ParameterizedTest
  @ValueSource(strings = {"page=-1", "size=0", "size=101", "page=x", "size=y"})
  void pageAndSizeOutOfRangeAre400(String query) throws Exception {
    MockHttpServletResponse response = send(get(BASE + "?" + query).with(officer()));

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("VALIDATION_ERROR");
    assertThat(body(response).get("message").asString())
        .startsWith(query.substring(0, query.indexOf('=')) + ":");
    verifyNoInteractions(service);
  }

  // Detail and close ----------------------------------------------------------------------------

  @Test
  void theDetailHasTheFourPartsAndNoRecipientOrWalletNumber() throws Exception {
    when(service.get(ID)).thenReturn(detail(true));

    MockHttpServletResponse response = send(get(BASE + "/" + ID).with(officer()));

    assertThat(response.getStatus()).isEqualTo(200);
    JsonNode json = body(response);
    assertThat(json.propertyNames())
        .containsExactlyInAnyOrder("investigation", "assessment", "transfer", "sender");
    assertThat(json.get("investigation").propertyNames())
        .containsExactlyInAnyOrder("id", "status", "openedAt", "closedAt", "closedBy", "outcome");
    assertThat(json.get("assessment").propertyNames())
        .containsExactlyInAnyOrder(
            "assessmentId",
            "transferId",
            "score",
            "decision",
            "assessedAt",
            "amount",
            "currency",
            "rules");
    assertThat(json.get("assessment").get("rules").get(0).propertyNames())
        .containsExactlyInAnyOrder("code", "weight");
    assertThat(json.get("transfer").propertyNames())
        .containsExactlyInAnyOrder("transferId", "reference", "status");
    assertThat(json.get("sender").propertyNames())
        .containsExactlyInAnyOrder("customerId", "firstName", "lastName");
    assertThat(response.getContentAsString())
        .doesNotContain("recipient", "receiver", "walletNumber", "maskedWalletNumber");
  }

  @Test
  void anOrphanAssessmentHasANullTransfer() throws Exception {
    when(service.get(ID)).thenReturn(detail(false));

    JsonNode json = body(send(get(BASE + "/" + ID).with(officer())));

    assertThat(json.has("transfer")).isTrue();
    assertThat(json.get("transfer").isNull()).isTrue();
  }

  @Test
  void anUnknownIdIsTheGenericNotFound() throws Exception {
    when(service.get(ID)).thenThrow(ApiException.notFound());

    MockHttpServletResponse response = send(get(BASE + "/" + ID).with(officer()));

    assertThat(response.getStatus()).isEqualTo(404);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("NOT_FOUND");
  }

  @Test
  void aPathIdThatIsNotAUuidIs400() throws Exception {
    MockHttpServletResponse response = send(get(BASE + "/not-a-uuid").with(officer()));

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("VALIDATION_ERROR");
  }

  @Test
  void aClosePassesTheOfficerAndTheOutcomeAndReturnsTheDetail() throws Exception {
    when(service.close(eq(OFFICER), eq(ID), eq("Done"), any())).thenReturn(detail(false));

    MockHttpServletResponse response = send(close(ID, "{\"outcome\":\"Done\"}").with(officer()));

    assertThat(response.getStatus()).isEqualTo(200);
    assertThat(body(response).get("investigation").get("status").asString()).isEqualTo("CLOSED");
    verify(service).close(eq(OFFICER), eq(ID), eq("Done"), any());
  }

  @Test
  void aMissingOutcomeReachesTheServiceAsNull() throws Exception {
    when(service.close(eq(OFFICER), eq(ID), eq(null), any()))
        .thenThrow(new ApiException(ErrorCode.VALIDATION_ERROR, "outcome: must not be blank"));

    MockHttpServletResponse response = send(close(ID, "{}").with(officer()));

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(body(response).get("message").asString()).isEqualTo("outcome: must not be blank");
  }

  @ParameterizedTest
  @ValueSource(strings = {"", "not json", "null"})
  void aMissingOrUnreadableBodyIs400AndReachesNoService(String json) throws Exception {
    MockHttpServletResponse response = send(close(ID, json).with(officer()));

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(body(response).get("errorCode").asString()).isEqualTo("VALIDATION_ERROR");
    verifyNoInteractions(service);
  }

  @Test
  void aCloseOfAClosedInvestigationIs409() throws Exception {
    when(service.close(eq(OFFICER), eq(ID), eq("Done"), any()))
        .thenThrow(
            new ApiException(
                ErrorCode.INVALID_INVESTIGATION_STATE, "The investigation is no longer OPEN"));

    MockHttpServletResponse response = send(close(ID, "{\"outcome\":\"Done\"}").with(officer()));

    assertThat(response.getStatus()).isEqualTo(409);
    JsonNode json = body(response);
    assertThat(json.get("success").asBoolean()).isFalse();
    assertThat(json.get("errorCode").asString()).isEqualTo("INVALID_INVESTIGATION_STATE");
    assertThat(json.get("message").asString()).isEqualTo("The investigation is no longer OPEN");
  }

  // Roles (criterion 5) -------------------------------------------------------------------------

  @ParameterizedTest
  @ValueSource(strings = {"ADMIN", "CUSTOMER"})
  void otherRolesGet403OnEveryEndpoint(String role) throws Exception {
    for (MockHttpServletRequestBuilder request :
        List.of(get(BASE), get(BASE + "/" + ID), close(ID, "{\"outcome\":\"Done\"}"))) {
      MockHttpServletResponse response = send(request.with(as(role)));
      assertThat(response.getStatus()).isEqualTo(403);
      assertThat(body(response).get("errorCode").asString()).isEqualTo("FORBIDDEN");
    }
    verifyNoInteractions(service);
  }

  @Test
  void anonymousCallersGet401OnEveryEndpoint() throws Exception {
    for (MockHttpServletRequestBuilder request :
        List.of(get(BASE), get(BASE + "/" + ID), close(ID, "{\"outcome\":\"Done\"}"))) {
      MockHttpServletResponse response = send(request);
      assertThat(response.getStatus()).isEqualTo(401);
      assertThat(body(response).get("errorCode").asString()).isEqualTo("UNAUTHORIZED");
    }
    verifyNoInteractions(service);
  }

  /** Investigations are never deleted: there is no delete mapping. */
  @Test
  void thereIsNoDelete() throws Exception {
    MockHttpServletResponse response = send(delete(BASE + "/" + ID).with(officer()));

    assertThat(response.getStatus()).isEqualTo(405);
    verifyNoInteractions(service);
  }
}
