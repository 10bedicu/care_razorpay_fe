import { CreditCardIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { HostMenuItem } from "@/components/common/HostMenuItem";
import { PosCollectSheet } from "@/components/pos/PosCollectSheet";
import { Badge } from "@/components/ui/badge";
import { PosCollect, usePosCollect } from "@/hooks/usePosCollect";
import { I18NNAMESPACE } from "@/lib/constants";
import { posCollectOffered } from "@/lib/pos/config";
import { HostInvoice } from "@/types/invoice";

type PosCollectOptionProps = {
  facilityId: string;
  invoice: HostInvoice;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type PosCollectRowProps = {
  /** The invoice's POS state (usePosCollect). */
  collect: PosCollect;
  onSelect: () => void;
};

/**
 * A menu's "Collect on POS terminal" row. Shown to users who may collect
 * payments where POS is set up, whether or not the facility has a Razorpay
 * account (that is for links and QR codes).
 *
 * - Hidden while the POS setup loads, when it is not set up, when the user
 *   may not collect, and when the setup answers 403 or 404
 *   (posCollectOffered).
 * - Shown when the setup could not be loaded otherwise: the sheet says so
 *   and offers Retry.
 * - Disabled, with the reason, when the facility has no active terminal.
 * - "In progress" while the invoice has a payment on a terminal.
 */
export function PosCollectRow({ collect, onSelect }: PosCollectRowProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const { access, inProgress } = collect;

  if (!posCollectOffered(access)) return null;

  // a payment in progress can always be looked at, terminal or not
  const noTerminals =
    access.state === "ready" && access.activeTerminalCount === 0 && !inProgress;

  return (
    <HostMenuItem
      disabled={noTerminals}
      description={noTerminals ? t("pos__no_terminals") : undefined}
      onClick={onSelect}
    >
      <CreditCardIcon className="text-muted-foreground" aria-hidden="true" />
      {t("pos__collect_menu")}
      {inProgress && (
        <Badge variant="warning" size="sm" dot className="ml-auto">
          {t("pos__in_progress")}
        </Badge>
      )}
    </HostMenuItem>
  );
}

/**
 * The invoice menu's "Collect on POS terminal" row (PosCollectRow) and its
 * sheet. A payment in progress is followed while the menu is open, and
 * opening the sheet shows it.
 */
export function PosCollectOption({
  facilityId,
  invoice,
  open,
  onOpenChange,
}: PosCollectOptionProps) {
  const collect = usePosCollect({ facilityId, invoiceId: invoice.id, open });

  if (!posCollectOffered(collect.access)) return null;

  return (
    <>
      <PosCollectRow collect={collect} onSelect={() => onOpenChange(true)} />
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
