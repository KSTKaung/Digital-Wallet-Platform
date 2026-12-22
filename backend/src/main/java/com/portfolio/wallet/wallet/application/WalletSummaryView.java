package com.portfolio.wallet.wallet.application;

import java.time.Instant;
import java.util.UUID;

/**
 * A wallet as staff see it in the customer search (documentations/06 MVP-ADR-29 B-Q2): the masked
 * number, status, tier and creation time. Never a balance or the full wallet number.
 *
 * @param customerId the owner, for the caller's own checks; not part of the wallet summary
 * @param maskedWalletNumber {@code *******} and the last 4 digits (MVP-ADR-20)
 * @param status {@code ACTIVE}, {@code FROZEN} or {@code CLOSED}
 */
public record WalletSummaryView(
    UUID customerId, String maskedWalletNumber, String status, String tier, Instant createdAt) {}
