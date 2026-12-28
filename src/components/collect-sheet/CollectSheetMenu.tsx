import { ChevronDownIcon } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  LinkAndQrRows,
  RazorpayMethod,
} from "@/components/payment-options/LinkAndQrRows";
import { PosCollectRow } from "@/components/pos/PosCollectOption";
import { PosErrorBoundary } from "@/components/pos/PosErrorBoundary";
import { buttonVariants } from "@/components/ui/button";
import { stopKeyDownPropagation } from "@/components/ui/host-menu-guard";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { usePosCollect } from "@/hooks/usePosCollect";
import {
  CARRIED_FIELDS,
  CollectDraft,
  collectDraftFromForm,
} from "@/lib/collectDraft";
import { I18NNAMESPACE } from "@/lib/constants";
import { PluginConfig } from "@/lib/pluginConfig";
import { HostForm } from "@/lib/sheetTree";
import { cn } from "@/lib/utils";
import { HostInvoice } from "@/types/invoice";

// the forms and their pickers load with the first method picked
const CollectSheetFlows = lazy(
  () => import("@/components/collect-sheet/CollectSheetFlows"),
);

type CollectSheetMenuProps = {
  facilityId: string;
  invoice: HostInvoice;
  config: PluginConfig;
  /** The host's Collect payment form. */
  form: HostForm;
  /** The host's form is recording a payment, or is not ready to. */
  disabled: boolean;
  /** The method picked, while its sheet is open. */
  active: RazorpayMethod | null;
  /** The host's form as it was filled when that method was picked. */
  draft: CollectDraft | null;
  onPick: (method: RazorpayMethod, draft: CollectDraft) => void;
  /** The method's sheet was closed. */
  onClose: () => void;
};

/**
 * The menu button beside Record payment in the host's Collect payment sheet,
 * as on the invoice page: the same rows, opening the same sheets, over the
 * host's. Picking a row has the host's form check the fields that are carried
 * over (a location may be required) and, when they stand, hands them on with
 * the method.
 */
export default function CollectSheetMenu({
  facilityId,
  invoice,
  config,
  form,
  disabled,
  active,
  draft,
  onPick,
  onClose,
}: CollectSheetMenuProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const pick = async (method: RazorpayMethod) => {
    setOpen(false);
    // a check that cannot run stops nothing: the backend checks again
    const valid = await form.trigger(CARRIED_FIELDS).catch(() => true);
    if (!valid) {
      // as the host's own submit does: its first message into view
      requestAnimationFrame(() => {
        triggerRef.current
          ?.closest("form")
          ?.querySelector("[data-slot='form-message']")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }
    onPick(method, collectDraftFromForm(form.getValues()));
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          ref={triggerRef}
          disabled={disabled}
          aria-label={t("collect_sheet__more_methods")}
          className={cn(
            buttonVariants({ variant: "outline_primary", size: "icon" }),
            "rounded-l-none border-l-0",
          )}
        >
          <ChevronDownIcon aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="end"
          // the host's menu popup: as narrow as its longest row
          className="w-min min-w-32 gap-0 p-1 shadow-md"
          // keys pressed in the menu stay out of the host's shortcuts, one of
          // which (Shift+Enter) records the payment
          onKeyDown={stopKeyDownPropagation()}
        >
          <LinkAndQrRows
            facilityId={facilityId}
            onSelect={(method) => void pick(method)}
          />
          <PosErrorBoundary>
            <PosMenuRow
              facilityId={facilityId}
              invoiceId={invoice.id}
              onSelect={() => void pick("pos")}
            />
          </PosErrorBoundary>
        </PopoverContent>
      </Popover>
      {active !== null && (
        <Suspense fallback={null}>
          <CollectSheetFlows
            facilityId={facilityId}
            invoice={invoice}
            config={config}
            active={active}
            draft={draft}
            onClose={onClose}
          />
        </Suspense>
      )}
    </>
  );
}

/** The POS row: the invoice's POS state is read while the menu is open. */
function PosMenuRow({
  facilityId,
  invoiceId,
  onSelect,
}: {
  facilityId: string;
  invoiceId: string;
  onSelect: () => void;
}) {
  const collect = usePosCollect({ facilityId, invoiceId, open: false });
  return <PosCollectRow collect={collect} onSelect={onSelect} />;
}
