package com.portfolio.wallet.risk.application;

import java.util.List;

/** One page of the investigation list (documentations/02 §1.5); {@code page} counts from 0. */
public record InvestigationPage(
    List<InvestigationSummaryView> items, int page, int size, long totalElements, long totalPages) {

  public InvestigationPage {
    items = List.copyOf(items);
  }
}
