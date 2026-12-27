package com.portfolio.wallet.wallet.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * A deposit or withdrawal as its customer reads it, {@code GET /wallet/deposits/{id}} and {@code
 * GET /wallet/withdrawals/{id}} (doc 08 §4P P15-Q1, P15-Q4; doc 06 MVP-ADR-11 amendment of
 * 2026-12-27): the wallet number, never the internal wallet id (MVP-ADR-10 amendment), and no
 * business day (MVP-ADR-22).
 *
 * @param amount scale 2 (MVP-ADR-21)
 * @param status {@code COMPLETED}, the only status in the MVP (doc 07 D10)
 * @param ledgerStatus {@code POSTED} (MVP-ADR-03)
 * @param note the deposit's free-text note (doc 07 D10); always null for a withdrawal
 * @param createdAt when the movement was stored, in the transaction that posted it
 */
public record MoneyMovementDetailView(
    UUID id,
    String walletNumber,
    BigDecimal amount,
    String currency,
    String status,
    String reference,
    String ledgerStatus,
    String note,
    Instant createdAt) {

  /** The wallet number is the key of the recipient lookup (MVP-ADR-20); the note is free text. */
  @Override
  public String toString() {
    return "MoneyMovementDetailView[id=" + id + ", status=" + status + "]";
  }
}
