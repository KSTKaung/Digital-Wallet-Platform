package com.portfolio.wallet.transfer.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.JsonNode;

/**
 * A held transfer that already has its review row (doc 08 §4O P14-Q4): designed to be unreachable,
 * because the status is re-read under the row lock, so the row is inserted directly here. The real
 * unique violation of {@code uq_risk_reviews_transfer} must give the same {@code 409} as any action
 * on a transfer that is no longer held, write nothing, and be logged as an error.
 */
@ExtendWith(OutputCaptureExtension.class)
class ReviewAlreadyRecordedIT extends TransferReviewFlowSupport {

  @Test
  void aCancelThatFindsAReviewRowIs409AndWritesNothing(CapturedOutput output) throws Exception {
    Account sender = funded("5000.00");
    UUID transferId = held(sender, withWallet());
    State before = state(sender, transferId);
    insertReviewRow(transferId, sender.id());

    MockHttpServletResponse response = cancel(transferId, sender);

    assertRefused(response, output);
    assertThat(state(sender, transferId)).isEqualTo(before);
  }

  /** Approve captures the hold and posts the ledger before the review row: all of it rolls back. */
  @Test
  void anApprovalThatFindsAReviewRowIs409AndPostsNothing(CapturedOutput output) throws Exception {
    Account sender = funded("5000.00");
    Account recipient = withWallet();
    UUID transferId = held(sender, recipient);
    Account reviewer = officer();
    State before = state(sender, transferId);
    BigDecimal recipientBefore = available(recipient);
    insertReviewRow(transferId, reviewer.id());

    MockHttpServletResponse response = approveReview(transferId, reviewer);

    assertRefused(response, output);
    assertThat(state(sender, transferId)).isEqualTo(before);
    assertThat(available(recipient)).isEqualByComparingTo(recipientBefore);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ledger.financial_transactions f"
                    + " JOIN transfer.transfers t ON t.reference = f.transaction_reference"
                    + " WHERE t.id = ?",
                Integer.class,
                transferId))
        .isZero();
  }

  /** What a refused decision must leave as it was. */
  private record State(
      String status,
      BigDecimal available,
      BigDecimal reserved,
      int reviewAudits,
      int transferEmails) {}

  private State state(Account sender, UUID transferId) {
    return new State(
        jdbc.queryForObject(
            "SELECT status FROM transfer.transfers WHERE id = ?", String.class, transferId),
        available(sender),
        jdbc.queryForObject(
            "SELECT reserved_balance FROM wallet.wallets WHERE customer_id = ?",
            BigDecimal.class,
            sender.id()),
        reviewAuditsOf(transferId).size(),
        transferEmails(sender).size());
  }

  private void insertReviewRow(UUID transferId, UUID actorId) {
    jdbc.update(
        "INSERT INTO risk.risk_reviews"
            + " (transfer_id, assessment_id, action, decided_by, requested_action, actor_user_id)"
            + " SELECT id, risk_assessment_id, 'CANCEL', 'CUSTOMER', 'CANCEL', ?"
            + " FROM transfer.transfers WHERE id = ?",
        actorId,
        transferId);
  }

  private void assertRefused(MockHttpServletResponse response, CapturedOutput output)
      throws Exception {
    assertThat(response.getStatus()).isEqualTo(409);
    JsonNode body = body(response);
    assertThat(body.get("errorCode").asString()).isEqualTo("INVALID_TRANSFER_STATE");
    assertThat(body.get("message").asString()).isEqualTo("Transfer is not pending review");
    assertThat(output)
        .contains("TRANSFER_REVIEW_ALREADY_RECORDED")
        .doesNotContain("Unhandled exception");
  }
}
