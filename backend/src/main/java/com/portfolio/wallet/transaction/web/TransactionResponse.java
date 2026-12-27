package com.portfolio.wallet.transaction.web;

import com.portfolio.wallet.common.web.KnownValues;
import com.portfolio.wallet.transaction.application.TransactionView;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * One item of {@code GET /transactions}: {@code {reference, type, amount, currency, postedAt,
 * ledgerStatus, movementId}} (documentations/02 §2.4 "MVP history"; doc 06 MVP-ADR-11 amendments).
 * {@code movementId} opens {@code GET /wallet/deposits/{id}}, {@code GET /wallet/withdrawals/{id}}
 * or {@code GET /transfers/{id}} by {@code type}, and is null when the record is not found.
 */
record TransactionResponse(
    String reference,
    String type,
    BigDecimal amount,
    String currency,
    Instant postedAt,
    @KnownValues({"POSTED"}) String ledgerStatus,
    @Schema(
            nullable = true,
            description =
                "The deposit, withdrawal or transfer behind the item: GET /wallet/deposits/{id},"
                    + " /wallet/withdrawals/{id} or /transfers/{id} by type; null when the record"
                    + " is not found")
        UUID movementId) {

  static TransactionResponse from(TransactionView view) {
    return new TransactionResponse(
        view.reference(),
        view.type(),
        view.amount(),
        view.currency(),
        view.postedAt(),
        view.ledgerStatus(),
        view.movementId());
  }
}
