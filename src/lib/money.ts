/*
 * Rupee amounts. CARE sends money as decimal strings with six places; the
 * plugin shows and sends two.
 *
 * `decimal.js` is shared with the host, which sets its global precision and
 * rounding at start-up. Nothing here changes them: rounding is passed per call.
 */
import Decimal from "decimal.js";

import type { HostInvoice } from "../types/invoice.ts";

/** An amount as it arrives: a decimal string, a number or a Decimal. */
export type Amount = Decimal.Value | null | undefined;

type InvoiceTotals = Pick<
  HostInvoice,
  "total_gross" | "total_payments" | "total_credit_notes"
>;

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

/** `value` as a finite Decimal; `null` for "", ".", NaN, Infinity or text. */
export function toDecimal(value: unknown): Decimal | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  try {
    const decimal = new Decimal(value as Decimal.Value);
    return decimal.isFinite() ? decimal : null;
  } catch {
    return null;
  }
}

/** Two decimal places, half up: "1180.000000" → "1180.00". "" when not a number. */
export function fixed2(value: Amount): string {
  const decimal = toDecimal(value);
  if (!decimal) {
    return "";
  }
  const fixed = decimal.toFixed(2, Decimal.ROUND_HALF_UP);
  return fixed === "-0.00" ? "0.00" : fixed;
}

/** As the host shows money: "₹1,23,456.50". `fallback` when not a number. */
export function formatINR(value: Amount, fallback = "-"): string {
  const amount = fixed2(value);
  return amount ? inr.format(Number(amount)) : fallback;
}

/**
 * What is left to pay on the invoice, as the plug computes it: the total, less
 * payments, plus credit notes (refunds). Two decimals; "" when unreadable.
 */
export function amountDue(invoice: InvoiceTotals): string {
  const gross = toDecimal(invoice.total_gross);
  const paid = toDecimal(invoice.total_payments);
  const credited = toDecimal(invoice.total_credit_notes);
  if (!gross || !paid || !credited) {
    return "";
  }
  return fixed2(gross.minus(paid).plus(credited));
}

/**
 * How much payments, less credit notes, exceed the invoice total, e.g. a QR
 * code paid after cash was taken. Two decimals; "" when not overpaid or
 * unreadable.
 */
export function amountOverpaid(invoice: InvoiceTotals): string {
  const due = toDecimal(amountDue(invoice));
  return due?.lt(0) ? fixed2(due.neg()) : "";
}

/** Paid on the invoice so far, less credit notes. Two decimals; "" when unreadable. */
export function amountPaid(
  invoice: Pick<HostInvoice, "total_payments" | "total_credit_notes">
): string {
  const paid = toDecimal(invoice.total_payments);
  const credited = toDecimal(invoice.total_credit_notes);
  if (!paid || !credited) {
    return "";
  }
  return fixed2(paid.minus(credited));
}

/** Whether an amount is above zero; false when unreadable. */
export const isPositive = (value: Amount) => !!toDecimal(value)?.gt(0);

/**
 * Payments less credit notes equal the invoice total exactly: the host's test
 * before it balances an invoice (PaymentReconciliationSheet auto-balance).
 * Unreadable totals are never fully paid.
 */
export function isFullyPaid(invoice: InvoiceTotals): boolean {
  const gross = toDecimal(invoice.total_gross);
  const paid = toDecimal(invoice.total_payments);
  const credited = toDecimal(invoice.total_credit_notes);
  if (!gross || !paid || !credited) {
    return false;
  }
  return paid.minus(credited).equals(gross);
}

/** What a money field accepts while typing: digits and at most two decimals. */
export const AMOUNT_INPUT_PATTERN = /^\d*\.?\d{0,2}$/;

export const isAmountInput = (value: string) =>
  AMOUNT_INPUT_PATTERN.test(value);

/** A typed amount; `null` while it is empty, partial (".") or not allowed. */
export function parseAmount(value: string): Decimal | null {
  return isAmountInput(value) ? toDecimal(value) : null;
}

/**
 * Pasted text as a typed amount: "₹1,23,456.50", "Rs. 500" and "INR 500"
 * lose the currency, separators and spaces, and zeros past the second
 * decimal ("1180.000000") are dropped. Anything else is left as it is, for
 * the input to refuse rather than round.
 */
export function sanitizeAmountPaste(text: string): string {
  return text
    .replace(/[\s,₹]/g, "")
    .replace(/^(?:rs\.?|inr)/i, "")
    .replace(/^(\d*\.\d{2})0+$/, "$1");
}
