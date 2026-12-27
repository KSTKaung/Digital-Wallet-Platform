package com.portfolio.wallet.transfer.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.portfolio.wallet.auth.domain.Role;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.JsonNode;

/**
 * {@code GET /api/v1/wallet/deposits/{id}} and {@code GET /api/v1/wallet/withdrawals/{id}} end to
 * end (documentations/02 §2.3; doc 06 MVP-ADR-11 amendment of 2026-12-27; doc 08 §4P P15-Q1,
 * P15-Q4, P15-Q6): the caller's own movement with its note, and the identical {@code 404} for
 * anything else.
 *
 * <p>Lives with the transfer flow tests for their fixtures (accounts, KYC, wallets, freezes).
 */
class MovementDetailIT extends TransferFlowSupport {

  static final String DEPOSITS = "/api/v1/wallet/deposits/";
  static final String WITHDRAWALS = "/api/v1/wallet/withdrawals/";

  private static final List<String> FIELDS =
      List.of(
          "id",
          "walletNumber",
          "amount",
          "currency",
          "status",
          "reference",
          "ledgerStatus",
          "note",
          "createdAt");

  private JsonNode move(Account customer, String path, String json) throws Exception {
    MockHttpServletResponse created =
        send(
            post(path)
                .contentType(MediaType.APPLICATION_JSON)
                .header(KEY_HEADER, UUID.randomUUID().toString())
                .content(json),
            customer.token());
    assertThat(created.getStatus()).as(path).isEqualTo(201);
    return body(created);
  }

  private JsonNode deposit(Account customer, String amount, String note) throws Exception {
    String reference = note == null ? "" : ",\"reference\":\"" + note + "\"";
    return move(
        customer,
        "/api/v1/wallet/deposits",
        "{\"amount\":" + amount + ",\"currency\":\"THB\"" + reference + "}");
  }

  private JsonNode withdraw(Account customer, String amount) throws Exception {
    return move(
        customer, "/api/v1/wallet/withdrawals", "{\"amount\":" + amount + ",\"currency\":\"THB\"}");
  }

  private static String id(JsonNode created) {
    return created.get("id").asString();
  }

  @Test
  void theCallersDepositIsReturnedWithItsNote() throws Exception {
    Account customer = withWallet();
    JsonNode created = deposit(customer, "125.5", "Rent for December");

    MockHttpServletResponse response = getAs(DEPOSITS + id(created), customer.token());

    assertThat(response.getStatus()).isEqualTo(200);
    assertThat(response.getHeader("Cache-Control")).contains("no-store");
    assertThat(response.getContentAsString()).contains("\"amount\":125.50,");
    JsonNode detail = body(response);
    assertThat(detail.propertyNames()).containsExactlyElementsOf(FIELDS);
    assertThat(detail.get("id").asString()).isEqualTo(id(created));
    assertThat(detail.get("walletNumber").asString()).isEqualTo(numberOf(customer));
    assertThat(detail.get("amount").decimalValue()).isEqualByComparingTo("125.50");
    assertThat(detail.get("currency").asString()).isEqualTo("THB");
    assertThat(detail.get("status").asString()).isEqualTo("COMPLETED");
    assertThat(detail.get("reference").asString()).isEqualTo(created.get("reference").asString());
    assertThat(detail.get("ledgerStatus").asString()).isEqualTo("POSTED");
    assertThat(detail.get("note").asString()).isEqualTo("Rent for December");
    Instant stored =
        jdbc.queryForObject(
                "SELECT created_at FROM wallet.deposits WHERE id = ?::uuid",
                java.time.OffsetDateTime.class,
                id(created))
            .toInstant();
    assertThat(Instant.parse(detail.get("createdAt").asString())).isEqualTo(stored);
    assertThat(response.getContentAsString()).doesNotContain(walletId(customer).toString());
  }

  @Test
  void aDepositWithoutANoteAndAWithdrawalHaveANullNote() throws Exception {
    Account customer = funded("1000.00");
    JsonNode withdrawal = withdraw(customer, "140.00");
    JsonNode plain = deposit(customer, "100.00", null);

    JsonNode withdrawn = body(getAs(WITHDRAWALS + id(withdrawal), customer.token()));
    JsonNode deposited = body(getAs(DEPOSITS + id(plain), customer.token()));

    assertThat(withdrawn.propertyNames()).containsExactlyElementsOf(FIELDS);
    assertThat(withdrawn.get("note").isNull()).isTrue();
    assertThat(withdrawn.get("amount").decimalValue()).isEqualByComparingTo("140.00");
    assertThat(withdrawn.get("reference").asString()).startsWith("WDR-");
    assertThat(deposited.get("note").isNull()).isTrue();
  }

  /**
   * Another customer's movement, an unknown id, the other type's id and a caller without a wallet
   * all get the same body: nothing tells them apart (MVP-ADR-19; P15-Q6).
   */
  @Test
  void anythingNotTheCallersIsTheIdentical404() throws Exception {
    Account alice = funded("500.00");
    Account mallory = funded("100.00");
    Account noWallet = customer();
    String aliceDeposit = id(deposit(alice, "120.00", "private note"));
    String aliceWithdrawal = id(withdraw(alice, "110.00"));
    String malloryDeposit = id(deposit(mallory, "105.00", null));

    MockHttpServletResponse unknown = getAs(DEPOSITS + UUID.randomUUID(), mallory.token());
    List<MockHttpServletResponse> refused =
        List.of(
            getAs(DEPOSITS + aliceDeposit, mallory.token()),
            getAs(WITHDRAWALS + aliceWithdrawal, mallory.token()),
            getAs(WITHDRAWALS + UUID.randomUUID(), mallory.token()),
            getAs(WITHDRAWALS + malloryDeposit, mallory.token()),
            getAs(DEPOSITS + aliceWithdrawal, alice.token()),
            getAs(DEPOSITS + aliceDeposit, noWallet.token()));

    assertThat(unknown.getStatus()).isEqualTo(404);
    assertThat(errorCode(unknown)).isEqualTo("NOT_FOUND");
    for (MockHttpServletResponse response : refused) {
      assertThat(response.getStatus()).isEqualTo(404);
      assertThat(stable(response)).isEqualTo(stable(unknown));
      assertThat(response.getContentAsString()).doesNotContain("private note", aliceDeposit);
    }
  }

  /** Freezing refuses movements, not reads. */
  @Test
  void aFrozenWalletsMovementsStayReadable() throws Exception {
    Account customer = withWallet();
    String deposit = id(deposit(customer, "160.00", "before the freeze"));
    assertThat(freeze(customer).getStatus()).isEqualTo(200);

    MockHttpServletResponse response = getAs(DEPOSITS + deposit, customer.token());

    assertThat(response.getStatus()).isEqualTo(200);
    assertThat(body(response).get("note").asString()).isEqualTo("before the freeze");
  }

  @ParameterizedTest
  @ValueSource(strings = {"ADMIN", "COMPLIANCE_OFFICER"})
  void staffAreRefused(String role) throws Exception {
    Account customer = withWallet();
    String deposit = id(deposit(customer, "115.00", "a note"));
    Account staff = account(Role.valueOf(role));

    MockHttpServletResponse refused = getAs(DEPOSITS + deposit, staff.token());

    assertThat(refused.getStatus()).isEqualTo(403);
    assertThat(refused.getContentAsString()).doesNotContain("a note", "\"reference\"");
  }

  @Test
  void unauthenticatedIsTheGeneric401() throws Exception {
    MockHttpServletResponse refused = getAs(DEPOSITS + UUID.randomUUID(), null);
    MockHttpServletResponse other = getAs("/api/v1/wallet", null);

    assertThat(refused.getStatus()).isEqualTo(401);
    assertThat(stable(refused)).isEqualTo(stable(other));
  }

  /** A malformed id is a validation error naming the field, never echoing the value. */
  @Test
  void aMalformedIdIsAValidationErrorWithoutTheValue() throws Exception {
    Account customer = withWallet();

    for (String path : List.of(DEPOSITS, WITHDRAWALS)) {
      MockHttpServletResponse response = getAs(path + "not-a-uuid-xyz", customer.token());

      assertThat(response.getStatus()).as(path).isEqualTo(400);
      assertThat(errorCode(response)).isEqualTo("VALIDATION_ERROR");
      assertThat(response.getContentAsString()).doesNotContain("not-a-uuid-xyz");
    }
  }
}
