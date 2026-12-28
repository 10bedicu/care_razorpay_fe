import { Link2Icon, QrCodeIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { HostMenuItem } from "@/components/common/HostMenuItem";
import { useRazorpayAccount } from "@/hooks/useRazorpayAccount";
import { I18NNAMESPACE } from "@/lib/constants";

/** A way to collect an invoice's payment through Razorpay. */
export type RazorpayMethod = "link" | "qr" | "pos";

type LinkAndQrRowsProps = {
  facilityId: string;
  onSelect: (method: "link" | "qr") => void;
};

/**
 * The "payment link" and "QR code" rows of a menu of payment options. Both
 * need the facility's Razorpay account: without one they stay, disabled, and
 * say why.
 */
export function LinkAndQrRows({ facilityId, onSelect }: LinkAndQrRowsProps) {
  const { t } = useTranslation(I18NNAMESPACE);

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

  return (
    <>
      <HostMenuItem
        disabled={disabled}
        description={disabledReason}
        onClick={() => onSelect("link")}
      >
        <Link2Icon className="text-muted-foreground" aria-hidden="true" />
        {t("collect_payment_via_razorpay_link")}
      </HostMenuItem>
      <HostMenuItem
        disabled={disabled}
        description={disabledReason}
        onClick={() => onSelect("qr")}
      >
        <QrCodeIcon className="text-muted-foreground" aria-hidden="true" />
        {t("collect_payment_via_razorpay_qr_code")}
      </HostMenuItem>
    </>
  );
}
