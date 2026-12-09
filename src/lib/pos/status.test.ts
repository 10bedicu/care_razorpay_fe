import assert from "node:assert/strict";
import { test } from "node:test";

import type {
  PosPayment,
  PosPaymentErrorCode,
  PosPaymentStatus,
  PosVendorStage,
} from "../../types/pos.ts";
import {
  POS_ACTIVE_STATUSES,
  POS_FINAL_STATUSES,
  POS_POLL_FAST_MS,
  POS_POLL_SLOW_MS,
  POS_STEPS,
  formatPosElapsed,
  isPosActive,
  isPosFinal,
  isPosTakingLong,
  newerPosPayment,
  posElapsedSeconds,
  posOutcome,
  posPollInterval,
  posProgress,
  posStepState,
  posTimeoutWindowSeconds,
  posView,
} from "./status.ts";

const CREATED = "2026-12-08T10:00:00.000Z";
const PUSHED = "2026-12-08T10:00:01.500Z";

/** A record as the API renders a fresh push (test_pos_api.py RECORD_KEYS). */
const payment = (fields: Partial<PosPayment> = {}): PosPayment => ({
  id: "pay-1",
  invoice_id: "inv-1",
  invoice_number: "INV-1",
  terminal: { id: "term-1", name: "Counter 1", terminal_type: "android" },
  amount: "450.00",
  mode: "ALL",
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
  created_date: CREATED,
  pushed_at: PUSHED,
  timeout_at: "2026-12-08T10:02:31.500Z",
  server_time: "2026-12-08T10:00:10.000Z",
  ...fields,
});

test("the active and final statuses split the server's eight", () => {
  const all: PosPaymentStatus[] = [
    "initiating",
    "pushed",
    "cancel_requested",
    "unknown",
    "paid",
    "failed",
    "cancelled",
    "expired",
  ];
  assert.deepEqual(
    [...POS_ACTIVE_STATUSES, ...POS_FINAL_STATUSES].sort(),
    [...all].sort()
  );
  for (const status of all) {
    assert.equal(isPosActive(status), !isPosFinal(status), status);
  }
  assert.ok(isPosActive("unknown"));
  assert.ok(isPosFinal("expired"));
});

test("a payment is paid only when the server says paid", () => {
  assert.equal(posOutcome({ status: "paid", error_code: "" }), "paid");
  // the vendor's "done" stage is not a payment
  assert.equal(
    posOutcome(payment({ status: "pushed", vendor_stage: "done" })),
    null
  );
  assert.equal(
    posView(payment({ status: "pushed", vendor_stage: "done" })),
    "waiting"
  );
});

test("requests still on their way are waiting", () => {
  for (const status of ["initiating", "pushed", "cancel_requested"] as const) {
    assert.equal(posOutcome({ status, error_code: "" }), null, status);
    assert.equal(posView({ status, error_code: "" }), "waiting", status);
  }
  // a cancel that the customer's payment beat is still waiting, not cancelled
  assert.equal(
    posView({ status: "cancel_requested", error_code: "payment_in_progress" }),
    "waiting"
  );
  assert.equal(
    posView({ status: "cancel_requested", error_code: "timed_out" }),
    "waiting"
  );
});

test("an unknown status or a money-at-risk code is unconfirmed", () => {
  assert.equal(
    posOutcome({ status: "unknown", error_code: "" }),
    "unconfirmed"
  );
  assert.equal(
    posOutcome({ status: "unknown", error_code: "push_unconfirmed" }),
    "unconfirmed"
  );
  const codes: PosPaymentErrorCode[] = [
    "push_unconfirmed",
    "expired_unconfirmed",
    "settlement_failed",
    "settlement_conflict",
  ];
  for (const error_code of codes) {
    for (const status of [
      "failed",
      "expired",
      "cancelled",
      // reported paid but not recorded yet: still holding the invoice
      "pushed",
      "cancel_requested",
    ] as const) {
      // a cancelled push_unconfirmed row: see the next test
      if (status === "cancelled" && error_code === "push_unconfirmed") continue;
      assert.equal(
        posOutcome({ status, error_code }),
        "unconfirmed",
        `${status} ${error_code}`
      );
    }
  }
});

test("a request the vendor reported cancelled is cancelled, whatever the push said", () => {
  // the vendor's status answer closed the row; the push's code stays on it
  assert.equal(
    posOutcome({
      status: "cancelled",
      error_code: "push_unconfirmed",
      cancel_source: "care",
    }),
    "cancelled"
  );
  assert.equal(
    posOutcome({
      status: "cancelled",
      error_code: "push_unconfirmed",
      cancel_source: "terminal",
    }),
    "cancelled"
  );
  assert.equal(
    posOutcome({
      status: "cancelled",
      error_code: "push_unconfirmed",
      cancel_source: "timeout",
    }),
    "expired"
  );
  // a cancel still waiting for the vendor, and a payment reported paid after
  // the cancel, stay unconfirmed
  assert.equal(
    posOutcome({
      status: "cancel_requested",
      error_code: "push_unconfirmed",
      cancel_source: "care",
    }),
    "unconfirmed"
  );
  assert.equal(
    posOutcome({
      status: "cancelled",
      error_code: "settlement_failed",
      cancel_source: "care",
    }),
    "unconfirmed"
  );
});

test("closed rows say how they ended", () => {
  assert.equal(
    posOutcome({ status: "failed", error_code: "payment_declined" }),
    "failed"
  );
  assert.equal(
    posOutcome({ status: "failed", error_code: "terminal_offline" }),
    "failed"
  );
  assert.equal(
    posOutcome({ status: "cancelled", error_code: "", cancel_source: "care" }),
    "cancelled"
  );
  assert.equal(
    posOutcome({
      status: "cancelled",
      error_code: "",
      cancel_source: "terminal",
    }),
    "cancelled"
  );
  // the server's cancel at timeout_at reads as an expiry
  assert.equal(
    posOutcome({
      status: "cancelled",
      error_code: "timed_out",
      cancel_source: "timeout",
    }),
    "expired"
  );
  assert.equal(posOutcome({ status: "expired", error_code: "" }), "expired");
});

test("the stepper follows the status and the vendor's stage", () => {
  const at = (
    status: PosPaymentStatus,
    vendor_stage: PosVendorStage | null,
    pushed_at: string | null = PUSHED
  ) => posProgress({ status, vendor_stage, pushed_at });

  assert.deepEqual(at("initiating", null, null), {
    current: 0,
    stage: null,
    cancelling: false,
  });
  for (const stage of [null, "queued", "sent"] as const) {
    assert.deepEqual(at("pushed", stage), {
      current: 1,
      stage: null,
      cancelling: false,
    });
  }
  assert.deepEqual(at("pushed", "received"), {
    current: 2,
    stage: "waiting_customer",
    cancelling: false,
  });
  assert.deepEqual(at("pushed", "done"), {
    current: 2,
    stage: "confirming",
    cancelling: false,
  });
  assert.deepEqual(at("paid", "done"), {
    current: 3,
    stage: null,
    cancelling: false,
  });
  // a cancel freezes the steps where they were
  assert.deepEqual(at("cancel_requested", "received"), {
    current: 2,
    stage: "waiting_customer",
    cancelling: true,
  });
  assert.deepEqual(at("cancel_requested", null), {
    current: 1,
    stage: null,
    cancelling: true,
  });
  // without an answer to the push, nothing is known to be sent
  assert.equal(at("unknown", null, null).current, 0);
  assert.equal(at("unknown", null).current, 1);
  assert.equal(at("unknown", "received").current, 2);
  assert.equal(at("failed", null, null).current, 0);
  assert.equal(at("expired", "received").current, 2);
});

test("step states read off the current step", () => {
  assert.deepEqual(POS_STEPS, ["sent", "terminal", "payment"]);
  assert.deepEqual(
    POS_STEPS.map((_, index) => posStepState(index, 1)),
    ["done", "active", "pending"]
  );
  assert.deepEqual(
    POS_STEPS.map((_, index) => posStepState(index, 0)),
    ["active", "pending", "pending"]
  );
  assert.deepEqual(
    POS_STEPS.map((_, index) => posStepState(index, 3)),
    ["done", "done", "done"]
  );
});

test("polling is fast while the terminal waits, slow when unsure, off when final", () => {
  assert.equal(posPollInterval(payment()), POS_POLL_FAST_MS);
  assert.equal(POS_POLL_FAST_MS, 3000);
  assert.equal(POS_POLL_SLOW_MS, 12000);
  assert.equal(
    posPollInterval(payment({ status: "initiating", pushed_at: null })),
    3000
  );
  assert.equal(posPollInterval(payment({ status: "cancel_requested" })), 3000);
  assert.equal(posPollInterval(payment({ vendor_reachable: false })), 12000);
  assert.equal(posPollInterval(payment({ status: "unknown" })), 12000);
  for (const status of POS_FINAL_STATUSES) {
    assert.equal(posPollInterval(payment({ status })), false, status);
  }
  // a final row the vendor cannot be reached about is still final
  assert.equal(
    posPollInterval(payment({ status: "failed", vendor_reachable: false })),
    false
  );
});

test("polling stops on 403 and 404 and slows after a failed poll", () => {
  for (const status of [403, 404]) {
    assert.equal(posPollInterval(payment(), status), false, String(status));
    assert.equal(posPollInterval(undefined, status), false, String(status));
  }
  // a 401 is an expired session token the host refreshes: keep asking, slowly
  for (const status of [0, 401, 423, 500, 503]) {
    assert.equal(posPollInterval(payment(), status), 12000, String(status));
    assert.equal(posPollInterval(undefined, status), 12000, String(status));
  }
  assert.equal(posPollInterval(payment(), null), 3000);
  assert.equal(posPollInterval(undefined), 3000);
});

test("polling never runs past the server's longest hold", () => {
  assert.equal(
    posPollInterval(payment({ server_time: "2026-12-08T10:14:59.000Z" })),
    3000
  );
  assert.equal(
    posPollInterval(payment({ server_time: "2026-12-08T10:15:01.000Z" })),
    false
  );
});

test("elapsed time counts on the server's clock from the push", () => {
  // server_time - pushed_at = 8.5 s
  assert.equal(posElapsedSeconds(payment()), 8);
  // without a push, from creation
  assert.equal(posElapsedSeconds(payment({ pushed_at: null })), 10);
  // ticking since the record arrived, whatever the local clock says
  const receivedAt = 1_000_000;
  assert.equal(
    posElapsedSeconds(payment(), { receivedAt, now: receivedAt + 4_600 }),
    13
  );
  // a local clock behind the arrival time never counts backwards
  assert.equal(
    posElapsedSeconds(payment(), { receivedAt, now: receivedAt - 60_000 }),
    8
  );
  // a server time before the push (clock skew) is 0
  assert.equal(
    posElapsedSeconds(payment({ server_time: "2026-12-08T09:59:00.000Z" })),
    0
  );
  assert.equal(posElapsedSeconds(payment({ server_time: "garbage" })), 0);
});

test("the timeout window and the taking-long threshold", () => {
  assert.equal(posTimeoutWindowSeconds(payment()), 150);
  assert.equal(
    posTimeoutWindowSeconds(payment({ pushed_at: null, timeout_at: null })),
    null
  );
  assert.equal(isPosTakingLong(payment(), 89), false);
  assert.equal(isPosTakingLong(payment(), 90), true);
  assert.equal(
    isPosTakingLong(payment({ pushed_at: null, timeout_at: null }), 900),
    false
  );
});

test("the timer reads m:ss", () => {
  assert.equal(formatPosElapsed(0), "0:00");
  assert.equal(formatPosElapsed(7), "0:07");
  assert.equal(formatPosElapsed(150.9), "2:30");
  assert.equal(formatPosElapsed(725), "12:05");
  assert.equal(formatPosElapsed(-3), "0:00");
  assert.equal(formatPosElapsed(Number.NaN), "0:00");
});

test("a list never undoes a newer refresh in the cache", () => {
  const refreshed = payment({
    status: "paid",
    server_time: "2026-12-08T10:00:20.000Z",
  });
  const listed = payment({
    status: "pushed",
    server_time: "2026-12-08T10:00:15.000Z",
  });
  assert.equal(newerPosPayment(refreshed, listed), refreshed);
  assert.equal(newerPosPayment(listed, refreshed), refreshed);
  assert.equal(newerPosPayment(undefined, listed), listed);
  const same = payment({ status: "cancel_requested" });
  assert.equal(newerPosPayment(payment(), same), same);
});
