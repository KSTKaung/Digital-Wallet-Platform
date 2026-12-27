package com.portfolio.wallet.wallet.persistence;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * One deposit or withdrawal as its customer reads it (doc 08 §4P P15-Q4), with its wallet's number
 * and, for a deposit, the client's free-text note ({@code client_reference}, V3).
 *
 * @param note the deposit's note; always null for a withdrawal, whose table has no such column
 */
public record MoneyMovementDetailRow(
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
    return "MoneyMovementDetailRow[id=" + id + ", status=" + status + "]";
  }
}
