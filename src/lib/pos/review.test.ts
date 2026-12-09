import assert from "node:assert/strict";
import { test } from "node:test";

import { POS_REVIEW_CODES, posReviewLines } from "./review.ts";

test("posReviewLines: codes are recognised, other lines kept as text", () => {
  assert.deepEqual(
    posReviewLines(
      "vendor_amount_missing\namount 600.00 exceeds the outstanding balance of 500.00"
    ),
    [
      { code: "vendor_amount_missing" },
      { text: "amount 600.00 exceeds the outstanding balance of 500.00" },
    ]
  );
});

test("posReviewLines: trims, drops blanks and repeats, takes CRLF", () => {
  assert.deepEqual(
    posReviewLines("  paid_after_close \r\n\r\npaid_after_close\n  \nmode_differs"),
    [{ code: "paid_after_close" }, { code: "mode_differs" }]
  );
  assert.deepEqual(posReviewLines(""), []);
  assert.deepEqual(posReviewLines(null), []);
  assert.deepEqual(posReviewLines(undefined), []);
});

test("posReviewLines: a code with other text around it is text", () => {
  assert.deepEqual(posReviewLines("PAID_AFTER_CLOSE"), [
    { text: "PAID_AFTER_CLOSE" },
  ]);
});

test("POS_REVIEW_CODES are the backend's review reasons, once each", () => {
  assert.equal(new Set(POS_REVIEW_CODES).size, POS_REVIEW_CODES.length);
  for (const code of POS_REVIEW_CODES) {
    assert.match(code, /^[a-z_]+$/);
  }
  assert.equal(POS_REVIEW_CODES.length, 17);
});
