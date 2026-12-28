import { FC, useMemo, useState } from "react";

import { RazorpayScope } from "@/components/RazorpayScope";
import { PaymentLinkSheet } from "@/components/payment-link/PaymentLinkSheet";
import {
  LinkAndQrRows,
  RazorpayMethod,
} from "@/components/payment-options/LinkAndQrRows";
import { PosCollectOption } from "@/components/pos/PosCollectOption";
import { PosErrorBoundary } from "@/components/pos/PosErrorBoundary";
import { QRCodeSheet } from "@/components/qr-code/QRCodeSheet";
import { resolveConfig } from "@/lib/pluginConfig";
import { HostInvoice } from "@/types/invoice";
import { WithMeta } from "@/types/meta";

export type InvoiceRecordPaymentOptionsProps = {
  facilityId: string;
  invoice: HostInvoice;
};

const InvoiceRecordPaymentOptions: FC<
  WithMeta<InvoiceRecordPaymentOptionsProps>
> = ({ facilityId, invoice, __meta }) => {
  const [active, setActive] = useState<RazorpayMethod | null>(null);
  const config = useMemo(() => resolveConfig(__meta?.config), [__meta]);

  const sheetProps = (sheet: RazorpayMethod) => ({
    open: active === sheet,
    onOpenChange: (open: boolean) =>
      setActive((current) =>
        open ? sheet : current === sheet ? null : current
      ),
  });

  return (
    <RazorpayScope>
      {/* Rows in the invoice's "Record payment" menu. */}
      <LinkAndQrRows facilityId={facilityId} onSelect={setActive} />
      {/* POS needs no Razorpay account, and a fault in it stays in its row */}
      <PosErrorBoundary>
        <PosCollectOption
          facilityId={facilityId}
          invoice={invoice}
          {...sheetProps("pos")}
        />
      </PosErrorBoundary>

      <PaymentLinkSheet
        facilityId={facilityId}
        invoice={invoice}
        config={config}
        {...sheetProps("link")}
      />
      <QRCodeSheet
        facilityId={facilityId}
        invoice={invoice}
        config={config}
        {...sheetProps("qr")}
      />
    </RazorpayScope>
  );
};

export default InvoiceRecordPaymentOptions;
