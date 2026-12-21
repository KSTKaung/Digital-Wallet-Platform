package com.portfolio.wallet.admin.application;

import java.util.List;

/** One page of the investigation list (documentations/02 §1.5); {@code page} counts from 0. */
public record InvestigationReviewPage(
    List<InvestigationReviewSummary> items,
    int page,
    int size,
    long totalElements,
    long totalPages) {

  public InvestigationReviewPage {
    items = List.copyOf(items);
  }
}
