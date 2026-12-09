import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ArrowLeftIcon,
  CircleOffIcon,
  InfoIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { ExpiryText } from "@/components/common/ExpiryText";
import { MonetaryDisplay } from "@/components/common/MonetaryDisplay";
import { RequestErrorAlert } from "@/components/common/RequestErrorAlert";
import { PaymentStatus, StatusBadge } from "@/components/common/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { I18NNAMESPACE } from "@/lib/constants";
import { formatINR } from "@/lib/money";
import { CreateOrigin, qrState, QRState } from "@/lib/paymentState";
import { QR_CODE_STATUS_QUERY_KEY, QR_CODES_QUERY_KEY } from "@/lib/queryKeys";
import { HostInvoice } from "@/types/invoice";
import {
  QRCodeView,
  qrCodeViewFromRefresh,
  RefreshQRCodeResponse,
} from "@/types/qr-code";

/** How the QR code reached the sheet: made now, returned by create, or opened from the list. */
export type QROrigin = CreateOrigin | "opened";

type QRCodeDetailsProps = {
  invoice: Pick<HostInvoice, "id">;
  initial: QRCodeView;
  origin: QROrigin;
  /** Between automatic status checks; 0 checks only when asked. */
  autoRefreshMs: number;
  /** Called once, when a check finds the QR code paid. */
  onPaid: (qr: QRCodeView) => void;
  onBack: () => void;
  /** Makes a new QR code once this one has closed unpaid. */
  onRegenerate: () => void;
  regenerating: boolean;
  regenerateError: APIError | null;
};

// states in which a payment may still arrive or be confirmed
const WAITING: QRState[] = ["active", "partially_paid", "confirming"];

// no point asking again: signed out, no access, or the QR code is gone
const FINAL_ERRORS = [401, 403, 404];

const BADGE: Record<QRState, PaymentStatus> = {
  active: "active",
  partially_paid: "partially_paid",
  paid: "paid",
  confirming: "closed",
  closed: "closed",
};

/**
 * One QR code: the image to scan, its status, and status checks every
 * `autoRefreshMs` while the sheet is open, the tab is visible and a payment
 * may still come. A QR code opened from the list is checked on opening.
 */
export function QRCodeDetails({
  invoice,
  initial,
  origin,
  autoRefreshMs,
  onPaid,
  onBack,
  onRegenerate,
  regenerating,
  regenerateError,
}: QRCodeDetailsProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const queryClient = useQueryClient();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const paidSent = useRef(false);
  const [announcement, setAnnouncement] = useState("");
  // only a check the user asked for shows on the button, not the timed ones
  const [checking, setChecking] = useState(false);

  const viewOf = (data?: RefreshQRCodeResponse) =>
    data ? qrCodeViewFromRefresh(data) : initial;
  const waiting = (data?: RefreshQRCodeResponse) =>
    WAITING.includes(qrState(viewOf(data)));

  // The query keeps its last answer while a later check runs or fails, and
  // stops by itself once the answer is final.
  const status = useQuery<RefreshQRCodeResponse, APIError>({
    queryKey: [QR_CODE_STATUS_QUERY_KEY, initial.id],
    queryFn: () => apis.qr_codes.refresh(initial.id),
    enabled: (query) =>
      waiting(query.state.data) && (autoRefreshMs > 0 || origin !== "created"),
    refetchInterval: (query) =>
      autoRefreshMs > 0 &&
      waiting(query.state.data) &&
      !FINAL_ERRORS.includes(query.state.error?.status ?? 0)
        ? autoRefreshMs
        : false,
    networkMode: "always",
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });

  const qr = viewOf(status.data);
  const state = qrState(qr);
  const answeredAt = status.dataUpdatedAt;

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    if (answeredAt) {
      void queryClient.invalidateQueries({
        queryKey: [QR_CODES_QUERY_KEY, invoice.id],
      });
    }
  }, [answeredAt, invoice.id, queryClient]);

  // A part payment leaves the invoice issued, so the host may refetch it now.
  useEffect(() => {
    if (answeredAt && state === "partially_paid") {
      void queryClient.invalidateQueries({ queryKey: ["invoice", invoice.id] });
    }
  }, [answeredAt, state, invoice.id, queryClient]);

  useEffect(() => {
    if (state === "paid" && !paidSent.current) {
      paidSent.current = true;
      onPaid(qr);
    }
  }, [state, qr, onPaid]);

  async function check() {
    setAnnouncement("");
    setChecking(true);
    // joins a timed check already under way instead of sending a second one
    const result = await status
      .refetch({ cancelRefetch: false })
      .finally(() => setChecking(false));
    if (!result.data || result.error) {
      return;
    }
    const checked = qrState(qrCodeViewFromRefresh(result.data));
    setAnnouncement(
      !result.data.gateway_checked
        ? t("razorpay_gateway_unreachable")
        : checked === "active"
          ? t("payment_not_received_yet", { time: format(new Date(), "p") })
          : checked === "partially_paid"
            ? t("payment_partially_received", {
                amount: formatINR(
                  qrCodeViewFromRefresh(result.data).payments_amount_received
                ),
              })
            : checked === "confirming"
              ? t("qr_payment_confirming")
              : checked === "closed"
                ? t("qr_closed_title")
                : ""
    );
  }

  const showCode = state === "active" || state === "partially_paid";

  return (
    <>
      <SheetBody>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-soft-background p-4 text-center">
            <h3
              ref={headingRef}
              tabIndex={-1}
              className="text-sm text-muted-foreground outline-none"
            >
              {t("qr_code_amount")}
            </h3>
            {qr.payment_amount === null ? (
              <p className="text-3xl font-bold text-foreground">
                {t("any_amount")}
              </p>
            ) : (
              <MonetaryDisplay
                amount={qr.payment_amount}
                className="text-3xl font-bold text-foreground"
              />
            )}
            <StatusBadge status={BADGE[state]} />
            {state === "partially_paid" && (
              <p className="text-sm text-muted-foreground">
                {t("amount_received_so_far", {
                  amount: formatINR(qr.payments_amount_received),
                })}
              </p>
            )}
          </div>

          {showCode && origin === "reused" && (
            <Alert variant="info" role="status">
              <InfoIcon aria-hidden="true" />
              <AlertTitle>{t("qr_code_reused")}</AlertTitle>
              <AlertDescription>
                {t("qr_code_reused_description")}
              </AlertDescription>
            </Alert>
          )}

          {qr.needs_review && (
            <Alert variant="warning" role="status">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertTitle>{t("needs_review")}</AlertTitle>
              <AlertDescription className="whitespace-pre-line">
                {qr.review_reason || t("needs_review_description")}
              </AlertDescription>
            </Alert>
          )}

          {showCode && (
            <div className="flex flex-col gap-3">
              <figure className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card p-3">
                <img
                  src={qr.image_url}
                  alt={
                    qr.payment_amount === null
                      ? t("qr_code_image_alt_any_amount")
                      : t("qr_code_image_alt", {
                          amount: formatINR(qr.payment_amount),
                        })
                  }
                  className="h-auto max-h-[420px] w-full max-w-72 object-contain"
                />
                <figcaption className="text-center text-sm text-muted-foreground">
                  {t("qr_code_scan_instruction")}
                </figcaption>
              </figure>
              <div className="flex flex-col gap-1 text-sm text-muted-foreground">
                <p>
                  <ExpiryText expiresAt={qr.close_by} />
                </p>
                {autoRefreshMs > 0 && (
                  <p>
                    {t("qr_auto_check", {
                      seconds: Math.round(autoRefreshMs / 1000),
                    })}
                  </p>
                )}
                {answeredAt > 0 && (
                  <p>
                    {t("last_checked_at", {
                      time: format(answeredAt, "pp"),
                    })}
                  </p>
                )}
              </div>
            </div>
          )}

          {state === "confirming" && (
            <Alert variant="info" role="status">
              <InfoIcon aria-hidden="true" />
              <AlertTitle>{t("qr_payment_confirming_title")}</AlertTitle>
              <AlertDescription>{t("qr_payment_confirming")}</AlertDescription>
            </Alert>
          )}

          {state === "closed" && (
            <>
              <EmptyState
                icon={
                  <CircleOffIcon
                    className="size-6 text-muted-foreground"
                    aria-hidden="true"
                  />
                }
                title={t("qr_closed_title")}
                description={t("qr_closed_description")}
                action={
                  <Button
                    type="button"
                    loading={regenerating}
                    onClick={onRegenerate}
                  >
                    {t("generate_new_qr_code")}
                  </Button>
                }
              />
              {regenerateError && (
                <RequestErrorAlert
                  error={regenerateError}
                  title={t("qr_code_creation_failed")}
                  busyMessage={t("qr_create_busy")}
                  reveal
                />
              )}
            </>
          )}

          {status.error && (
            <RequestErrorAlert
              error={status.error}
              title={t("status_check_failed")}
            />
          )}
          <p role="status" className="text-sm text-muted-foreground">
            {announcement}
          </p>
        </div>
      </SheetBody>

      <SheetFooter>
        <div className="flex w-full justify-between gap-3">
          <Button type="button" variant="outline" onClick={onBack}>
            <ArrowLeftIcon aria-hidden="true" />
            {t("back")}
          </Button>
          {state !== "closed" && (
            <Button
              type="button"
              loading={checking}
              onClick={() => void check()}
            >
              {!checking && <RefreshCwIcon aria-hidden="true" />}
              {t("check_payment_status")}
            </Button>
          )}
        </div>
      </SheetFooter>
    </>
  );
}
