/*
 * Marks an invoice balanced once a payment has settled it, as the host's
 * payment sheet does after it records a payment
 * (care_fe PaymentReconciliationSheet.tsx, auto-balance). The plug never
 * balances on the server, so the plugin does it after a payment it has seen.
 *
 * Call it as a plain async function, never from useMutation: the host's
 * mutation cache toasts, and a toast click closes the menu the plugin sheets
 * live in.
 */
import type { QueryClient } from "@tanstack/react-query";

import { APIError, request } from "../apis/request.ts";
import type { HostInvoice } from "../types/invoice.ts";
import { isFullyPaid } from "./money.ts";

/**
 * - `balanced_now`: this call marked the invoice balanced.
 * - `already_closed`: the invoice is no longer issued (balanced by someone
 *   else, ABDM's auto-balance, or cancelled); read `invoice.status`.
 * - `still_due`: issued, but a refund or not fully paid.
 * - `failed`: the invoice could not be read or balanced; see `error`.
 */
export type BalanceOutcome =
  | "balanced_now"
  | "already_closed"
  | "still_due"
  | "failed";

export type BalanceResult = {
  outcome: BalanceOutcome;
  /** The invoice as the server last returned it; missing only when it never could be read. */
  invoice?: HostInvoice;
  /** Why it `failed`: usually an `APIError` with the server's message. */
  error?: unknown;
};

export type InvoiceSettlement = "already_closed" | "still_due" | "settled";

/** The PUT takes the account's row lock (423 while it is held); waits between retries. */
export const BALANCE_RETRY_DELAYS_MS: readonly number[] = [500, 1000, 2000];

/** Whether the invoice is still open, still owes money, or is ready to be balanced. */
export function invoiceSettlement(invoice: HostInvoice): InvoiceSettlement {
  if (invoice.status !== "issued") {
    return "already_closed";
  }
  if (invoice.is_refund || !isFullyPaid(invoice)) {
    return "still_due";
  }
  return "settled";
}

const invoicePath = (facilityId: string, invoiceId: string) =>
  `/api/v1/facility/${facilityId}/invoice/${invoiceId}/`;

const getInvoice = (facilityId: string, invoiceId: string) =>
  request<HostInvoice>(invoicePath(facilityId, invoiceId));

// The body the host sends to mark an invoice balanced.
const putBalanced = (facilityId: string, invoice: HostInvoice) =>
  request<HostInvoice>(invoicePath(facilityId, invoice.id), {
    method: "PUT",
    body: JSON.stringify({
      status: "balanced",
      payment_terms: invoice.payment_terms,
      note: invoice.note,
      account: invoice.account.id,
      charge_items: invoice.charge_items.map((item) => item.id),
    }),
  });

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function balance(
  facilityId: string,
  invoiceId: string,
  retryDelaysMs: readonly number[]
): Promise<BalanceResult> {
  let invoice: HostInvoice;
  try {
    invoice = await getInvoice(facilityId, invoiceId);
  } catch (error) {
    return { outcome: "failed", error };
  }

  const settlement = invoiceSettlement(invoice);
  if (settlement !== "settled") {
    return { outcome: settlement, invoice };
  }

  let error: unknown;
  for (let attempt = 0; ; attempt += 1) {
    try {
      const balanced = await putBalanced(facilityId, invoice);
      return { outcome: "balanced_now", invoice: balanced };
    } catch (thrown) {
      error = thrown;
      const locked = thrown instanceof APIError && thrown.status === 423;
      if (!locked || attempt >= retryDelaysMs.length) {
        break;
      }
      await sleep(retryDelaysMs[attempt]);
    }
  }

  // Someone may have closed the invoice first, or the PUT went through and
  // only its answer was lost: look again before calling it a failure.
  try {
    const current = await getInvoice(facilityId, invoiceId);
    const after = invoiceSettlement(current);
    return after === "settled"
      ? { outcome: "failed", invoice: current, error }
      : { outcome: after, invoice: current };
  } catch {
    return { outcome: "failed", invoice, error };
  }
}

/**
 * Reads the invoice and, if it is issued, not a refund and fully paid, marks
 * it balanced. Retries the PUT on 423 after 500, 1000 and 2000 ms. Never
 * throws and never toasts.
 *
 * A balanced invoice unmounts the plugin's slot once the host sees it, so
 * pass the result to `applyInvoiceToCache` only when the success view leaves.
 */
export async function balanceInvoiceIfSettled(
  facilityId: string,
  invoiceId: string,
  options: { retryDelaysMs?: readonly number[] } = {}
): Promise<BalanceResult> {
  try {
    return await balance(
      facilityId,
      invoiceId,
      options.retryDelaysMs ?? BALANCE_RETRY_DELAYS_MS
    );
  } catch (error) {
    // an answer of an unexpected shape
    return { outcome: "failed", error };
  }
}

/**
 * Puts the server's invoice into the host's invoice queries, as the host does
 * after balancing, and refreshes what depends on the invoice's status. Never
 * throws.
 */
export async function applyInvoiceToCache(
  queryClient: QueryClient,
  invoice: HostInvoice
): Promise<void> {
  try {
    // A refetch started before balancing may still carry the issued status,
    // and cancelling it reverts its query: wait for that before writing.
    await queryClient.cancelQueries({
      queryKey: ["invoice"],
      predicate: (query) => query.queryKey.includes(invoice.id),
    });
    queryClient.setQueriesData<HostInvoice>(
      { queryKey: ["invoice"] },
      (cached) => (cached?.id === invoice.id ? invoice : cached)
    );
    void queryClient.invalidateQueries({ queryKey: ["accounts"] });
    void queryClient.invalidateQueries({ queryKey: ["medication_dispense"] });
  } catch {
    // the cache belongs to the host; the next refetch corrects it
  }
}
