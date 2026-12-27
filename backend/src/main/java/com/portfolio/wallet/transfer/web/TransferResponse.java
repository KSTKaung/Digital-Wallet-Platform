package com.portfolio.wallet.transfer.web;

import com.portfolio.wallet.common.web.KnownValues;
import com.portfolio.wallet.transfer.application.TransferView;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * The {@code Transfer} of documentations/02 §2.4 as the MVP returns it, from {@code POST
 * /transfers}, {@code GET /transfers}, {@code GET /transfers/{id}} and the cancel:
 *
 * <pre>
 * {id, reference, status, direction, amount, currency,
 *  counterparty: {maskedName, maskedWalletNumber}, rejectionReason, reviewExpiresAt, createdAt,
 *  ledgerStatus}
 * </pre>
 *
 * Never the description, the risk score, a rule or the reviewer's reason (doc 08 §4C.4 criterion
 * 20); see {@link TransferView} for each field.
 */
record TransferResponse(
    UUID id,
    String reference,
    @KnownValues({"COMPLETED", "PENDING_REVIEW", "REJECTED", "CANCELLED", "EXPIRED", "BLOCKED"})
        String status,
    String direction,
    BigDecimal amount,
    String currency,
    Counterparty counterparty,
    @Schema(
            nullable = true,
            description = "REVIEW_DECLINED or WALLET_UNAVAILABLE for REJECTED, otherwise null")
        String rejectionReason,
    @Schema(nullable = true, description = "The review deadline while PENDING_REVIEW, else null")
        Instant reviewExpiresAt,
    Instant createdAt,
    @Schema(nullable = true, description = "POSTED for COMPLETED, otherwise null")
        @KnownValues({"POSTED"})
        String ledgerStatus) {

  /** The other party, masked (MVP-ADR-20; Q8). */
  record Counterparty(String maskedName, String maskedWalletNumber) {

    @Override
    public String toString() {
      return "Counterparty[]";
    }
  }

  static TransferResponse from(TransferView view) {
    return new TransferResponse(
        view.id(),
        view.reference(),
        view.status(),
        view.direction(),
        view.amount(),
        view.currency(),
        new Counterparty(
            view.counterparty().maskedName(), view.counterparty().maskedWalletNumber()),
        view.rejectionReason(),
        view.reviewExpiresAt(),
        view.createdAt(),
        view.ledgerStatus());
  }

  @Override
  public String toString() {
    return "TransferResponse[id=" + id + ", status=" + status + "]";
  }
}
