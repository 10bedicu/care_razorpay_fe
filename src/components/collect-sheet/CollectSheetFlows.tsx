import { PaymentLinkSheet } from "@/components/payment-link/PaymentLinkSheet";
import { RazorpayMethod } from "@/components/payment-options/LinkAndQrRows";
import { PosCollectSheet } from "@/components/pos/PosCollectSheet";
import { PosErrorBoundary } from "@/components/pos/PosErrorBoundary";
import { QRCodeSheet } from "@/components/qr-code/QRCodeSheet";
import { usePosCollect } from "@/hooks/usePosCollect";
import { CollectDraft } from "@/lib/collectDraft";
import { PluginConfig } from "@/lib/pluginConfig";
import { HostInvoice } from "@/types/invoice";

type CollectSheetFlowsProps = {
  facilityId: string;
  invoice: HostInvoice;
  config: PluginConfig;
  /** The method picked in the host's Collect payment sheet; its sheet is open. */
  active: RazorpayMethod | null;
  /** That sheet's form as it was filled when the method was picked. */
  draft: CollectDraft | null;
  /** The open sheet was closed. */
  onClose: () => void;
};

/**
 * The Razorpay sheets opened from the host's Collect payment sheet, over it.
 * Like the rows of the invoice's menu, they are React children of the host's
 * overlay, which is what keeps a press inside them from closing it.
 */
export default function CollectSheetFlows({
  facilityId,
  invoice,
  config,
  active,
  draft,
  onClose,
}: CollectSheetFlowsProps) {
  const sheetProps = (method: RazorpayMethod) => ({
    open: active === method,
    onOpenChange: (open: boolean) => {
      if (!open && active === method) onClose();
    },
  });

  return (
    <>
      <PaymentLinkSheet
        facilityId={facilityId}
        invoice={invoice}
        config={config}
        draft={draft}
        {...sheetProps("link")}
      />
      <QRCodeSheet
        facilityId={facilityId}
        invoice={invoice}
        config={config}
        draft={draft}
        {...sheetProps("qr")}
      />
      {/* a fault in POS leaves the other two sheets working */}
      <PosErrorBoundary fallback={null}>
        <PosFlow
          facilityId={facilityId}
          invoice={invoice}
          draft={draft}
          {...sheetProps("pos")}
        />
      </PosErrorBoundary>
    </>
  );
}

function PosFlow({
  facilityId,
  invoice,
  draft,
  open,
  onOpenChange,
}: {
  facilityId: string;
  invoice: HostInvoice;
  draft: CollectDraft | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const collect = usePosCollect({ facilityId, invoiceId: invoice.id, open });
  return (
    <PosCollectSheet
      facilityId={facilityId}
      invoice={invoice}
      open={open}
      onOpenChange={onOpenChange}
      collect={collect}
      draft={draft}
    />
  );
}
