/*
 * What a POS payment record means: whether it is still waiting, how it
 * ended, how far it got on the terminal, how often to poll it and how long it
 * has been waiting. Pure functions of the record; the server decides every
 * status, and a payment is paid only when the server says `paid`.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import type {
  PosPayment,
  PosPaymentErrorCode,
  PosPaymentStatus,
  PosVendorStage,
} from "../../types/pos.ts";

/** Hold the terminal and the invoice (the server's ACTIVE). */
export const POS_ACTIVE_STATUSES: readonly PosPaymentStatus[] = [
  "initiating",
  "pushed",
  "cancel_requested",
  "unknown",
];

/** Nothing changes these but a late payment the server records itself. */
export const POS_FINAL_STATUSES: readonly PosPaymentStatus[] = [
  "paid",
  "failed",
  "cancelled",
  "expired",
];

/**
 * Codes saying money may have been taken that CARE cannot confirm or has not
 * recorded: the terminal decides, and the cashier must not collect again.
 */
export const POS_UNCONFIRMED_CODES: readonly PosPaymentErrorCode[] = [
  "push_unconfirmed",
  "expired_unconfirmed",
  "settlement_failed",
  "settlement_conflict",
];

export const isPosActive = (status: PosPaymentStatus) =>
  POS_ACTIVE_STATUSES.includes(status);

export const isPosFinal = (status: PosPaymentStatus) =>
  POS_FINAL_STATUSES.includes(status);

/**
 * How a payment ended, for the result view:
 * - `paid`: the server recorded it.
 * - `unconfirmed`: status `unknown`, or an unpaid row whose `error_code`
 *   is in POS_UNCONFIRMED_CODES, whatever its status. Never offer a plain
 *   retry: the customer may have paid. The exception is a `cancelled` row
 *   still marked `push_unconfirmed`: only the vendor's own answer about the
 *   request closes a row as cancelled, so the push did reach it.
 * - `cancelled`: withdrawn from CARE or on the terminal.
 * - `expired`: ran out of time, including the server's cancel at
 *   `timeout_at` (`cancel_source` "timeout").
 * - `failed`: refused by the vendor or declined on the terminal.
 */
export type PosOutcome =
  "paid" | "failed" | "cancelled" | "expired" | "unconfirmed";

/** What the collect sheet shows for a payment: `waiting`, or how it ended. */
export type PosView = "waiting" | PosOutcome;

type OutcomeFields = Pick<PosPayment, "status" | "error_code"> &
  Partial<Pick<PosPayment, "cancel_source">>;

/** How the payment ended, or null while it is still waiting. */
export function posOutcome(payment: OutcomeFields): PosOutcome | null {
  const { status, error_code } = payment;
  if (status === "paid") return "paid";
  // the vendor said the request was cancelled; the server leaves the
  // push's code on the row
  const vendorCancelled =
    status === "cancelled" && error_code === "push_unconfirmed";
  if (
    status === "unknown" ||
    (!vendorCancelled && POS_UNCONFIRMED_CODES.includes(error_code))
  ) {
    return "unconfirmed";
  }
  switch (status) {
    case "failed":
      return "failed";
    case "expired":
      return "expired";
    case "cancelled":
      return payment.cancel_source === "timeout" ? "expired" : "cancelled";
    default:
      // initiating, pushed, cancel_requested
      return null;
  }
}

export function posView(payment: OutcomeFields): PosView {
  return posOutcome(payment) ?? "waiting";
}

// --- the stepper ----------------------------------------------------------------

/** The waiting view's steps: request sent → shown on the terminal → payment. */
export const POS_STEPS = ["sent", "terminal", "payment"] as const;
export type PosStep = (typeof POS_STEPS)[number];
export type PosStepState = "done" | "active" | "pending";

export type PosProgress = {
  /** Index in POS_STEPS of the step in progress; 3 once every step is done. */
  current: 0 | 1 | 2 | 3;
  /**
   * What the payment step is waiting for: the customer (the terminal shows
   * the request) or the server (the terminal says it is done). Null before.
   */
  stage: "waiting_customer" | "confirming" | null;
  /** A cancel was asked for and the terminal has not answered it yet. */
  cancelling: boolean;
};

type ProgressFields = Pick<PosPayment, "status" | "vendor_stage"> &
  Partial<Pick<PosPayment, "pushed_at">>;

const STAGE_STEP: Record<PosVendorStage, PosProgress["current"]> = {
  queued: 1,
  sent: 1,
  received: 2,
  done: 2,
};

/**
 * How far the request got, from the status and the vendor's stage:
 *
 * | status / vendor_stage                    | sent   | terminal | payment |
 * | initiating                               | active |          |         |
 * | pushed / null, queued, sent              | done   | active   |         |
 * | pushed / received                        | done   | done     | active (waiting_customer) |
 * | pushed / done                            | done   | done     | active (confirming) |
 * | paid                                     | done   | done     | done    |
 *
 * `cancel_requested` stays where the stage put it, with `cancelling`. An
 * `unknown` row or a closed one without a stage counts as sent only when it
 * has `pushed_at` (the push was answered).
 */
export function posProgress(payment: ProgressFields): PosProgress {
  const { status, vendor_stage } = payment;
  const cancelling = status === "cancel_requested";
  if (status === "paid") return { current: 3, stage: null, cancelling };
  if (status === "initiating") return { current: 0, stage: null, cancelling };

  let current: PosProgress["current"];
  if (vendor_stage) {
    current = STAGE_STEP[vendor_stage] ?? 1;
  } else if (status === "pushed" || status === "cancel_requested") {
    current = 1;
  } else {
    current = payment.pushed_at ? 1 : 0;
  }
  const stage =
    current !== 2
      ? null
      : vendor_stage === "done"
        ? "confirming"
        : "waiting_customer";
  return { current, stage, cancelling };
}

/** The state of step `index` (0-2) when `current` is in progress. */
export function posStepState(
  index: number,
  current: PosProgress["current"]
): PosStepState {
  if (index < current) return "done";
  return index === current ? "active" : "pending";
}

// --- polling ---------------------------------------------------------------------

/** While waiting on a terminal the vendor is answering for. */
export const POS_POLL_FAST_MS = 3_000;
/** While the vendor is not answering, the outcome is unknown, or the last poll failed. */
export const POS_POLL_SLOW_MS = 12_000;
/**
 * No row stays active this long (the server's hard cap ends a hold after
 * 10 minutes); a guard against polling forever.
 */
export const POS_POLL_MAX_AGE_MS = 15 * 60_000;

const ms = (iso: string | null | undefined) =>
  iso ? Date.parse(iso) : Number.NaN;

/**
 * react-query `refetchInterval` for `refresh` of one payment: pass the
 * query's last data and the status of its last error.
 *
 * - false after 403 or 404, for a final status, and past
 *   POS_POLL_MAX_AGE_MS (server time since `created_date`);
 * - POS_POLL_SLOW_MS when the status is `unknown`, the vendor is not
 *   reachable, or the last poll failed, a 401 included (the host refreshes
 *   the session token, so a later poll gets through);
 * - POS_POLL_FAST_MS otherwise, including before the first answer.
 */
export function posPollInterval(
  payment: PosPayment | undefined,
  errorStatus?: number | null
): number | false {
  if (errorStatus === 403 || errorStatus === 404) {
    return false;
  }
  const failed = errorStatus !== undefined && errorStatus !== null;
  if (!payment) return failed ? POS_POLL_SLOW_MS : POS_POLL_FAST_MS;
  if (isPosFinal(payment.status)) return false;
  const age = ms(payment.server_time) - ms(payment.created_date);
  if (age > POS_POLL_MAX_AGE_MS) return false;
  if (payment.status === "unknown" || !payment.vendor_reachable || failed) {
    return POS_POLL_SLOW_MS;
  }
  return POS_POLL_FAST_MS;
}

/**
 * The later of two renderings of one payment, by `server_time`, for seeding
 * the payment's cache entry from a list without undoing a newer refresh:
 * `setQueryData(posQueryKeys.payment(p.id), (old) => newerPosPayment(old, p))`.
 * A tie or an unreadable time takes `incoming`.
 */
export function newerPosPayment(
  current: PosPayment | undefined,
  incoming: PosPayment
): PosPayment {
  if (!current) return incoming;
  return ms(current.server_time) > ms(incoming.server_time)
    ? current
    : incoming;
}

// --- time ------------------------------------------------------------------------

type ClockFields = Pick<PosPayment, "server_time" | "created_date"> &
  Partial<Pick<PosPayment, "pushed_at" | "timeout_at">>;

/**
 * Seconds the payment has been waiting, on the server's clock: from
 * `pushed_at` (else `created_date`) to `server_time`, plus the time since
 * the record arrived (`receivedAt`, for example the query's
 * `dataUpdatedAt`) so a timer ticks between polls. Never negative; 0 when a
 * date is unreadable.
 */
export function posElapsedSeconds(
  payment: ClockFields,
  { now = Date.now(), receivedAt }: { now?: number; receivedAt?: number } = {}
): number {
  const start = ms(payment.pushed_at ?? payment.created_date);
  const server = ms(payment.server_time);
  if (Number.isNaN(start) || Number.isNaN(server)) return 0;
  const since =
    receivedAt === undefined || Number.isNaN(receivedAt)
      ? 0
      : Math.max(0, now - receivedAt);
  return Math.max(0, Math.floor((server - start + since) / 1000));
}

/** Seconds between `pushed_at` and `timeout_at`, or null before the push. */
export function posTimeoutWindowSeconds(payment: ClockFields): number | null {
  const window = (ms(payment.timeout_at) - ms(payment.pushed_at)) / 1000;
  return Number.isFinite(window) && window > 0 ? window : null;
}

/** "Taking longer than usual" from this share of the timeout window on. */
export const POS_TAKING_LONG_RATIO = 0.6;

/** Whether a waiting payment has used POS_TAKING_LONG_RATIO of its window. */
export function isPosTakingLong(
  payment: ClockFields,
  elapsedSeconds: number
): boolean {
  const window = posTimeoutWindowSeconds(payment);
  return window !== null && elapsedSeconds >= window * POS_TAKING_LONG_RATIO;
}

/** `m:ss` for a timer ("0:07", "2:30", "12:05"). */
export function formatPosElapsed(seconds: number): string {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, "0")}`;
}
