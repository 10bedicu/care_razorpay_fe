import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import {
  CircleAlertIcon,
  CircleOffIcon,
  CircleXIcon,
  InfoIcon,
  PrinterIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  TimerOffIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { MonetaryDisplay } from "@/components/common/MonetaryDisplay";
import { PaymentSuccessView } from "@/components/common/PaymentSuccessView";
import { CancelPosRequestDialog } from "@/components/pos/CancelPosRequestDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { useInvoiceBalance } from "@/hooks/useInvoiceBalance";
import { I18NNAMESPACE } from "@/lib/constants";
import { amountDue, isPositive } from "@/lib/money";
import { posResultActions, posUncheckable } from "@/lib/pos/collect";
import {
  describePosError,
  posErrorText,
  posPaymentErrorKey,
  Translate,
} from "@/lib/pos/errors";
import { posReviewLines, PosReviewCode } from "@/lib/pos/review";
import { PosOutcome } from "@/lib/pos/status";
import { HostInvoice } from "@/types/invoice";
import { PosPayment, PosPaymentMethod } from "@/types/pos";

type PosResultViewProps = {
  facilityId: string;
  invoice: Pick<HostInvoice, "id" | "number">;
  payment: PosPayment;
  outcome: PosOutcome;
  /** A check the user asked for is on its way. */
  checking: boolean;
  /** The last check failed (shown for unconfirmed payments). */
  checkError: unknown;
  /** Asks the server now: the payment as it answered, or null. */
  onCheckAgain: () => Promise<PosPayment | null>;
  cancelPending: boolean;
  cancelError: unknown;
  onCancel: () => Promise<boolean>;
  onCancelOpen: () => void;
  /** Closes the sheet. */
  onClose: () => void;
  onTryAgain: () => void;
  /** The form for the rest of the invoice, or for a new request. */
  onNewRequest: () => void;
};

/** How a payment ended: the receipt when paid, else what happened and what next. */
export function PosResultView(props: PosResultViewProps) {
  return props.outcome === "paid" ? (
    <PosPaidResult {...props} />
  ) : (
    <PosEndedResult {...props} />
  );
}

// --- paid -------------------------------------------------------------------------

/**
 * The receipt. Mounted only for a payment shown in this sheet: it balances
 * the invoice once if this payment settled it (the host's own auto-balance),
 * and hands the balanced invoice to the host when it leaves.
 */
function PosPaidResult({
  facilityId,
  invoice,
  payment,
  onClose,
  onNewRequest,
}: PosResultViewProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const { balance, retry } = useInvoiceBalance(facilityId, invoice.id);
  const number = invoice.number?.trim();
  const txn = payment.txn;
  const stillDue =
    balance !== "balancing" &&
    balance.outcome === "still_due" &&
    !!balance.invoice &&
    isPositive(amountDue(balance.invoice));

  const modeLabels: Record<string, string> = {
    CARD: t("pos__mode_card"),
    UPI: t("pos__mode_upi"),
    BHARATQR: t("pos__mode_bharatqr"),
    CASH: t("pos__mode_cash"),
  };
  const methodLabels: Record<Exclude<PosPaymentMethod, "">, string> = {
    ccca: t("pos__method_ccca"),
    debc: t("pos__method_debc"),
    ddpo: t("pos__method_ddpo"),
    cash: t("pos__method_cash"),
    chck: t("pos__method_chck"),
  };
  const vendorMode = txn?.payment_mode?.toUpperCase() ?? "";
  const mode =
    modeLabels[vendorMode] ??
    (txn?.payment_mode || (payment.method && methodLabels[payment.method]));
  const brand = txn?.card_brand || txn?.card_type;
  const card = txn?.card_last4
    ? brand
      ? t("pos__card_value", { brand, last4: txn.card_last4 })
      : t("pos__last4", { last4: txn.card_last4 })
    : null;
  const paidAt = txn?.paid_at ? new Date(txn.paid_at) : null;

  return (
    <>
      <SheetBody>
        <PaymentSuccessView
          title={t("payment_received")}
          description={
            number
              ? t("payment_recorded_for_invoice", { number })
              : t("payment_recorded_for_this_invoice")
          }
          amount={payment.paid_amount ?? payment.amount}
          rows={[
            { label: t("pos__result_mode"), value: mode },
            { label: t("pos__card"), value: card },
            { label: t("pos__txn_id"), value: txn?.txn_id, mono: true },
            { label: t("pos__rrn"), value: txn?.rrn, mono: true },
            { label: t("pos__auth_code"), value: txn?.auth_code, mono: true },
            {
              label: t("pos__paid_at"),
              value:
                paidAt && !Number.isNaN(paidAt.getTime())
                  ? format(paidAt, "PPp")
                  : null,
            },
            { label: t("pos__result_terminal"), value: payment.terminal.name },
            { label: t("pos__collected_by"), value: payment.created_by?.name },
          ]}
          balance={balance}
          onRetryBalance={retry}
          autoFocusTitle
        >
          {(payment.cancel_source === "care" ||
            payment.cancel_source === "timeout") && (
            <Alert variant="info" role="status">
              <InfoIcon aria-hidden="true" />
              <AlertDescription>{t("pos__paid_before_cancel")}</AlertDescription>
            </Alert>
          )}
          {payment.needs_review && (
            <Alert variant="warning" role="status">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertTitle>{t("needs_review")}</AlertTitle>
              <AlertDescription>
                <ReviewReasons reason={payment.review_reason} />
              </AlertDescription>
            </Alert>
          )}
        </PaymentSuccessView>
      </SheetBody>
      <SheetFooter>
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          {stillDue ? (
            <Button type="button" variant="outline" onClick={onNewRequest}>
              {t("pos__collect_another")}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap gap-3">
            {payment.reconciliation_id && (
              // a link, as the host's receipts are: it can open in a new tab
              <Button
                variant="outline"
                render={
                  <Link
                    to="/facility/$facilityId/billing/payments/$paymentReconciliationId/print"
                    params={{
                      facilityId,
                      paymentReconciliationId: payment.reconciliation_id,
                    }}
                  />
                }
              >
                <PrinterIcon aria-hidden="true" />
                {t("print_receipt")}
              </Button>
            )}
            <Button type="button" onClick={onClose}>
              {t("pos__done")}
            </Button>
          </div>
        </div>
      </SheetFooter>
    </>
  );
}

/** The review reasons, one per line: the server's codes in words, other lines as written. */
function ReviewReasons({ reason }: { reason: string }) {
  const { t } = useTranslation(I18NNAMESPACE);
  const lines = posReviewLines(reason);
  if (lines.length === 0) {
    return <>{t("needs_review_description")}</>;
  }
  const texts = reviewTexts(t);
  return (
    <ul className="flex list-disc flex-col gap-1 pl-4">
      {lines.map((line, index) => (
        <li key={index}>{line.code ? texts[line.code] : line.text}</li>
      ))}
    </ul>
  );
}

const reviewTexts = (t: Translate): Record<PosReviewCode, string> => ({
  push_unconfirmed: t("pos__review_push_unconfirmed"),
  expired_unconfirmed: t("pos__review_expired_unconfirmed"),
  settlement_failed: t("pos__review_settlement_failed"),
  settlement_conflict: t("pos__review_settlement_conflict"),
  request_mismatch: t("pos__review_request_mismatch"),
  request_not_found: t("pos__review_request_not_found"),
  already_recorded: t("pos__review_already_recorded"),
  paid_after_close: t("pos__review_paid_after_close"),
  reference_mismatch: t("pos__review_reference_mismatch"),
  vendor_amount_missing: t("pos__review_vendor_amount_missing"),
  vendor_amount_differs: t("pos__review_vendor_amount_differs"),
  tip_or_cashback: t("pos__review_tip_or_cashback"),
  currency_not_inr: t("pos__review_currency_not_inr"),
  message_code_unexpected: t("pos__review_message_code_unexpected"),
  mode_differs: t("pos__review_mode_differs"),
  payment_mode_unknown: t("pos__review_payment_mode_unknown"),
  txn_id_missing: t("pos__review_txn_id_missing"),
});

// --- failed, cancelled, expired, unconfirmed ---------------------------------------

/**
 * Every ending but paid. Failed, cancelled and expired took no money: "Try
 * again" prefills the form. An unconfirmed one may have: the cashier is told
 * to check the terminal (and, for a push CARE cannot ask about, to record a
 * payment the terminal shows by hand), and a new request needs a
 * confirmation that the terminal shows no payment.
 */
function PosEndedResult({
  payment,
  outcome,
  checking,
  checkError,
  onCheckAgain,
  cancelPending,
  cancelError,
  onCancel,
  onCancelOpen,
  onClose,
  onTryAgain,
  onNewRequest,
}: PosResultViewProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const actions = posResultActions(payment);

  // on showing, and when the payment ends otherwise (an unconfirmed one
  // cancelled, say): the buttons that had focus may be gone
  useEffect(() => {
    headingRef.current?.focus();
  }, [outcome]);

  // the terminal reported it paid: not recorded yet, or recorded elsewhere
  const unrecorded = payment.error_code === "settlement_failed";
  const conflict = payment.error_code === "settlement_conflict";
  // no request id: CARE can neither ask about it nor cancel it
  const unchecked = posUncheckable(payment);
  const reasonKey = posPaymentErrorKey(payment.error_code);
  const reason = reasonKey
    ? posErrorText(t, { key: reasonKey })
    : payment.error_message;
  // the vendor's own words, beside ours, where ours are only a summary
  const vendorReason =
    reasonKey &&
    (payment.error_code === "payment_declined" ||
      payment.error_code === "vendor_rejected") &&
    payment.error_message.trim() &&
    payment.error_message.trim() !== reason
      ? payment.error_message.trim()
      : null;
  const cancelling = payment.status === "cancel_requested";

  let title: string;
  let description: ReactNode;
  let variant: "destructive" | "warning";
  let Icon = TriangleAlertIcon;
  switch (outcome) {
    case "failed":
      // only a decline happened on the terminal; a refused push never got there
      title =
        payment.error_code === "payment_declined"
          ? t("pos__failed_title")
          : !payment.pushed_at
            ? t("pos__not_sent_title")
            : t("pos__request_failed_title");
      description = (
        <>
          {reason && <p>{reason}</p>}
          {vendorReason && <p>{vendorReason}</p>}
          <p>{t("pos__no_money_recorded")}</p>
        </>
      );
      variant = "destructive";
      Icon = CircleXIcon;
      break;
    case "cancelled":
      title =
        payment.cancel_source === "terminal"
          ? t("pos__cancelled_on_terminal_title")
          : t("pos__cancelled_from_care_title");
      description =
        payment.cancel_source === "terminal"
          ? t("pos__cancelled_on_terminal")
          : t("pos__cancelled_from_care");
      variant = "warning";
      Icon = CircleOffIcon;
      break;
    case "expired":
      title = t("pos__expired_title");
      description = t("pos__expired");
      variant = "warning";
      Icon = TimerOffIcon;
      break;
    default:
      title = unrecorded
        ? t("pos__unrecorded_title")
        : conflict
          ? t("pos__conflict_title")
          : t("pos__unconfirmed_title");
      description = (
        <>
          <p>
            {unrecorded
              ? t("pos__unrecorded")
              : conflict
                ? t("pos__conflict")
                : unchecked
                  ? t("pos__outcome_unchecked")
                  : t("pos__outcome_unconfirmed")}
          </p>
          {payment.txn?.txn_id && (
            <p>{t("pos__txn_id_line", { id: payment.txn.txn_id })}</p>
          )}
        </>
      );
      variant = "warning";
  }

  async function checkAgain() {
    setAnnouncement("");
    const before = payment;
    const answer = await onCheckAgain();
    // A failed check re-adds its alert to the status region below (it is
    // hidden while the check runs), which announces it. A payment that moved
    // to another view announces that view; one that changed here, or did
    // not change, says so.
    if (!answer) return;
    const time = format(new Date(), "p");
    setAnnouncement(
      answer.status === before.status &&
        answer.error_code === before.error_code &&
        answer.can_cancel === before.can_cancel
        ? t("pos__checked_no_change", { time })
        : t("pos__checked_changed", { time })
    );
  }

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
              {title}
            </h3>
            <MonetaryDisplay
              amount={payment.amount}
              className="text-3xl font-bold text-foreground"
            />
            <p className="text-sm text-muted-foreground">
              {payment.created_by
                ? t("pos__attempt_on_by", {
                    terminal: payment.terminal.name,
                    name: payment.created_by.name,
                  })
                : t("pos__attempt_on", { terminal: payment.terminal.name })}
            </p>
          </div>

          <Alert variant={variant} role="status">
            <Icon aria-hidden="true" />
            <AlertDescription className="flex flex-col gap-1">
              {description}
            </AlertDescription>
          </Alert>

          {outcome === "unconfirmed" && (
            // One status region, there from the start: what is added to it
            // is announced (a cancel under way, a failed check, the answer
            // to the user's check). Its parts are not live regions.
            <div
              role="status"
              data-slot="pos-result-status"
              className="flex flex-col gap-3"
            >
              {cancelling && (
                <p className="text-sm text-muted-foreground">
                  {t("pos__cancelling")}
                </p>
              )}
              {!!checkError && !checking && (
                <Alert variant="destructive" role="none">
                  <CircleAlertIcon aria-hidden="true" />
                  <AlertTitle>{t("pos__check_failed")}</AlertTitle>
                  <AlertDescription>
                    {posErrorText(t, describePosError(checkError, "collect"))}
                  </AlertDescription>
                </Alert>
              )}
              {announcement && (
                <p className="text-sm text-muted-foreground">{announcement}</p>
              )}
            </div>
          )}
        </div>
      </SheetBody>

      <SheetFooter>
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            <XIcon aria-hidden="true" />
            <span className="underline">{t("close")}</span>
          </Button>
          <div className="flex flex-wrap gap-3">
            {/* kept while the cancel is on its way: focus stays on it */}
            {(actions.cancel || cancelling || cancelPending) && (
              <CancelPosRequestDialog
                canCancel={payment.can_cancel}
                pending={cancelPending}
                error={cancelError}
                onConfirm={onCancel}
                onOpen={onCancelOpen}
              />
            )}
            {actions.checkAgain && (
              <Button
                type="button"
                variant="outline"
                loading={checking}
                onClick={() => void checkAgain()}
              >
                {!checking && <RefreshCwIcon aria-hidden="true" />}
                {t("pos__check_again")}
              </Button>
            )}
            {actions.startNew && <StartNewRequest onConfirm={onNewRequest} />}
            {actions.tryAgain && (
              <Button type="button" onClick={onTryAgain}>
                <RotateCcwIcon aria-hidden="true" />
                {t("pos__try_again")}
              </Button>
            )}
          </div>
        </div>
      </SheetFooter>
    </>
  );
}

/** "Start a new request" after an unconfirmed payment, once the cashier confirms. */
function StartNewRequest({ onConfirm }: { onConfirm: () => void }) {
  const { t } = useTranslation(I18NNAMESPACE);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t("pos__start_new_request")}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("pos__confirm_no_payment_title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("pos__confirm_no_payment_description")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("pos__keep_checking")}</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              {t("pos__confirm_no_payment_action")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
