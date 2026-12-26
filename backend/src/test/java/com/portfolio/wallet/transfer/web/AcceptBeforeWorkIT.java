package com.portfolio.wallet.transfer.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.math.BigDecimal;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;

/**
 * A money request whose {@code Accept} rules out JSON is refused before it does anything (doc 08
 * §4O P14-Q7; security review of PR 14): {@code 406}, no money moved, no idempotency record, so a
 * retry with the same key runs fresh, as doc 02 §1.4 promises for a refusal.
 */
class AcceptBeforeWorkIT extends TransferFlowSupport {

  private static final String DEPOSITS = "/api/v1/wallet/deposits";

  private MockHttpServletResponse deposit(Account customer, UUID key, String accept)
      throws Exception {
    MockHttpServletRequestBuilder request =
        post(DEPOSITS)
            .contentType(MediaType.APPLICATION_JSON)
            .header(KEY_HEADER, key.toString())
            .content("{\"amount\":500.00,\"currency\":\"THB\"}");
    if (accept != null) {
      request.header(HttpHeaders.ACCEPT, accept);
    }
    return send(request, customer.token());
  }

  private int depositRecords(Account customer, UUID key) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM wallet.idempotency_records"
            + " WHERE customer_id = ? AND idempotency_key = ?",
        Integer.class,
        customer.id(),
        key);
  }

  private void assertNotAcceptable(MockHttpServletResponse response) throws Exception {
    assertThat(response.getStatus()).isEqualTo(406);
    assertThat(response.getContentType()).startsWith(MediaType.APPLICATION_JSON_VALUE);
    JsonNode body = body(response);
    assertThat(body.get("errorCode").asString()).isEqualTo("VALIDATION_ERROR");
    assertThat(body.get("message").asString()).isEqualTo("Invalid request");
  }

  @ParameterizedTest
  @ValueSource(strings = {"text/html", "application/xml", ";;;", "application/problem+json"})
  void aDepositIsRefusedBeforeItMovesMoneyAndTheKeyStaysFree(String accept) throws Exception {
    Account customer = withWallet();
    UUID key = UUID.randomUUID();

    assertNotAcceptable(deposit(customer, key, accept));
    assertThat(available(customer)).isEqualByComparingTo(BigDecimal.ZERO);
    assertThat(depositRecords(customer, key)).isZero();

    assertThat(deposit(customer, key, MediaType.APPLICATION_JSON_VALUE).getStatus()).isEqualTo(201);
    assertThat(available(customer)).isEqualByComparingTo("500.00");
  }

  @ParameterizedTest
  @ValueSource(strings = {"text/html", "application/xml"})
  void aTransferIsRefusedBeforeItIsAssessedOrStored(String accept) throws Exception {
    Account sender = funded("1000.00");
    Account recipient = withWallet();
    UUID key = UUID.randomUUID();
    String json = transferBody(numberOf(recipient), "10.00", "rent");

    MockHttpServletResponse refused =
        send(
            post(TRANSFERS)
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.ACCEPT, accept)
                .header(KEY_HEADER, key.toString())
                .content(json),
            sender.token());

    assertNotAcceptable(refused);
    assertThat(transferRecords(sender, key)).isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM transfer.transfers WHERE sender_customer_id = ?",
                Integer.class,
                sender.id()))
        .isZero();
    assertThat(available(sender)).isEqualByComparingTo("1000.00");

    assertThat(postTransfer(json, sender.token(), key, randomIp()).getStatus()).isEqualTo(201);
  }

  @ParameterizedTest
  @ValueSource(strings = {"*/*", "application/*", "application/json;q=0.9, text/html"})
  void anAcceptThatAllowsJsonStillWorks(String accept) throws Exception {
    Account customer = withWallet();

    assertThat(deposit(customer, UUID.randomUUID(), accept).getStatus()).isEqualTo(201);
  }

  /** What the smoke test and many tools send: no Accept at all, read as any type. */
  @Test
  void noAcceptHeaderAtAllStillWorks() throws Exception {
    Account customer = withWallet();

    assertThat(deposit(customer, UUID.randomUUID(), null).getStatus()).isEqualTo(201);
  }
}
