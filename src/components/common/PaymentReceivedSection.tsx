import { Link } from "@tanstack/react-router";
import { PrinterIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
  PaymentSuccessRow,
  PaymentSuccessView,
} from "@/components/common/PaymentSuccessView";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { useInvoiceBalance } from "@/hooks/useInvoiceBalance";
import { I18NNAMESPACE } from "@/lib/constants";
import { Amount } from "@/lib/money";
import { HostInvoice } from "@/types/invoice";

type PaymentReceivedSectionProps = {
  facilityId: string;
  invoice: Pick<HostInvoice, "id" | "number">;
  amount: Amount;
  rows: PaymentSuccessRow[];
  needsReview?: boolean;
  reviewReason?: string;
  onClose: () => void;
};

/**
 * A sheet's body and footer once a link or QR payment is recorded: the
 * receipt, the invoice balanced if the payment settled it, Close and Print.
 * Mount it only for a payment seen in this sheet: it balances on mount.
 */
export function PaymentReceivedSection({
  facilityId,
  invoice,
  amount,
  rows,
  needsReview,
  reviewReason,
  onClose,
}: PaymentReceivedSectionProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const { balance, retry } = useInvoiceBalance(facilityId, invoice.id);
  const number = invoice.number?.trim();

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
          amount={amount}
          rows={rows}
          balance={balance}
          onRetryBalance={retry}
          autoFocusTitle
        >
          {needsReview && (
            <Alert variant="warning" role="status">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertTitle>{t("needs_review")}</AlertTitle>
              <AlertDescription className="whitespace-pre-line">
                {reviewReason || t("needs_review_description")}
              </AlertDescription>
            </Alert>
          )}
        </PaymentSuccessView>
      </SheetBody>
      <SheetFooter>
        <div className="flex w-full items-center justify-between gap-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            <XIcon aria-hidden="true" />
            <span className="underline">{t("close")}</span>
          </Button>
          {/* a link, as the host's receipt has it: it can open in a new tab */}
          <Button
            variant="outline"
            render={
              <Link
                to="/facility/$facilityId/billing/invoice/$invoiceId/print"
                params={{ facilityId, invoiceId: invoice.id }}
              />
            }
          >
            <PrinterIcon aria-hidden="true" />
            {t("print_receipt")}
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}
