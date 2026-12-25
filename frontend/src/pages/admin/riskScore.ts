// The risk score on the staff screens (spec 06 R23; UI-B12). The API documents the
// score as 0-100 (InvestigationSummaryResponse, TransferReviewSummaryResponse), so it is shown
// out of 100. A missing score is a dash, never a guessed value.

/** The top of the documented scale. */
export const RISK_SCORE_MAX = 100;

/** "62 / 100", or "—" when there is no score. */
export function formatRiskScore(score: number | null | undefined): string {
  return score === null || score === undefined ? '—' : `${score} / ${RISK_SCORE_MAX}`;
}
