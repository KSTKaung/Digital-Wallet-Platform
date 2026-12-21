package com.portfolio.wallet.transfer.application;

import com.portfolio.wallet.transfer.persistence.TransferRepository;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The transfer an investigation's assessment refers to, for the staff investigation detail
 * (documentations/06 MVP-ADR-24 Q13; doc 08 §4J.2 I-Q3). Called by the {@code admin} module for
 * compliance officers only. An assessment can exist without its transfer row (an orphan, Q4), so
 * the result may be empty. Read-only; no lock is taken.
 */
@Service
public class TransferReferences {

  private final TransferRepository transfers;

  public TransferReferences(TransferRepository transfers) {
    this.transfers = Objects.requireNonNull(transfers, "transfers");
  }

  /** The transfer's id, reference and status, whatever its status; empty if there is no row. */
  @Transactional(readOnly = true)
  public Optional<TransferReferenceView> find(UUID transferId) {
    Objects.requireNonNull(transferId, "transferId");
    return transfers
        .findById(transferId)
        .map(row -> new TransferReferenceView(row.id(), row.reference(), row.status()));
  }
}
