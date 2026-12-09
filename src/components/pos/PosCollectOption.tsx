import { CreditCardIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { HostMenuItem } from "@/components/common/HostMenuItem";
import { PosCollectSheet } from "@/components/pos/PosCollectSheet";
import { Badge } from "@/components/ui/badge";
import { usePosCollect } from "@/hooks/usePosCollect";
import { I18NNAMESPACE } from "@/lib/constants";
import { HostInvoice } from "@/types/invoice";

type PosCollectOptionProps = {
  facilityId: string;
  invoice: HostInvoice;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * The invoice menu's "Collect on POS terminal" row and its sheet. Shown to
 * users who may collect payments where POS is set up, whether or not the
 * facility has a Razorpay account (that is for links and QR codes).
 *
 * - Hidden while the POS setup loads, when it is not set up, when the user
 *   may not collect, and when the setup answers 403 or 404.
 * - Shown when the setup could not be loaded otherwise: the sheet says so
 *   and offers Retry.
 * - Disabled, with the reason, when the facility has no active terminal.
 * - "In progress" while the invoice has a payment on a terminal; that
 *   payment is followed while the menu is open, and opening the sheet
 *   shows it.
 */
export function PosCollectOption({
  facilityId,
  invoice,
  open,
  onOpenChange,
}: PosCollectOptionProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const collect = usePosCollect({ facilityId, invoiceId: invoice.id, open });
  const { access, inProgress } = collect;

  if (
    access.state === "loading" ||
    access.state === "hidden" ||
    (access.state === "ready" && !access.canCollect)
  ) {
    return null;
  }

  // a payment in progress can always be looked at, terminal or not
  const noTerminals =
    access.state === "ready" && access.activeTerminalCount === 0 && !inProgress;

  return (
    <>
      <HostMenuItem
        disabled={noTerminals}
        description={noTerminals ? t("pos__no_terminals") : undefined}
        onClick={() => onOpenChange(true)}
      >
        <CreditCardIcon className="text-muted-foreground" aria-hidden="true" />
        {t("pos__collect_menu")}
        {inProgress && (
          <Badge variant="warning" size="sm" dot className="ml-auto">
            {t("pos__in_progress")}
          </Badge>
        )}
      </HostMenuItem>
      <PosCollectSheet
        facilityId={facilityId}
        invoice={invoice}
        open={open}
        onOpenChange={onOpenChange}
        collect={collect}
      />
    </>
  );
}
