/*
 * The collect sheet's rules that do not need React: the amount the form may
 * send, the terminal and mode it starts on, which refusals resume a payment
 * instead of showing an error, and what each ending of a payment offers next.
 * The server decides every status; these only read the record.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import { fixed2, parseAmount, toDecimal } from "../money.ts";
import type {
  PosMode,
  PosPayment,
  PosTerminal,
} from "../../types/pos.ts";
import type { PosErrorInfo } from "./errors.ts";
import { isPosActive, isPosFinal, posOutcome } from "./status.ts";

// --- amount -----------------------------------------------------------------

/** Why a typed amount cannot be sent: empty, not above zero, or above what is due. */
export type PosAmountProblem = "required" | "min" | "max";

/**
 * Checks a typed amount against the invoice's outstanding (the server's
 * `outstanding`). An unreadable outstanding sets no upper limit: the server
 * checks again and answers `amount_exceeds_outstanding`.
 */
export function posAmountProblem(
  value: string,
  outstanding: string
): PosAmountProblem | null {
  const amount = parseAmount(value.trim());
  if (!amount) return "required";
  if (amount.lte(0)) return "min";
  const limit = toDecimal(outstanding);
  if (limit && amount.gt(limit)) return "max";
  return null;
}

/**
 * What stays due once `value` is collected, as 2 decimals, when it is a part
 * of the outstanding (above zero, below the outstanding); otherwise null.
 */
export function posRemainingDue(
  value: string,
  outstanding: string
): string | null {
  const amount = parseAmount(value.trim());
  const limit = toDecimal(outstanding);
  if (!amount || !limit || amount.lte(0) || amount.gte(limit)) return null;
  return fixed2(limit.minus(amount));
}

/** Whether the typed amount is the whole outstanding ("Use full amount" is then hidden). */
export function posIsFullAmount(value: string, outstanding: string): boolean {
  const amount = parseAmount(value.trim());
  const limit = toDecimal(outstanding);
  return !!amount && !!limit && amount.equals(limit);
}

/** Whether there is anything left to collect; false when unreadable. */
export const posHasOutstanding = (outstanding: string | null | undefined) =>
  !!toDecimal(outstanding)?.gt(0);

// --- terminal and mode ------------------------------------------------------------

/**
 * The terminals a cashier may pick, in the server's order (by name). Those
 * who also manage terminals get inactive ones in the list; they are left out.
 */
export function posCollectTerminals<T extends Pick<PosTerminal, "is_active">>(
  terminals: readonly T[] | undefined
): T[] {
  return (terminals ?? []).filter((terminal) => terminal.is_active);
}

/**
 * The mode to send for a terminal: `current` when the terminal takes it, else
 * the terminal's first (its default: "ALL" for an Android POS, "UPI" for a
 * soundbox).
 */
export function posModeFor(
  terminal: Pick<PosTerminal, "modes"> | undefined,
  current?: PosMode | null
): PosMode {
  const modes = terminal?.modes ?? [];
  if (current && modes.includes(current)) return current;
  return modes[0] ?? "ALL";
}

// --- refusals that resume a payment --------------------------------------------------

/** 409s that embed the payment holding the invoice or the terminal. */
const RESUMABLE_CODES = ["terminal_busy", "invoice_busy", "unrecorded_payment"];

/**
 * The payment to show instead of an error after a refused create: the one
 * the 409 embeds, when it is for this invoice (it is already on its way, or
 * it is the earlier payment that is not recorded yet). Null otherwise, for
 * example a terminal busy with another invoice.
 */
export function posResumeId(
  info: Pick<PosErrorInfo, "code" | "status" | "payment">,
  invoiceId: string
): string | null {
  const { payment } = info;
  return info.status === 409 &&
    RESUMABLE_CODES.includes(info.code) &&
    payment?.invoice_id === invoiceId
    ? payment.id
    : null;
}

/**
 * The invoice's latest payment when it may have taken money that CARE could
 * not confirm: opening the sheet shows it instead of the form, so a new
 * request goes through its "the terminal shows no payment" confirmation.
 * Null otherwise, and for `settlement_failed` (the server blocks a new
 * payment then, and the form says why).
 */
export function posUnconfirmedLatestId(
  latest: Pick<PosPayment, "id" | "status" | "error_code" | "cancel_source"> | undefined
): string | null {
  return latest &&
    posOutcome(latest) === "unconfirmed" &&
    latest.error_code !== "settlement_failed"
    ? latest.id
    : null;
}

/**
 * The record to keep when a refresh answers: the cached one when the server
 * rendered it later (a list or a cancel answered first), or when it has
 * ended and the answer has not (no payment goes back to waiting). The answer
 * otherwise, a tie included.
 */
export function posLatestRecord<
  T extends Pick<PosPayment, "status" | "server_time">,
>(cached: T | undefined, answer: T): T {
  if (!cached) return answer;
  if (isPosFinal(cached.status) && !isPosFinal(answer.status)) return cached;
  return Date.parse(cached.server_time) > Date.parse(answer.server_time)
    ? cached
    : answer;
}

// --- what an ending offers -------------------------------------------------------------

/**
 * A push the vendor never answered with a request id (`pushed_at` is set
 * only with one): CARE cannot ask about it or cancel it, so it can never
 * learn whether the patient paid.
 */
export function posUncheckable(
  payment: Pick<PosPayment, "status" | "error_code" | "pushed_at">
): boolean {
  return (
    payment.status !== "paid" &&
    payment.error_code === "push_unconfirmed" &&
    !payment.pushed_at
  );
}

export type PosResultActions = {
  /** A new request with the same amount, terminal and mode (prefilled form). */
  tryAgain: boolean;
  /** A new request, only once the cashier confirms the terminal shows no payment. */
  startNew: boolean;
  /** Ask CARE again now (it keeps checking by itself). */
  checkAgain: boolean;
  /** Withdraw the request from the terminal. */
  cancel: boolean;
};

const NONE: PosResultActions = {
  tryAgain: false,
  startNew: false,
  checkAgain: false,
  cancel: false,
};

/**
 * What the result view offers besides Close:
 * - failed, cancelled, expired: "Try again" (nothing was taken);
 * - unconfirmed: never a plain retry. "Check again", unless CARE cannot
 *   check it (posUncheckable); "Cancel request" when the server allows it;
 *   "Start a new request" behind a confirmation, and only once the payment
 *   no longer holds the invoice and it is not one the terminal reported paid
 *   (`settlement_failed`: the server refuses a new one until it is recorded).
 * - paid and waiting: nothing here (the paid view has its own footer).
 */
export function posResultActions(
  payment: Pick<
    PosPayment,
    "status" | "error_code" | "cancel_source" | "can_cancel" | "pushed_at"
  >
): PosResultActions {
  switch (posOutcome(payment)) {
    case "failed":
    case "cancelled":
    case "expired":
      return { ...NONE, tryAgain: true };
    case "unconfirmed":
      return {
        tryAgain: false,
        startNew:
          !isPosActive(payment.status) &&
          payment.error_code !== "settlement_failed",
        checkAgain: !posUncheckable(payment),
        cancel: payment.can_cancel,
      };
    default:
      return NONE;
  }
}

/**
 * Whether closing the sheet on this payment lets the next opening start at
 * the form. A payment still waiting stays pinned (it resumes), and so does an
 * unconfirmed one: a new request must go through its confirmation.
 */
export function posCloseClearsPin(
  payment: Pick<PosPayment, "status" | "error_code" | "cancel_source">
): boolean {
  const outcome = posOutcome(payment);
  return outcome !== null && outcome !== "unconfirmed";
}

/** The form's values: what "Try again" prefills. */
export type PosDraft = {
  /** 2 decimals. */
  amount: string;
  terminal: string;
  mode: PosMode;
};

/**
 * The form values to try a payment again: its terminal and mode, and its
 * amount, capped at what is due now (a part may have been paid meanwhile).
 */
export function posRetryDraft(
  payment: Pick<PosPayment, "amount" | "mode" | "terminal">,
  outstanding: string
): PosDraft {
  const amount = toDecimal(payment.amount);
  const limit = toDecimal(outstanding);
  const value = amount && limit && amount.gt(limit) ? limit : (amount ?? limit);
  return {
    amount: fixed2(value),
    terminal: payment.terminal.id,
    mode: payment.mode,
  };
}

/**
 * The amount a form opened from the host's Collect payment form starts with:
 * the amount typed there, capped at what is due. `undefined` when that is
 * not an amount above zero: the form then starts from what is due.
 */
export function posCarriedAmount(
  carried: string | undefined,
  outstanding: string
): string | undefined {
  const amount = toDecimal(carried);
  const limit = toDecimal(outstanding);
  if (!amount?.gt(0) || !limit?.gt(0)) return undefined;
  return fixed2(amount.gt(limit) ? limit : amount);
}
