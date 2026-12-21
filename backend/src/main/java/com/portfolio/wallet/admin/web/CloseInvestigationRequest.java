package com.portfolio.wallet.admin.web;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Body of {@code POST /admin/investigations/{investigationId}/close} (doc 08 §4J.2 I-Q1). The
 * outcome is staff-only: it is stored in {@code risk.investigations.outcome} only, never in the
 * audit row. Without Bean Validation: the service checks it (required, at most 500 characters, the
 * MVP-ADR-10 reason text rules), with the same rules as the transfer reviewer's reason. {@link
 * #toString()} leaves it out.
 */
record CloseInvestigationRequest(
    @Schema(
            requiredMode = Schema.RequiredMode.REQUIRED,
            maxLength = 500,
            description =
                "Staff-only. Required: at most 500 characters, a letter or digit, no control or"
                    + " format characters.")
        String outcome) {

  @Override
  public String toString() {
    return "CloseInvestigationRequest[]";
  }
}
