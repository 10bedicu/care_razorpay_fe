/*
 * What was filled in the host's Collect payment form (care_fe
 * PaymentReconciliationSheet) when a Razorpay method was picked there. It is
 * read from that form's values, which are the host's: nothing about them is
 * taken for granted, and anything unreadable is left out.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import {
  ISSUER_TYPES,
  RECONCILIATION_TYPES,
  type RecordAs,
} from "../types/record_as.ts";
import { fixed2, toDecimal } from "./money.ts";

/** The longest note the backend takes. */
export const RECORD_NOTE_MAX = 2000;

/** The host's fields that are carried over: its form checks them first. */
export const CARRIED_FIELDS = [
  "reconciliation_type",
  "issuer_type",
  "location",
  "note",
];

export type CollectDraft = {
  recordAs: RecordAs;
  /** The form's amount, 2 decimals, when above zero: a POS payment starts from it. */
  amount?: string;
};

const oneOf = <T extends string>(options: readonly T[], value: unknown) =>
  options.find((option) => option === value);

export function collectDraftFromForm(values: unknown): CollectDraft {
  const form = (
    typeof values === "object" && values !== null ? values : {}
  ) as Record<string, unknown>;
  const recordAs: RecordAs = {};

  const type = oneOf(RECONCILIATION_TYPES, form.reconciliation_type);
  if (type) recordAs.reconciliation_type = type;
  const issuer = oneOf(ISSUER_TYPES, form.issuer_type);
  if (issuer) recordAs.issuer_type = issuer;
  if (typeof form.location === "string" && form.location.trim()) {
    recordAs.location = form.location.trim();
  }
  if (typeof form.note === "string") {
    const note = form.note.trim().slice(0, RECORD_NOTE_MAX).trimEnd();
    if (note) recordAs.note = note;
  }

  const amount = toDecimal(form.amount);
  return amount?.gt(0) ? { recordAs, amount: fixed2(amount) } : { recordAs };
}
