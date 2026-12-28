import assert from "node:assert/strict";
import { test } from "node:test";

import type { PosPayment } from "../../types/pos.ts";
import {
  posAmountProblem,
  posCarriedAmount,
  posCloseClearsPin,
  posCollectTerminals,
  posHasOutstanding,
  posIsFullAmount,
  posLatestRecord,
  posModeFor,
  posRemainingDue,
  posResultActions,
  posResumeId,
  posRetryDraft,
  posUncheckable,
  posUnconfirmedLatestId,
} from "./collect.ts";

/** A record as the API renders a fresh push (test_pos_api.py RECORD_KEYS). */
const payment = (fields: Partial<PosPayment> = {}): PosPayment => ({
  id: "pay-1",
  invoice_id: "inv-1",
  invoice_number: "INV-1",
  terminal: { id: "term-1", name: "Counter 1", terminal_type: "android" },
  amount: "450.00",
  mode: "CARD",
  status: "pushed",
  vendor_stage: null,
  error_code: "",
  error_message: "",
  paid_amount: null,
  method: "",
  reconciliation_id: null,
  txn: null,
  needs_review: false,
  review_reason: "",
  cancel_source: null,
  can_cancel: true,
  vendor_reachable: true,
  created_by: { id: "user-1", name: "Asha K" },
  created_date: "2026-12-08T10:00:00.000Z",
  pushed_at: "2026-12-08T10:00:01.500Z",
  timeout_at: "2026-12-08T10:02:31.500Z",
  server_time: "2026-12-08T10:00:10.000Z",
  ...fields,
});

test("posAmountProblem: required, above zero, at most the outstanding", () => {
  assert.equal(posAmountProblem("", "500.00"), "required");
  assert.equal(posAmountProblem("  ", "500.00"), "required");
  assert.equal(posAmountProblem(".", "500.00"), "required");
  assert.equal(posAmountProblem("abc", "500.00"), "required");
  assert.equal(posAmountProblem("1.234", "500.00"), "required");
  assert.equal(posAmountProblem("0", "500.00"), "min");
  assert.equal(posAmountProblem("0.00", "500.00"), "min");
  assert.equal(posAmountProblem("500.01", "500.00"), "max");
  assert.equal(posAmountProblem("500", "500.00"), null);
  assert.equal(posAmountProblem("0.01", "500.00"), null);
  assert.equal(posAmountProblem(" 250.5 ", "500.00"), null);
});

test("posAmountProblem: an unreadable outstanding sets no upper limit", () => {
  assert.equal(posAmountProblem("99999", ""), null);
  assert.equal(posAmountProblem("99999", "n/a"), null);
  assert.equal(posAmountProblem("0", ""), "min");
});

test("posAmountProblem: decimals, not floats (0.1 + 0.2 style edges)", () => {
  assert.equal(posAmountProblem("0.30", "0.3"), null);
  assert.equal(posAmountProblem("1180.00", "1180.000000"), null);
  assert.equal(posAmountProblem("1180.01", "1180.000000"), "max");
});

test("posRemainingDue: only for a part of the outstanding", () => {
  assert.equal(posRemainingDue("200", "500.00"), "300.00");
  assert.equal(posRemainingDue("499.99", "500"), "0.01");
  assert.equal(posRemainingDue("500", "500.00"), null);
  assert.equal(posRemainingDue("600", "500.00"), null);
  assert.equal(posRemainingDue("0", "500.00"), null);
  assert.equal(posRemainingDue("", "500.00"), null);
  assert.equal(posRemainingDue("200", ""), null);
});

test("posIsFullAmount compares as decimals", () => {
  assert.equal(posIsFullAmount("500", "500.000000"), true);
  assert.equal(posIsFullAmount("500.00", "500"), true);
  assert.equal(posIsFullAmount("499.99", "500"), false);
  assert.equal(posIsFullAmount("", "500"), false);
  assert.equal(posIsFullAmount("500", ""), false);
});

test("posHasOutstanding", () => {
  assert.equal(posHasOutstanding("0.01"), true);
  assert.equal(posHasOutstanding("0.00"), false);
  assert.equal(posHasOutstanding("-5"), false);
  assert.equal(posHasOutstanding(""), false);
  assert.equal(posHasOutstanding(null), false);
  assert.equal(posHasOutstanding(undefined), false);
});

test("posCollectTerminals keeps active terminals in order", () => {
  const list = [
    { id: "a", is_active: true },
    { id: "b", is_active: false },
    { id: "c", is_active: true },
  ];
  assert.deepEqual(
    posCollectTerminals(list).map((terminal) => terminal.id),
    ["a", "c"]
  );
  assert.deepEqual(posCollectTerminals(undefined), []);
});

test("posModeFor keeps a mode the terminal takes, else its default", () => {
  const android = { modes: ["ALL", "CARD", "UPI", "BHARATQR"] as const };
  const soundbox = { modes: ["UPI"] as const };
  assert.equal(posModeFor({ modes: [...android.modes] }), "ALL");
  assert.equal(posModeFor({ modes: [...android.modes] }, "CARD"), "CARD");
  assert.equal(posModeFor({ modes: [...soundbox.modes] }, "CARD"), "UPI");
  assert.equal(posModeFor({ modes: [...soundbox.modes] }, null), "UPI");
  assert.equal(posModeFor(undefined, "CARD"), "ALL");
});

test("posResumeId: a 409 that embeds this invoice's payment resumes it", () => {
  for (const code of ["terminal_busy", "invoice_busy", "unrecorded_payment"]) {
    assert.equal(
      posResumeId({ code, status: 409, payment: payment() }, "inv-1"),
      "pay-1",
      code
    );
  }
});

test("posResumeId: anything else is an error to show", () => {
  // the terminal is busy with another invoice: say so at the terminal field
  assert.equal(
    posResumeId(
      {
        code: "terminal_busy",
        status: 409,
        payment: payment({ invoice_id: "inv-2" }),
      },
      "inv-1"
    ),
    null
  );
  // the terminal is busy, and the user may not see whose payment it is
  assert.equal(
    posResumeId({ code: "terminal_busy", status: 409 }, "inv-1"),
    null
  );
  // the failed push of a vendor refusal is not resumed
  assert.equal(
    posResumeId(
      {
        code: "terminal_offline",
        status: 422,
        payment: payment({ status: "failed" }),
      },
      "inv-1"
    ),
    null
  );
  assert.equal(
    posResumeId({ code: "abdm_order_open", status: 409 }, "inv-1"),
    null
  );
});

test("posResultActions: nothing taken → Try again", () => {
  for (const fields of [
    { status: "failed", error_code: "payment_declined" },
    { status: "failed", error_code: "terminal_offline" },
    { status: "cancelled", cancel_source: "terminal" },
    { status: "cancelled", cancel_source: "care" },
    { status: "cancelled", cancel_source: "timeout", error_code: "timed_out" },
    { status: "expired" },
  ] as Partial<PosPayment>[]) {
    assert.deepEqual(
      posResultActions(payment({ can_cancel: false, ...fields })),
      { tryAgain: true, startNew: false, checkAgain: false, cancel: false },
      JSON.stringify(fields)
    );
  }
});

test("posResultActions: unconfirmed never offers a plain retry", () => {
  // still holding the invoice: no new request; cancel when the server allows
  assert.deepEqual(
    posResultActions(
      payment({ status: "unknown", error_code: "push_unconfirmed" })
    ),
    { tryAgain: false, startNew: false, checkAgain: true, cancel: true }
  );
  assert.deepEqual(
    posResultActions(
      payment({
        status: "unknown",
        error_code: "push_unconfirmed",
        can_cancel: false,
      })
    ),
    { tryAgain: false, startNew: false, checkAgain: true, cancel: false }
  );
  // ended without an answer: a new request behind the confirmation
  assert.deepEqual(
    posResultActions(
      payment({
        status: "expired",
        error_code: "expired_unconfirmed",
        can_cancel: false,
      })
    ),
    { tryAgain: false, startNew: true, checkAgain: true, cancel: false }
  );
  // the terminal said paid, CARE has not recorded it: no new request at all
  for (const status of ["pushed", "failed", "expired"] as const) {
    assert.deepEqual(
      posResultActions(
        payment({ status, error_code: "settlement_failed", can_cancel: false })
      ),
      { tryAgain: false, startNew: false, checkAgain: true, cancel: false },
      status
    );
  }
});

test("posResultActions: a push CARE cannot ask about offers no Check again", () => {
  // no vendor request id (pushed_at is set only with one): never polled
  assert.deepEqual(
    posResultActions(
      payment({
        status: "expired",
        error_code: "push_unconfirmed",
        pushed_at: null,
        can_cancel: false,
      })
    ),
    { tryAgain: false, startNew: true, checkAgain: false, cancel: false }
  );
  assert.deepEqual(
    posResultActions(
      payment({
        status: "unknown",
        error_code: "push_unconfirmed",
        pushed_at: null,
        can_cancel: false,
      })
    ),
    { tryAgain: false, startNew: false, checkAgain: false, cancel: false }
  );
  // with a request id CARE keeps asking
  assert.equal(
    posResultActions(
      payment({ status: "expired", error_code: "push_unconfirmed" })
    ).checkAgain,
    true
  );
});

test("posUncheckable: only a push without a request id", () => {
  assert.equal(
    posUncheckable({ status: "unknown", error_code: "push_unconfirmed", pushed_at: null }),
    true
  );
  assert.equal(
    posUncheckable({ status: "expired", error_code: "push_unconfirmed", pushed_at: null }),
    true
  );
  assert.equal(
    posUncheckable({
      status: "unknown",
      error_code: "push_unconfirmed",
      pushed_at: "2026-12-08T10:00:01.500Z",
    }),
    false
  );
  assert.equal(
    posUncheckable({ status: "expired", error_code: "expired_unconfirmed", pushed_at: null }),
    false
  );
  assert.equal(
    posUncheckable({ status: "failed", error_code: "vendor_unreachable", pushed_at: null }),
    false
  );
});

test("posUnconfirmedLatestId: the latest payment when it may have taken money", () => {
  for (const fields of [
    { status: "expired", error_code: "push_unconfirmed", pushed_at: null },
    { status: "expired", error_code: "expired_unconfirmed" },
    { status: "failed", error_code: "settlement_conflict" },
    { status: "unknown", error_code: "push_unconfirmed" },
  ] as Partial<PosPayment>[]) {
    assert.equal(
      posUnconfirmedLatestId(payment(fields)),
      "pay-1",
      JSON.stringify(fields)
    );
  }
  for (const fields of [
    // the server blocks a new payment and the form says why
    { status: "expired", error_code: "settlement_failed" },
    { status: "paid" },
    { status: "pushed" },
    { status: "failed", error_code: "payment_declined" },
    { status: "cancelled", cancel_source: "care" },
    { status: "cancelled", cancel_source: "care", error_code: "push_unconfirmed" },
    { status: "expired" },
  ] as Partial<PosPayment>[]) {
    assert.equal(
      posUnconfirmedLatestId(payment(fields)),
      null,
      JSON.stringify(fields)
    );
  }
  assert.equal(posUnconfirmedLatestId(undefined), null);
});

test("posLatestRecord: a refresh answer never undoes a later or ended record", () => {
  const early = "2026-12-08T10:00:10.000Z";
  const late = "2026-12-08T10:00:11.000Z";
  const waiting = payment({ server_time: early });
  // a list or cancel answered first with a later rendering: kept
  const cancelling = payment({ status: "cancel_requested", server_time: late });
  assert.equal(posLatestRecord(cancelling, waiting), cancelling);
  // an ended record is never put back to waiting, whatever the clocks say
  const paidLate = payment({ status: "paid", server_time: early });
  const waitingLater = payment({ server_time: late });
  assert.equal(posLatestRecord(paidLate, waitingLater), paidLate);
  // otherwise the answer
  assert.equal(posLatestRecord(waiting, cancelling), cancelling);
  const tie = payment({ vendor_stage: "received", server_time: early });
  assert.equal(posLatestRecord(waiting, tie), tie);
  assert.equal(posLatestRecord(undefined, waiting), waiting);
  // an ended record can still be followed by a later ending (paid after cancel)
  const cancelled = payment({ status: "cancelled", server_time: early });
  const paidAfter = payment({ status: "paid", server_time: late });
  assert.equal(posLatestRecord(cancelled, paidAfter), paidAfter);
});

test("posResultActions: paid and waiting offer nothing here", () => {
  const none = { tryAgain: false, startNew: false, checkAgain: false, cancel: false };
  assert.deepEqual(posResultActions(payment({ status: "paid" })), none);
  assert.deepEqual(posResultActions(payment({ status: "pushed" })), none);
  assert.deepEqual(
    posResultActions(payment({ status: "cancel_requested" })),
    none
  );
});

test("posCloseClearsPin: endings clear, waiting and unconfirmed stay", () => {
  assert.equal(posCloseClearsPin(payment({ status: "paid" })), true);
  assert.equal(posCloseClearsPin(payment({ status: "failed" })), true);
  assert.equal(posCloseClearsPin(payment({ status: "cancelled" })), true);
  assert.equal(posCloseClearsPin(payment({ status: "expired" })), true);
  assert.equal(posCloseClearsPin(payment({ status: "pushed" })), false);
  assert.equal(posCloseClearsPin(payment({ status: "initiating" })), false);
  assert.equal(posCloseClearsPin(payment({ status: "cancel_requested" })), false);
  assert.equal(posCloseClearsPin(payment({ status: "unknown" })), false);
  assert.equal(
    posCloseClearsPin(
      payment({ status: "expired", error_code: "expired_unconfirmed" })
    ),
    false
  );
  assert.equal(
    posCloseClearsPin(
      payment({ status: "failed", error_code: "settlement_conflict" })
    ),
    false
  );
});

test("posRetryDraft: same terminal and mode, amount capped at what is due", () => {
  assert.deepEqual(posRetryDraft(payment(), "500.000000"), {
    amount: "450.00",
    terminal: "term-1",
    mode: "CARD",
  });
  assert.deepEqual(posRetryDraft(payment({ amount: "450.00" }), "100.5"), {
    amount: "100.50",
    terminal: "term-1",
    mode: "CARD",
  });
  assert.equal(posRetryDraft(payment({ amount: "oops" }), "70").amount, "70.00");
});

test("posCarriedAmount: the amount typed in the host's form, capped at what is due", () => {
  assert.equal(posCarriedAmount("250.00", "1180.000000"), "250.00");
  assert.equal(posCarriedAmount("1180.00", "1180.000000"), "1180.00");
  // the host's form starts from the invoice total, which may be part paid
  assert.equal(posCarriedAmount("1180.00", "400.5"), "400.50");
  for (const carried of [undefined, "", "0", "-5", "oops"]) {
    assert.equal(posCarriedAmount(carried, "1180"), undefined);
  }
  assert.equal(posCarriedAmount("250.00", "0"), undefined);
  assert.equal(posCarriedAmount("250.00", "oops"), undefined);
});
