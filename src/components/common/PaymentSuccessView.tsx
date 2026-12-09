import {
  CircleCheckIcon,
  EqualApproximatelyIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { errorMessage } from "@/apis/request";
import { MonetaryDisplay } from "@/components/common/MonetaryDisplay";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { BalanceResult } from "@/lib/invoiceBalance";
import { I18NNAMESPACE } from "@/lib/constants";
import { Amount, amountDue, amountOverpaid, formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";

export type PaymentSuccessRow = {
  label: ReactNode;
  /** Rows with no value (null, undefined or "") are left out. */
  value: ReactNode;
  /** Identifiers such as a transaction ID. */
  mono?: boolean;
};

/** "balancing" while `balanceInvoiceIfSettled` runs, then its result. */
export type BalanceLineState = "balancing" | BalanceResult;

type PaymentSuccessViewProps = {
  title: ReactNode;
  description?: ReactNode;
  amount: Amount;
  /** Replaces "Amount received". */
  amountLabel?: ReactNode;
  rows?: PaymentSuccessRow[];
  /** Left out when not given, e.g. when the payment did not settle the invoice. */
  balance?: BalanceLineState;
  /** Offered as "Mark as balanced" when balancing failed. */
  onRetryBalance?: () => void;
  /** Focuses the title on mount, so the change of view is announced. */
  autoFocusTitle?: boolean;
  /** Below the receipt, e.g. a review warning. */
  children?: ReactNode;
};

/**
 * The receipt shown once a payment is recorded, after the host's payment
 * sheet: a status card, the amount with its details, and whether the invoice
 * was balanced. The caller owns the footer (Done, Print receipt).
 */
export function PaymentSuccessView({
  title,
  description,
  amount,
  amountLabel,
  rows = [],
  balance,
  onRetryBalance,
  autoFocusTitle = false,
  children,
}: PaymentSuccessViewProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (autoFocusTitle) {
      titleRef.current?.focus();
    }
  }, [autoFocusTitle]);

  const shownRows = rows.filter(
    (row) => row.value !== null && row.value !== undefined && row.value !== ""
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center rounded-lg bg-soft-background p-6 text-center">
        <CircleCheckIcon
          className="size-14 text-green-600"
          strokeWidth={1.5}
          aria-hidden="true"
        />
        <h3
          ref={titleRef}
          tabIndex={-1}
          className="mt-3 text-xl font-semibold text-primary-700 outline-none"
        >
          {title}
        </h3>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>

      <div className="rounded-lg border border-border bg-card p-4 text-card-foreground">
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="text-sm text-muted-foreground">
            {amountLabel ?? t("amount_received")}
          </p>
          <MonetaryDisplay amount={amount} className="text-3xl font-bold" />
        </div>
        {shownRows.length > 0 && (
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-border pt-4 text-sm">
            {shownRows.map((row, index) => (
              <div key={index} className="contents">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd
                  className={cn(
                    "min-w-0 text-right font-medium break-all",
                    row.mono && "font-mono"
                  )}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {balance && (
        // one live region whose content changes, so the outcome is announced
        <div role="status">
          <BalanceLine balance={balance} onRetry={onRetryBalance} />
        </div>
      )}

      {children}
    </div>
  );
}

function BalanceLine({
  balance,
  onRetry,
}: {
  balance: BalanceLineState;
  onRetry?: () => void;
}) {
  const { t } = useTranslation(I18NNAMESPACE);

  if (balance === "balancing") {
    return (
      <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner role={undefined} aria-hidden="true" />
        {t("marking_invoice_as_balanced")}
      </p>
    );
  }

  const { outcome, invoice, error } = balance;

  if (outcome === "failed") {
    const reason = errorMessage(error, "");
    return (
      // the region around it announces it; a second live region would not help
      <Alert variant="warning" role="none" layout="horizontal">
        <AlertTitle>{t("failed_to_mark_invoice_as_balanced")}</AlertTitle>
        {reason && <AlertDescription>{reason}</AlertDescription>}
        {onRetry && (
          <AlertAction>
            <Button variant="outline_primary" size="sm" onClick={onRetry}>
              <EqualApproximatelyIcon aria-hidden="true" />
              {t("mark_as_balanced")}
            </Button>
          </AlertAction>
        )}
      </Alert>
    );
  }

  const overpaid =
    outcome === "still_due" && invoice && amountOverpaid(invoice);
  if (overpaid) {
    return (
      <Alert variant="warning" role="none">
        <TriangleAlertIcon aria-hidden="true" />
        <AlertTitle>
          {t("payments_exceed_invoice_total", { amount: formatINR(overpaid) })}
        </AlertTitle>
        <AlertDescription>{t("invoice_overpaid_description")}</AlertDescription>
      </Alert>
    );
  }

  if (outcome === "still_due") {
    return (
      <p className="text-center text-sm text-muted-foreground">
        {t("amount_still_due", {
          amount: invoice ? formatINR(amountDue(invoice)) : "-",
        })}
      </p>
    );
  }

  if (outcome === "already_closed" && invoice?.status !== "balanced") {
    return (
      <p className="text-center text-sm text-muted-foreground">
        {t("invoice_no_longer_open")}
      </p>
    );
  }

  return (
    <div className="flex justify-center">
      <Badge variant="success" size="lg">
        <CircleCheckIcon aria-hidden="true" />
        {t("invoice_balanced")}
      </Badge>
    </div>
  );
}
