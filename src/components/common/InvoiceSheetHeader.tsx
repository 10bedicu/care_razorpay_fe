import { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { I18NNAMESPACE } from "@/lib/constants";
import { HostInvoice } from "@/types/invoice";

/**
 * A payment sheet's header, as the host's: the title and the invoice it is
 * for. An invoice has no number when its facility sets no numbering
 * expression; the host's payment sheet then says "Recording a payment", and
 * so does this.
 */
export function InvoiceSheetHeader({
  title,
  invoice,
}: {
  title: ReactNode;
  invoice: Pick<HostInvoice, "number">;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const number = invoice.number?.trim();

  return (
    <SheetHeader>
      <SheetTitle>{title}</SheetTitle>
      <SheetDescription>
        {number ? t("invoice_number", { number }) : t("recording_payment")}
      </SheetDescription>
    </SheetHeader>
  );
}
