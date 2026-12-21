package com.portfolio.wallet.transfer.application;

import java.util.UUID;

/**
 * A transfer's id, reference and status, for the staff investigation detail (doc 08 §4J.2 I-Q3).
 * Never the amount, the parties or the description.
 */
public record TransferReferenceView(UUID transferId, String reference, String status) {}
