/*
 * What a payment link or QR code means for the cashier, from the fields CARE
 * and Razorpay report. The sheets switch views on these.
 */
import type {
  PaymentLinkStatus,
  PaymentRecordStatus,
} from "../types/payment_link.ts";
import type { QRCodeView } from "../types/qr-code.ts";

/**
 * - `open`: waiting for the patient.
 * - `partially_paid`: part of the amount is paid; the rest can still be.
 * - `paid`: paid in full and recorded.
 * - `closed`: expired, cancelled or replaced unpaid; it cannot be paid now.
 */
export type LinkState = "open" | "partially_paid" | "paid" | "closed";

export function linkState(status: PaymentRecordStatus): LinkState {
  switch (status) {
    case "created":
      return "open";
    case "partially_paid":
    case "paid":
      return status;
    default:
      return "closed";
  }
}

/**
 * Razorpay reports more paid on a link that CARE still has open than CARE has
 * recorded: the check could not settle it yet (e.g. the link's payments could
 * not be listed), and a later one will.
 */
export function linkPaymentUnrecorded(
  record: PaymentRecordStatus,
  gateway: PaymentLinkStatus | null | undefined
): boolean {
  if (gateway === "paid") {
    return record === "created" || record === "partially_paid";
  }
  return gateway === "partially_paid" && record === "created";
}

/**
 * - `active`: waiting to be scanned.
 * - `partially_paid`: money received but less than a fixed amount; open still.
 * - `paid`: closed with money received, or a fixed amount received in full.
 * - `confirming`: closed, and Razorpay counts a payment whose amount it has
 *   not reported yet.
 * - `closed`: closed with nothing received.
 */
export type QRState =
  | "active"
  | "partially_paid"
  | "paid"
  | "confirming"
  | "closed";

export function qrState(
  qr: Pick<
    QRCodeView,
    | "status"
    | "payment_amount"
    | "payments_amount_received"
    | "payments_count_received"
  >
): QRState {
  const received = qr.payments_amount_received ?? 0;
  if (received > 0) {
    if (qr.status === "closed") {
      return "paid";
    }
    return qr.payment_amount !== null && received >= qr.payment_amount
      ? "paid"
      : "partially_paid";
  }
  if (qr.status === "closed") {
    return (qr.payments_count_received ?? 0) > 0 ? "confirming" : "closed";
  }
  return "active";
}

/** How a create answered: 200 returns a record the invoice already had. */
export type CreateOrigin = "created" | "reused";

export const createOrigin = (status: number): CreateOrigin =>
  status === 200 ? "reused" : "created";
