import {
  CircleAlertIcon,
  ClockIcon,
  InfoIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { MonetaryDisplay } from "@/components/common/MonetaryDisplay";
import { CancelPosRequestDialog } from "@/components/pos/CancelPosRequestDialog";
import { PosStageStepper } from "@/components/pos/PosStageStepper";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { I18NNAMESPACE } from "@/lib/constants";
import { describePosError, posErrorText } from "@/lib/pos/errors";
import {
  formatPosElapsed,
  isPosTakingLong,
  posElapsedSeconds,
} from "@/lib/pos/status";
import { PosPayment, PosPaymentErrorCode } from "@/types/pos";

/** Polls failed in a row before the view says CARE cannot be reached. */
const POLL_FAILURES_SHOWN = 2;

type PosWaitingViewProps = {
  payment: PosPayment;
  /** When the record arrived (the query's `dataUpdatedAt`): the timer counts on from it. */
  receivedAt: number;
  /** Polls of this payment that failed in a row. */
  pollFailures: number;
  /** The timed checks stopped on an error (403, 404): the screen no longer updates. */
  pollStopped: boolean;
  /** The last check's error, if it failed. */
  pollError: unknown;
  /** A check the user asked for is on its way. */
  checking: boolean;
  /** Asks the server now. */
  onCheckAgain: () => Promise<unknown>;
  cancelPending: boolean;
  cancelError: unknown;
  onCancel: () => Promise<boolean>;
  onCancelOpen: () => void;
  /** Closes the sheet; the payment goes on and is still followed. */
  onContinue: () => void;
};

/** Every second, the current time. */
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/**
 * A payment on its way to, or on, the terminal. It only shows what the
 * server last said: a cancel that loses the race to the customer's payment
 * ends on the receipt, not here.
 */
export function PosWaitingView({
  payment,
  receivedAt,
  pollFailures,
  pollStopped,
  pollError,
  checking,
  onCheckAgain,
  cancelPending,
  cancelError,
  onCancel,
  onCancelOpen,
  onContinue,
}: PosWaitingViewProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const now = useNow(1000);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // on the server's clock, so a wrong clock here does not skew it; it stops
  // with the checks, so a screen that no longer updates does not look live
  const elapsed = posElapsedSeconds(payment, {
    now: pollStopped ? receivedAt : now,
    receivedAt,
  });
  const takingLong = isPosTakingLong(payment, elapsed);
  // codes an active payment can carry that the cashier should see while waiting
  const notes: Partial<Record<PosPaymentErrorCode, string>> = {
    payment_in_progress: t("pos__note_payment_in_progress"),
    timed_out: t("pos__note_timed_out"),
  };
  const note = notes[payment.error_code] ?? null;
  const cancelling = payment.status === "cancel_requested";

  return (
    <>
      <SheetBody>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-soft-background p-4 text-center">
            <h3
              ref={headingRef}
              tabIndex={-1}
              className="text-base font-semibold text-foreground outline-none"
            >
              {t("pos__waiting_on", { terminal: payment.terminal.name })}
            </h3>
            <MonetaryDisplay
              amount={payment.amount}
              className="text-3xl font-bold text-foreground"
            />
            {payment.created_by && (
              <p className="text-sm text-muted-foreground">
                {t("pos__started_by", { name: payment.created_by.name })}
              </p>
            )}
            <p
              aria-hidden="true"
              data-slot="pos-elapsed"
              className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums"
            >
              <ClockIcon className="size-3.5" />
              {formatPosElapsed(elapsed)}
            </p>
          </div>

          <PosStageStepper payment={payment} />

          {/*
            One live region, there before any notice: a notice is announced
            as it is added to it (a region inserted already filled often is
            not). The notices themselves are not live regions. The hint at
            the end never changes, so the region is never empty.
          */}
          <div
            aria-live="polite"
            data-slot="pos-waiting-notices"
            className="flex flex-col gap-6"
          >
            {note && (
              <Alert variant="info" role="none">
                <InfoIcon aria-hidden="true" />
                <AlertDescription>{note}</AlertDescription>
              </Alert>
            )}

            {takingLong && !cancelling && !pollStopped && (
              <Alert variant="warning" role="none">
                <TriangleAlertIcon aria-hidden="true" />
                <AlertTitle>{t("pos__taking_long_title")}</AlertTitle>
                <AlertDescription>{t("pos__taking_long")}</AlertDescription>
              </Alert>
            )}

            {!payment.vendor_reachable && !pollStopped && (
              <Alert variant="info" role="none">
                <InfoIcon aria-hidden="true" />
                <AlertTitle>{t("pos__vendor_unreachable_title")}</AlertTitle>
                <AlertDescription>
                  {t("pos__vendor_unreachable_description")}
                </AlertDescription>
              </Alert>
            )}

            {pollStopped ? (
              <Alert variant="warning" role="none" layout="horizontal">
                <CircleAlertIcon aria-hidden="true" />
                <AlertTitle>{t("pos__poll_stopped_title")}</AlertTitle>
                <AlertDescription className="flex flex-col gap-1">
                  {!!pollError && (
                    <span>
                      {posErrorText(t, describePosError(pollError, "collect"))}
                    </span>
                  )}
                  <span>{t("pos__poll_stopped")}</span>
                </AlertDescription>
                <AlertAction>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    // spins for the user's check only
                    loading={checking}
                    onClick={() => void onCheckAgain()}
                  >
                    {!checking && <RefreshCwIcon aria-hidden="true" />}
                    {t("pos__check_again")}
                  </Button>
                </AlertAction>
              </Alert>
            ) : (
              pollFailures >= POLL_FAILURES_SHOWN && (
                <Alert variant="warning" role="none">
                  <CircleAlertIcon aria-hidden="true" />
                  <AlertTitle>{t("pos__poll_failed_title")}</AlertTitle>
                  <AlertDescription>
                    {t("pos__poll_failed_description")}
                  </AlertDescription>
                </Alert>
              )
            )}

            <p className="text-sm text-muted-foreground">
              {t("pos__background_hint")}
            </p>
          </div>
        </div>
      </SheetBody>

      <SheetFooter>
        <div className="flex w-full flex-wrap justify-between gap-3">
          <Button type="button" variant="outline" onClick={onContinue}>
            {t("pos__continue_in_background")}
          </Button>
          <CancelPosRequestDialog
            canCancel={payment.can_cancel}
            pending={cancelPending}
            error={cancelError}
            onConfirm={onCancel}
            onOpen={onCancelOpen}
          />
        </div>
      </SheetFooter>
    </>
  );
}
