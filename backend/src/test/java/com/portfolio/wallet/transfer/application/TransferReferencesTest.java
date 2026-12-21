package com.portfolio.wallet.transfer.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.transfer.persistence.TransferRepository;
import com.portfolio.wallet.transfer.persistence.TransferRow;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The transfer of an investigation's assessment, for the staff detail (doc 08 §4J.2 I-Q3). */
class TransferReferencesTest {

  private final TransferRepository repository = mock(TransferRepository.class);
  private final TransferReferences references = new TransferReferences(repository);

  @Test
  void aTransferOfAnyStatusGivesItsIdReferenceAndStatusOnly() {
    UUID id = UUID.randomUUID();
    Instant now = Instant.parse("2026-12-21T05:00:00Z");
    TransferRow row =
        new TransferRow(
            id,
            "TRF-20261221-000001",
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            new BigDecimal("1500.00"),
            "THB",
            "gift",
            "BLOCKED",
            UUID.randomUUID(),
            LocalDate.of(2026, 12, 21),
            UUID.randomUUID(),
            null,
            null,
            null,
            null,
            null,
            "corr",
            0,
            now,
            now);
    when(repository.findById(id)).thenReturn(Optional.of(row));

    assertThat(references.find(id))
        .contains(new TransferReferenceView(id, "TRF-20261221-000001", "BLOCKED"));
  }

  /** An orphan assessment (doc 06 MVP-ADR-24 Q4) has no transfer row. */
  @Test
  void aMissingRowIsEmpty() {
    UUID id = UUID.randomUUID();
    when(repository.findById(id)).thenReturn(Optional.empty());

    assertThat(references.find(id)).isEmpty();
  }
}
