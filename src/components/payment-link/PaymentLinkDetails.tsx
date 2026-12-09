import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ArrowLeftIcon,
  CheckIcon,
  CircleCheckIcon,
  CopyIcon,
  InfoIcon,
  Link2OffIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { ExpiryText } from "@/components/common/ExpiryText";
import { MonetaryDisplay } from "@/components/common/MonetaryDisplay";
import { RequestErrorAlert } from "@/components/common/RequestErrorAlert";
import { StatusBadge } from "@/components/common/StatusBadge";
import { LinkNotification } from "@/components/payment-link/CreatePaymentLinkForm";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { I18NNAMESPACE } from "@/lib/constants";
import { formatINR } from "@/lib/money";
import {
  CreateOrigin,
  linkPaymentUnrecorded,
  linkState,
} from "@/lib/paymentState";
import {
  PAYMENT_LINK_STATUS_QUERY_KEY,
  PAYMENT_LINKS_QUERY_KEY,
} from "@/lib/queryKeys";
import { cn } from "@/lib/utils";
import { HostInvoice } from "@/types/invoice";
import {
  PaymentLinkView,
  paymentLinkViewFromRefresh,
  PaymentRecordStatus,
  RefreshPaymentLinkResponse,
} from "@/types/payment_link";

/** How the link reached the sheet: made now, returned by create, or opened from the list. */
export type LinkOrigin = CreateOrigin | "opened";

type PaymentLinkDetailsProps = {
  invoice: Pick<HostInvoice, "id">;
  initial: PaymentLinkView;
  origin: LinkOrigin;
  notification?: LinkNotification;
  /** Called once, when a check finds the link paid. */
  onPaid: (link: PaymentLinkView) => void;
  onBack: () => void;
};

/**
 * One payment link: its amount and status, the link to share, and a status
 * check. A link opened from the list, or returned again by create, is checked
 * once on opening.
 */
export function PaymentLinkDetails({
  invoice,
  initial,
  origin,
  notification,
  onPaid,
  onBack,
}: PaymentLinkDetailsProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const queryClient = useQueryClient();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const paidSent = useRef(false);
  const linkInputId = useId();
  const { copy, copied, failed: copyFailed } = useCopyToClipboard();
  const [announcement, setAnnouncement] = useState("");
  const [checking, setChecking] = useState(false);

  // The check applies Razorpay's answer to CARE's record, so it also records
  // a payment, or closes a link cancelled at Razorpay, for a reused link.
  const status = useQuery<RefreshPaymentLinkResponse, APIError>({
    queryKey: [PAYMENT_LINK_STATUS_QUERY_KEY, initial.id],
    queryFn: () => apis.payment_links.refresh(initial.id),
    enabled: origin !== "created",
    networkMode: "always",
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });

  const link = status.data ? paymentLinkViewFromRefresh(status.data) : initial;
  // A reused link arrives as Razorpay reports it, which CARE may not have
  // recorded; create reuses only a link CARE has open, so it is shown open
  // until the check answers with CARE's status.
  const shownStatus: PaymentRecordStatus =
    status.data || origin !== "reused" ? link.status : "created";
  const state = linkState(shownStatus);
  const answeredAt = status.dataUpdatedAt;

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // A check settles a paid link in CARE: refresh what shows the invoice's links.
  useEffect(() => {
    if (answeredAt) {
      void queryClient.invalidateQueries({
        queryKey: [PAYMENT_LINKS_QUERY_KEY, invoice.id],
      });
    }
  }, [answeredAt, invoice.id, queryClient]);

  // A part payment leaves the invoice issued, so the host may refetch it now.
  useEffect(() => {
    if (answeredAt && state === "partially_paid") {
      void queryClient.invalidateQueries({ queryKey: ["invoice", invoice.id] });
    }
  }, [answeredAt, state, invoice.id, queryClient]);

  // the receipt says the payment is recorded, so only CARE's answer leads there
  const recorded = status.data !== undefined;
  useEffect(() => {
    if (recorded && state === "paid" && !paidSent.current) {
      paidSent.current = true;
      onPaid(link);
    }
  }, [recorded, state, link, onPaid]);

  async function check() {
    setAnnouncement("");
    setChecking(true);
    const result = await status
      .refetch({ cancelRefetch: false })
      .finally(() => setChecking(false));
    if (!result.data || result.error) {
      return;
    }
    const checked = paymentLinkViewFromRefresh(result.data);
    const checkedState = linkState(checked.status);
    setAnnouncement(
      !result.data.gateway_checked
        ? t("razorpay_gateway_unreachable")
        : linkPaymentUnrecorded(
              result.data.payment.status,
              result.data.link?.status
            )
          ? t("payment_not_recorded_yet")
          : checkedState === "open"
            ? t("payment_not_received_yet", { time: format(new Date(), "p") })
            : checkedState === "partially_paid"
              ? t("payment_partially_received", {
                  amount: formatINR(checked.amount_paid),
                })
              : checkedState === "closed"
                ? t("payment_link_closed_title")
                : ""
    );
  }

  const sentDescription =
    notification?.sms && notification.email
      ? t("payment_link_sent_sms_email")
      : notification?.sms
        ? t("payment_link_sent_sms")
        : notification?.email
          ? t("payment_link_sent_email")
          : t("payment_link_share_manually");

  const closedDescription =
    shownStatus === "expired"
      ? t("payment_link_closed_expired")
      : shownStatus === "cancelled"
        ? t("payment_link_closed_cancelled")
        : t("payment_link_closed_superseded");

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
              {t("payment_link_amount")}
            </h3>
            <MonetaryDisplay
              amount={link.amount}
              className="text-3xl font-bold text-foreground"
            />
            <StatusBadge status={shownStatus} />
            {state === "partially_paid" && (
              <p className="text-sm text-muted-foreground">
                {t("amount_received_so_far", {
                  amount: formatINR(link.amount_paid),
                })}
              </p>
            )}
          </div>

          {state === "open" && origin === "created" && (
            <Alert variant="success" role="status">
              <CircleCheckIcon aria-hidden="true" />
              <AlertTitle>{t("payment_link_created")}</AlertTitle>
              <AlertDescription>{sentDescription}</AlertDescription>
            </Alert>
          )}
          {state === "open" && origin === "reused" && (
            <Alert variant="info" role="status">
              <InfoIcon aria-hidden="true" />
              <AlertTitle>{t("payment_link_reused")}</AlertTitle>
              <AlertDescription>
                {t("payment_link_reused_description")}
              </AlertDescription>
            </Alert>
          )}

          {link.needs_review && (
            <Alert variant="warning" role="status">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertTitle>{t("needs_review")}</AlertTitle>
              <AlertDescription className="whitespace-pre-line">
                {link.review_reason || t("needs_review_description")}
              </AlertDescription>
            </Alert>
          )}

          {state === "closed" ? (
            <EmptyState
              icon={
                <Link2OffIcon
                  className="size-6 text-muted-foreground"
                  aria-hidden="true"
                />
              }
              title={t("payment_link_closed_title")}
              description={closedDescription}
              action={
                <Button type="button" onClick={onBack}>
                  {t("create_new_payment_link")}
                </Button>
              }
            />
          ) : (
            link.short_url && (
              <div className="flex flex-col gap-2">
                <Label htmlFor={linkInputId}>{t("payment_link")}</Label>
                <InputGroup>
                  <InputGroupInput
                    id={linkInputId}
                    readOnly
                    value={link.short_url}
                    className="font-mono"
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      aria-label={t("copy_payment_link")}
                      onClick={() => void copy(link.short_url)}
                    >
                      {copied ? (
                        <CheckIcon aria-hidden="true" />
                      ) : (
                        <CopyIcon aria-hidden="true" />
                      )}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <p
                  role="status"
                  className={cn(
                    "min-h-4 text-xs",
                    copyFailed ? "text-destructive" : "text-muted-foreground"
                  )}
                >
                  {copied ? t("copied") : copyFailed ? t("copy_failed") : ""}
                </p>
                <p className="text-sm text-muted-foreground">
                  <ExpiryText expiresAt={link.expire_by} />
                </p>
              </div>
            )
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
