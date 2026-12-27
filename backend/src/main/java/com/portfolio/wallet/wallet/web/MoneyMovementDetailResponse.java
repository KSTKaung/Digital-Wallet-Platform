package com.portfolio.wallet.wallet.web;

import com.portfolio.wallet.common.web.KnownValues;
import com.portfolio.wallet.wallet.application.MoneyMovementDetailView;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * {@code GET /wallet/deposits/{id}} and {@code GET /wallet/withdrawals/{id}} (documentations/02
 * §2.3; doc 08 §4P P15-Q4): {@code {id, walletNumber, amount, currency, status, reference,
 * ledgerStatus, note, createdAt}}. The amount is a JSON number with two decimals; {@code note} is
 * null for a withdrawal; the internal wallet id is not exposed (doc 06 MVP-ADR-10 amendment).
 */
record MoneyMovementDetailResponse(
    UUID id,
    String walletNumber,
    BigDecimal amount,
    String currency,
    @KnownValues({"COMPLETED"}) String status,
    String reference,
    @KnownValues({"POSTED"}) String ledgerStatus,
    @Schema(nullable = true, description = "The deposit's note; always null for a withdrawal")
        String note,
    Instant createdAt) {

  static MoneyMovementDetailResponse from(MoneyMovementDetailView view) {
    return new MoneyMovementDetailResponse(
        view.id(),
        view.walletNumber(),
        view.amount(),
        view.currency(),
        view.status(),
        view.reference(),
        view.ledgerStatus(),
        view.note(),
        view.createdAt());
  }

  /** The wallet number is the key of the recipient lookup (MVP-ADR-20); the note is free text. */
  @Override
  public String toString() {
    return "MoneyMovementDetailResponse[id=" + id + ", status=" + status + "]";
  }
}
