/*
 * Why a POS payment needs review. The server keeps one reason per line of
 * `review_reason`: its own codes (care_razorpay/pos.py, the review reasons),
 * and sentences the shared reconciliation writer adds (for example "amount
 * 600.00 exceeds the outstanding balance of 500.00"). Codes get a translated
 * text; any other line is shown as the server wrote it.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */

/** The review codes the backend writes on a POS payment. */
export const POS_REVIEW_CODES = [
  "push_unconfirmed",
  "expired_unconfirmed",
  "settlement_failed",
  "settlement_conflict",
  "request_mismatch",
  "request_not_found",
  "already_recorded",
  "paid_after_close",
  "reference_mismatch",
  "vendor_amount_missing",
  "vendor_amount_differs",
  "tip_or_cashback",
  "currency_not_inr",
  "message_code_unexpected",
  "mode_differs",
  "payment_mode_unknown",
  "txn_id_missing",
] as const;

export type PosReviewCode = (typeof POS_REVIEW_CODES)[number];

/** A line of `review_reason`: a known code, or text to show as it is. */
export type PosReviewLine =
  | { code: PosReviewCode; text?: undefined }
  | { code?: undefined; text: string };

const isReviewCode = (line: string): line is PosReviewCode =>
  (POS_REVIEW_CODES as readonly string[]).includes(line);

/** The lines of `review_reason`, trimmed, without blanks or repeats. */
export function posReviewLines(reviewReason: string | null | undefined) {
  const seen = new Set<string>();
  const lines: PosReviewLine[] = [];
  for (const raw of (reviewReason ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || seen.has(line)) continue;
    seen.add(line);
    lines.push(isReviewCode(line) ? { code: line } : { text: line });
  }
  return lines;
}
