package com.portfolio.wallet.transfer.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.JsonNode;

/**
 * Today's usage on {@code GET /wallet/limits} (UI-B15, R13 / G5; doc 08 §4N.5 B15-Q1…Q4) against
 * PostgreSQL: what real deposits, withdrawals and completed and held transfers left in {@code
 * wallet.daily_limit_usage} on the Bangkok day, with the remainder the money services enforce
 * (daily limit − used − reserved).
 */
class DailyLimitUsageIT extends TransferReviewFlowSupport {

  private static final String LIMITS = "/api/v1/wallet/limits";

  private LocalDate bangkokToday() {
    return LocalDate.ofInstant(clock.instant(), ZoneId.of("Asia/Bangkok"));
  }

  /**
   * The tests run on the real clock: a run that crosses Bangkok midnight would book the movements
   * on one day and read the next, so it is skipped rather than failed.
   */
  private void sameBangkokDay(LocalDate day) {
    assumeTrue(bangkokToday().equals(day), "the run crossed Bangkok midnight");
  }

  private MockHttpServletResponse tryWithdraw(Account customer, String amount) throws Exception {
    return send(
        post("/api/v1/wallet/withdrawals")
            .contentType(MediaType.APPLICATION_JSON)
            .header(KEY_HEADER, UUID.randomUUID().toString())
            .content("{\"amount\":" + amount + ",\"currency\":\"THB\"}"),
        customer.token());
  }

  private void withdraw(Account customer, String amount) throws Exception {
    assertThat(tryWithdraw(customer, amount).getStatus()).as("withdrawal").isEqualTo(201);
  }

  private static BigDecimal amount(JsonNode body, String field) {
    return body.get(field).decimalValue();
  }

  @Test
  void aFreshWalletHasUsedNothingAndHasTheWholeDailyLimitLeft() throws Exception {
    Account customer = withWallet();
    LocalDate day = bangkokToday();

    MockHttpServletResponse response = getAs(LIMITS, customer.token());
    JsonNode body = body(response);
    sameBangkokDay(day);

    // Money keeps its two decimals on the wire (the test mapper reads numbers as doubles).
    assertThat(response.getContentAsString())
        .contains(
            "\"usedTransfer\":0.00,\"usedWithdrawal\":0.00,\"usedDeposit\":0.00,"
                + "\"reservedTransfer\":0.00");
    for (String operation : new String[] {"Transfer", "Withdrawal", "Deposit"}) {
      assertThat(amount(body, "remaining" + operation))
          .isEqualByComparingTo(amount(body, "daily" + operation));
    }
    assertThat(body.get("limitDate").asString()).isEqualTo(day.toString());
  }

  @Test
  void todaysUsageIsWhatTheMovementsLeftAndTheHeldTransferCounts() throws Exception {
    LocalDate day = bangkokToday();
    Account sender = funded("5000.00");
    funded("7000.00"); // another customer's usage never shows in the sender's figures
    withdraw(sender, "200.00");
    assertThat(transfer(sender, withWallet(), ALLOW).getStatus()).isEqualTo(201);
    held(sender, withWallet());
    // A row of another day counts nothing today (MVP-ADR-22).
    jdbc.update(
        "INSERT INTO wallet.daily_limit_usage (wallet_id, operation, limit_date, used)"
            + " VALUES (?, 'WITHDRAWAL', ?, 300.00)",
        walletId(sender),
        day.minusDays(1));

    JsonNode body = body(getAs(LIMITS, sender.token()));
    sameBangkokDay(day);

    assertThat(amount(body, "usedDeposit")).isEqualByComparingTo(new BigDecimal("5000.00"));
    assertThat(amount(body, "usedWithdrawal")).isEqualByComparingTo(new BigDecimal("200.00"));
    assertThat(amount(body, "usedTransfer")).isEqualByComparingTo(new BigDecimal(ALLOW));
    assertThat(amount(body, "reservedTransfer")).isEqualByComparingTo(new BigDecimal(HOLD));
    assertThat(amount(body, "remainingDeposit"))
        .isEqualByComparingTo(amount(body, "dailyDeposit").subtract(new BigDecimal("5000.00")));
    assertThat(amount(body, "remainingWithdrawal"))
        .isEqualByComparingTo(amount(body, "dailyWithdrawal").subtract(new BigDecimal("200.00")));
    assertThat(amount(body, "remainingTransfer"))
        .isEqualByComparingTo(
            amount(body, "dailyTransfer")
                .subtract(new BigDecimal(ALLOW))
                .subtract(new BigDecimal(HOLD)));
    // The same figures the money transaction locks and checks.
    assertThat(transferUsage(sender, day))
        .singleElement()
        .satisfies(
            row -> {
              assertThat((BigDecimal) row.get("used")).isEqualByComparingTo(ALLOW);
              assertThat((BigDecimal) row.get("reserved")).isEqualByComparingTo(HOLD);
            });
  }

  @Test
  void aCancelledHoldNoLongerCountsAndTheWholeLimitIsBack() throws Exception {
    LocalDate day = bangkokToday();
    Account sender = funded("5000.00");
    UUID transferId = held(sender, withWallet());
    assertThat(amount(body(getAs(LIMITS, sender.token())), "reservedTransfer"))
        .isEqualByComparingTo(HOLD);

    assertThat(cancel(transferId, sender).getStatus()).isEqualTo(200);

    JsonNode body = body(getAs(LIMITS, sender.token()));
    sameBangkokDay(day);
    assertThat(amount(body, "reservedTransfer")).isZero();
    assertThat(amount(body, "usedTransfer")).isZero();
    assertThat(amount(body, "remainingTransfer"))
        .isEqualByComparingTo(amount(body, "dailyTransfer"));
  }

  @Test
  void whatIsLeftIsExactlyWhatTheServerStillAccepts() throws Exception {
    LocalDate day = bangkokToday();
    Account customer = funded("60000.00");
    withdraw(customer, "30000.00");
    String left = amount(body(getAs(LIMITS, customer.token())), "remainingWithdrawal").toString();
    assertThat(new BigDecimal(left)).isEqualByComparingTo("20000.00");

    withdraw(customer, left);
    JsonNode body = body(getAs(LIMITS, customer.token()));
    MockHttpServletResponse over = tryWithdraw(customer, "100.00");

    sameBangkokDay(day);
    assertThat(amount(body, "remainingWithdrawal")).isZero();
    assertThat(over.getStatus()).isEqualTo(409);
    assertThat(body(over).get("errorCode").asString()).isEqualTo("DAILY_LIMIT_EXCEEDED");
  }

  @Test
  void aFrozenWalletStillReadsItsUsage() throws Exception {
    Account customer = funded("1000.00");
    assertThat(freeze(customer).getStatus()).isEqualTo(200);

    MockHttpServletResponse response = getAs(LIMITS, customer.token());

    assertThat(response.getStatus()).isEqualTo(200);
    assertThat(amount(body(response), "usedDeposit"))
        .isEqualByComparingTo(new BigDecimal("1000.00"));
  }
}
