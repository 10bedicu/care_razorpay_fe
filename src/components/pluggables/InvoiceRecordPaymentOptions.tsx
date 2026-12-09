import { FC, useMemo, useState } from "react";
import { Link2Icon, QrCodeIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { RazorpayScope } from "@/components/RazorpayScope";
import { HostMenuItem } from "@/components/common/HostMenuItem";
import { PaymentLinkSheet } from "@/components/payment-link/PaymentLinkSheet";
import { PosCollectOption } from "@/components/pos/PosCollectOption";
import { PosErrorBoundary } from "@/components/pos/PosErrorBoundary";
import { QRCodeSheet } from "@/components/qr-code/QRCodeSheet";
import { useRazorpayAccount } from "@/hooks/useRazorpayAccount";
import { I18NNAMESPACE } from "@/lib/constants";
import { resolveConfig } from "@/lib/pluginConfig";
import { HostInvoice } from "@/types/invoice";
import { WithMeta } from "@/types/meta";

export type InvoiceRecordPaymentOptionsProps = {
  facilityId: string;
  invoice: HostInvoice;
};

type PaymentSheet = "link" | "qr" | "pos";

const InvoiceRecordPaymentOptions: FC<
  WithMeta<InvoiceRecordPaymentOptionsProps>
> = ({ facilityId, invoice, __meta }) => {
  const { t } = useTranslation(I18NNAMESPACE);
  const [active, setActive] = useState<PaymentSheet | null>(null);
  const config = useMemo(() => resolveConfig(__meta?.config), [__meta]);

  // `null` when no account is linked; `undefined` while loading and when the
  // check failed.
  const { data: razorpayAccount, isLoading: isLoadingRazorpayAccount } =
    useRazorpayAccount(facilityId);

  const disabled = !razorpayAccount?.is_enabled;
  const disabledReason = isLoadingRazorpayAccount
    ? undefined
    : razorpayAccount === undefined
    ? t("razorpay_account_check_failed")
    : razorpayAccount === null
    ? t("razorpay_disabled_reason_no_account")
    : !razorpayAccount.is_enabled
    ? t("razorpay_disabled_reason_payments_disabled")
    : undefined;

  const sheetProps = (sheet: PaymentSheet) => ({
    open: active === sheet,
    onOpenChange: (open: boolean) =>
      setActive((current) =>
        open ? sheet : current === sheet ? null : current
      ),
  });

  return (
    <RazorpayScope>
      {/* Rows in the invoice's "Record payment" menu. */}
      <HostMenuItem
        disabled={disabled}
        description={disabledReason}
        onClick={() => setActive("link")}
      >
        <Link2Icon className="text-muted-foreground" aria-hidden="true" />
        {t("collect_payment_via_razorpay_link")}
      </HostMenuItem>
      <HostMenuItem
        disabled={disabled}
        description={disabledReason}
        onClick={() => setActive("qr")}
      >
        <QrCodeIcon className="text-muted-foreground" aria-hidden="true" />
        {t("collect_payment_via_razorpay_qr_code")}
      </HostMenuItem>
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
