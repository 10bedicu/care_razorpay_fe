import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { BalanceLineState } from "@/components/common/PaymentSuccessView";
import {
  applyInvoiceToCache,
  balanceInvoiceIfSettled,
  BalanceResult,
} from "@/lib/invoiceBalance";

/**
 * Marks the invoice balanced when the payment just seen settled it, for a
 * receipt on screen; mount it with the receipt.
 *
 * A balanced or closed invoice is put into the host's cache only once the
 * receipt has left (closed, Escape, Print, menu closed): the host drops the
 * plugin's menu, sheet included, as soon as it sees the invoice is no longer
 * issued. An invoice still due stays issued, so its cache is refreshed at once.
 */
export function useInvoiceBalance(facilityId: string, invoiceId: string) {
  const queryClient = useQueryClient();
  const [balance, setBalance] = useState<BalanceLineState>("balancing");
  const result = useRef<BalanceResult | null>(null);
  const run = useRef(0);
  const started = useRef(false);
  const mounted = useRef(false);
  const left = useRef(false);
  const applied = useRef(false);

  const applyIfLeft = useCallback(() => {
    const current = result.current;
    if (!left.current || applied.current || !current?.invoice) {
      return;
    }
    if (
      current.outcome === "balanced_now" ||
      current.outcome === "already_closed"
    ) {
      applied.current = true;
      void applyInvoiceToCache(queryClient, current.invoice);
    }
  }, [queryClient]);

  const start = useCallback(async () => {
    const attempt = ++run.current;
    result.current = null;
    setBalance("balancing");
    const outcome = await balanceInvoiceIfSettled(facilityId, invoiceId);
    if (attempt !== run.current) {
      return;
    }
    result.current = outcome;
    setBalance(outcome);
    if (outcome.outcome === "still_due" || outcome.outcome === "failed") {
      void queryClient.invalidateQueries({ queryKey: ["invoice", invoiceId] });
    }
    applyIfLeft();
  }, [facilityId, invoiceId, queryClient, applyIfLeft]);

  useEffect(() => {
    mounted.current = true;
    left.current = false;
    if (!started.current) {
      started.current = true;
      void start();
    }
    return () => {
      mounted.current = false;
      // StrictMode unmounts and remounts at once: only an unmount that lasts
      // to the next task is the receipt leaving.
      setTimeout(() => {
        if (!mounted.current) {
          left.current = true;
          applyIfLeft();
        }
      }, 0);
    };
  }, [start, applyIfLeft]);

  const retry = useCallback(() => void start(), [start]);

  return { balance, retry };
}
