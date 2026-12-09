import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { usePosConfig } from "@/hooks/usePosConfig";
import {
  PosDraft,
  posCloseClearsPin,
  posLatestRecord,
  posResumeId,
  posRetryDraft,
  posUnconfirmedLatestId,
} from "@/lib/pos/collect";
import { posAccess } from "@/lib/pos/config";
import { describePosError } from "@/lib/pos/errors";
import { rememberLastTerminal } from "@/lib/pos/lastTerminal";
import {
  isPosActive,
  isPosFinal,
  posPollInterval,
  PosView,
  posView,
} from "@/lib/pos/status";
import {
  PAYMENT_LINKS_QUERY_KEY,
  posQueryKeys,
  QR_CODES_QUERY_KEY,
} from "@/lib/queryKeys";
import { PaymentRecord } from "@/types/payment_link";
import {
  PosPayment,
  PosPaymentCreate,
  PosPaymentList,
  PosPaymentStatus,
  PosTerminalList,
} from "@/types/pos";
import { QRCodeRecord } from "@/types/qr-code";

/** Payments of the invoice the form lists (the server's default). */
export const POS_RECENT_LIMIT = 5;
/** The list and the terminals' `busy` are refreshed this often while the form shows. */
export const POS_FORM_REFRESH_MS = 10_000;
/**
 * A payment record younger than this is not asked for again on mount or
 * focus; the poll interval is what keeps it current.
 */
const POS_FRESH_MS = 2_000;

/** What the sheet shows: the form, a payment (waiting or how it ended), or its load state. */
export type PosSheetView = "form" | "loading" | "error" | PosView;

/**
 * A create as the form sends it: the request body, and the name of the
 * terminal it was sent to (a refusal about that terminal names it once the
 * form has moved on to another one). Only `body` goes to the server.
 */
export type PosCreateRequest = {
  body: PosPaymentCreate;
  terminalName: string;
};

/**
 * Keeps a payment record in the cache unless the cache holds a newer one
 * (by the server's clock): a list answered before a refresh must not undo
 * it. An equal rendering is left alone too, so the time it arrived, which
 * the waiting timer counts from, does not move. A payment that ended is
 * never put back to waiting: a list read as it ended can be a step behind.
 */
export function seedPosPayment(
  queryClient: QueryClient,
  incoming: PosPayment,
  { fromList = false }: { fromList?: boolean } = {}
) {
  const key = posQueryKeys.payment(incoming.id);
  const current = queryClient.getQueryData<PosPayment>(key);
  if (
    current &&
    (!(Date.parse(incoming.server_time) > Date.parse(current.server_time)) ||
      (isPosFinal(current.status) && !isPosFinal(incoming.status)))
  ) {
    return;
  }
  // a payment being polled is kept current by its own refresh; a list only
  // tells it that it ended
  if (
    fromList &&
    current &&
    !isPosFinal(incoming.status) &&
    (queryClient.getQueryCache().find({ queryKey: key, exact: true })
      ?.getObserversCount() ?? 0) > 0
  ) {
    return;
  }
  queryClient.setQueryData(key, incoming);
}

type UsePosCollectOptions = {
  facilityId: string;
  invoiceId: string;
  /** Whether the collect sheet is open. */
  open: boolean;
};

/**
 * Every query, mutation and derived state of POS collection for one invoice.
 * Mount it with the invoice's menu row: a payment in progress is followed
 * (polled) while the menu is open, whether or not the sheet is.
 *
 * - `viewedId` pins the payment the sheet shows. It is set when a payment is
 *   created or resumed, and cleared only by the user (Try again, Collect
 *   another payment, Start a new request, Back to the form, or closing the
 *   sheet on an ending other than an unconfirmed one), so an ended payment
 *   still shows its result.
 * - Opening the sheet resumes the invoice's active payment, else its latest
 *   one when that is unconfirmed (posUnconfirmedLatestId): the pin is lost
 *   with the menu, and a new request must still go through its confirmation.
 * - The pinned payment, else the invoice's active one, is polled with POST
 *   refresh: every 3 s while it waits, every 12 s while the vendor does not
 *   answer, the outcome is unknown or the last poll failed (a 401 included),
 *   not in a hidden tab, never two at once, and not after a final status or
 *   a 403/404 (`pollStopped`: the waiting view says so).
 */
export function usePosCollect({
  facilityId,
  invoiceId,
  open,
}: UsePosCollectOptions) {
  const queryClient = useQueryClient();
  const configQuery = usePosConfig(facilityId);
  const access = posAccess({
    data: configQuery.data,
    error: configQuery.error,
  });
  const ready = access.canCollect && !!invoiceId;

  const [viewedId, setViewedId] = useState<string | null>(null);
  // the payment the user left with "Back to the form": not resumed again
  // while the sheet stays open
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PosDraft | null>(null);
  const [pollFailures, setPollFailures] = useState(0);
  const [checking, setChecking] = useState(false);
  const formVisible = open && viewedId === null;

  const listKey = posQueryKeys.payments(invoiceId, POS_RECENT_LIMIT);
  const list = useQuery<PosPaymentList, APIError>({
    queryKey: listKey,
    queryFn: async () => {
      const data = await apis.pos.payments.list(invoiceId, POS_RECENT_LIMIT);
      for (const payment of data.results) {
        seedPosPayment(queryClient, payment, { fromList: true });
      }
      return data;
    },
    enabled: ready,
    refetchInterval: formVisible ? POS_FORM_REFRESH_MS : false,
    staleTime: POS_FRESH_MS,
    retry: false,
    networkMode: "always",
  });

  const terminals = useQuery<PosTerminalList, APIError>({
    queryKey: posQueryKeys.terminals(facilityId),
    queryFn: () => apis.pos.terminals.list(facilityId),
    enabled: ready && open,
    refetchInterval: formVisible ? POS_FORM_REFRESH_MS : false,
    retry: false,
    networkMode: "always",
  });

  const activeId = list.data?.active_payment_id ?? null;
  const pollId = viewedId ?? activeId;

  const payment = useQuery<PosPayment, APIError>({
    queryKey: posQueryKeys.payment(pollId ?? ""),
    queryFn: async ({ queryKey }) => {
      const id = String(queryKey[3]);
      try {
        const data = await apis.pos.payments.refresh(id);
        setPollFailures(0);
        // a list or a cancel answered while this was on its way may hold a
        // later rendering: an answer read before it must not undo it
        return posLatestRecord(
          queryClient.getQueryData<PosPayment>(posQueryKeys.payment(id)),
          data
        );
      } catch (error) {
        setPollFailures((count) => count + 1);
        throw error;
      }
    },
    // a final payment is not asked about again unless the user asks
    enabled: (query) =>
      ready &&
      pollId !== null &&
      !(query.state.data && isPosFinal(query.state.data.status)),
    refetchInterval: (query) =>
      posPollInterval(query.state.data, query.state.error?.status),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    staleTime: POS_FRESH_MS,
    retry: false,
    networkMode: "always",
  });

  const invalidateLists = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: posQueryKeys.payments(invoiceId),
    });
    void queryClient.invalidateQueries({
      queryKey: posQueryKeys.terminals(facilityId),
    });
  }, [queryClient, invoiceId, facilityId]);

  // opening the sheet shows what is due now, not when the menu opened
  useEffect(() => {
    if (open && ready) {
      void queryClient.refetchQueries(
        { queryKey: posQueryKeys.payments(invoiceId), stale: true },
        { cancelRefetch: false }
      );
    }
  }, [open, ready, invoiceId, queryClient]);

  useEffect(() => {
    setPollFailures(0);
  }, [pollId]);

  // A payment that ended changes the list (what is due, the active one) and
  // frees its terminal. Steps while it waits change neither.
  const followed = payment.data;
  const lastSeen = useRef<{ id: string; status: PosPaymentStatus } | null>(
    null
  );
  useEffect(() => {
    if (!followed) return;
    const previous = lastSeen.current;
    lastSeen.current = { id: followed.id, status: followed.status };
    if (
      previous?.id === followed.id &&
      previous.status !== followed.status &&
      isPosFinal(followed.status)
    ) {
      invalidateLists();
    }
  }, [followed, invalidateLists]);

  // Opening the sheet while the invoice has a payment in progress resumes it,
  // whoever started it and wherever. It shows at once (no flash of the form)
  // and is pinned by the effect, so its ending stays on screen. With none in
  // progress, a latest payment that may have taken money is shown the same
  // way: the pin that kept it on screen is gone once the menu closed.
  const cachedPayment = (id: string) =>
    queryClient.getQueryData<PosPayment>(posQueryKeys.payment(id));
  const activeEnded = (() => {
    if (!activeId) return false;
    const cached = cachedPayment(activeId);
    return !!cached && isPosFinal(cached.status);
  })();
  const latest = list.data?.results[0];
  const unconfirmedId = posUnconfirmedLatestId(
    latest && (cachedPayment(latest.id) ?? latest)
  );
  const resumable =
    activeId !== null && !activeEnded ? activeId : unconfirmedId;
  const resumeId =
    open &&
    viewedId === null &&
    resumable !== null &&
    resumable !== dismissedId
      ? resumable
      : null;
  useEffect(() => {
    if (resumeId) setViewedId(resumeId);
  }, [resumeId]);
  const shownId = viewedId ?? resumeId;

  // the invoice's other open requests, for the form's warning; the same
  // queries as the link and QR sheets' lists, so they share the cache
  const links = useQuery<{ count: number; results: PaymentRecord[] }, APIError>(
    {
      queryKey: [PAYMENT_LINKS_QUERY_KEY, invoiceId],
      queryFn: () =>
        apis.payment_links.list(invoiceId, "created,partially_paid"),
      enabled: ready && open && shownId === null,
      retry: false,
    }
  );
  const qrCodes = useQuery<{ count: number; results: QRCodeRecord[] }, APIError>(
    {
      queryKey: [QR_CODES_QUERY_KEY, invoiceId],
      queryFn: () => apis.qr_codes.list(invoiceId, "active"),
      enabled: ready && open && shownId === null,
      retry: false,
    }
  );


  const create = useMutation<PosPayment, APIError, PosCreateRequest>({
    mutationFn: ({ body }) => apis.pos.payments.create(body),
    networkMode: "always",
    // on the options, not on mutate(): they run even if the menu closed
    onSuccess: (created, { body }) => {
      seedPosPayment(queryClient, created);
      rememberLastTerminal(facilityId, body.terminal);
      setDraft(null);
      setViewedId(created.id);
      invalidateLists();
    },
    onError: (error) => {
      invalidateLists();
      const info = describePosError(error, "collect");
      if (info.payment) seedPosPayment(queryClient, info.payment);
      // already on its way, or the earlier one not recorded yet: show it
      const resume = posResumeId(info, invoiceId);
      if (resume) setViewedId(resume);
      // what is due changed elsewhere: the host's figures too
      if (
        info.code === "invoice_not_collectible" ||
        info.code === "amount_exceeds_outstanding"
      ) {
        void queryClient.invalidateQueries({ queryKey: ["invoice", invoiceId] });
      }
    },
  });

  const cancel = useMutation<PosPayment, APIError, string>({
    mutationFn: (paymentId) => apis.pos.payments.cancel(paymentId),
    networkMode: "always",
    // the view follows the record: a payment made meanwhile still ends paid
    onSuccess: (updated) => seedPosPayment(queryClient, updated),
    onError: (error) => {
      const info = describePosError(error, "collect");
      if (info.payment) seedPosPayment(queryClient, info.payment);
    },
  });

  const { reset: resetCreate, isPending: createPending } = create;
  const { reset: resetCancel } = cancel;
  const { refetch: refetchPayment } = payment;

  const viewed =
    shownId !== null && payment.data?.id === shownId ? payment.data : undefined;

  // the timed checks of a payment still waiting stopped on an error (403,
  // 404): only the user's "Check again" asks again
  const pollStopped =
    !!viewed &&
    !isPosFinal(viewed.status) &&
    payment.isError &&
    posPollInterval(payment.data, payment.error.status) === false;

  /** Leaves the payment on screen for the form (with `next` as its values). */
  const toForm = useCallback(
    (next: PosDraft | null) => {
      setDismissedId(viewedId);
      setViewedId(null);
      setDraft(next);
      resetCreate();
      resetCancel();
    },
    [viewedId, resetCreate, resetCancel]
  );

  /**
   * A user-started check: the button spins for it, not for the timed ones.
   * The payment as the server answered, or null when it did not.
   */
  const checkNow = useCallback(async () => {
    setChecking(true);
    try {
      // joins a timed check under way instead of sending a second one
      const result = await refetchPayment({ cancelRefetch: false });
      return result.isError ? null : (result.data ?? null);
    } finally {
      setChecking(false);
    }
  }, [refetchPayment]);

  /**
   * For the sheet's close: the form starts afresh next time; see
   * posCloseClearsPin. A request still on its way is kept: the form shows it
   * sending when it opens again, then its answer.
   */
  const sheetClosed = useCallback(() => {
    setDismissedId(null);
    if (viewedId === null) {
      setDraft(null);
      if (!createPending) resetCreate();
    } else if (viewed && posCloseClearsPin(viewed)) {
      setViewedId(null);
      setDraft(null);
      resetCreate();
      resetCancel();
    }
  }, [viewedId, viewed, createPending, resetCreate, resetCancel]);

  /** Shows a payment of the list. */
  const viewPayment = useCallback(
    (paymentId: string) => {
      resetCreate();
      setViewedId(paymentId);
    },
    [resetCreate]
  );

  const outstanding = list.data?.outstanding ?? null;

  /** "Try again": the form with the same terminal, mode and amount. */
  const tryAgain = useCallback(
    (ended: PosPayment) =>
      toForm(posRetryDraft(ended, outstanding ?? ended.amount)),
    [toForm, outstanding]
  );

  /** "Collect another payment", "Start a new request", "Back to the form". */
  const backToForm = useCallback(() => toForm(null), [toForm]);

  const view: PosSheetView =
    shownId === null
      ? "form"
      : viewed
        ? posView(viewed)
        : payment.isError
          ? "error"
          : "loading";

  return {
    access,
    configQuery,
    list,
    terminals,
    payment,
    create,
    cancel,
    viewedId,
    viewed,
    view,
    draft,
    outstanding,
    /** The invoice has a payment in progress (the row's badge). */
    inProgress:
      !!activeId || (!!payment.data && isPosActive(payment.data.status)),
    /** The invoice has an unpaid payment link or an open QR code. */
    otherChannelsOpen:
      (links.data?.results.length ?? 0) > 0 ||
      (qrCodes.data?.results.length ?? 0) > 0,
    /** Consecutive failed polls of the payment followed. */
    pollFailures,
    /** The payment shown still waits, but its timed checks stopped on an error. */
    pollStopped,
    checking,
    checkNow,
    viewPayment,
    tryAgain,
    backToForm,
    sheetClosed,
  };
}

export type PosCollect = ReturnType<typeof usePosCollect>;
