import {
  CircleCheckIcon,
  CircleDotDashedIcon,
  CircleDotIcon,
  CircleOffIcon,
  CircleXIcon,
  ClockIcon,
  LucideIcon,
  ReplaceIcon,
  TimerOffIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { Badge, BadgeSize, BadgeVariant } from "@/components/ui/badge";
import { I18NNAMESPACE } from "@/lib/constants";
import { PaymentRecordStatus } from "@/types/payment_link";
import { QRCodeStatus } from "@/types/qr-code";

/** Every status a plugin record can show. Add new ones to `STATUS_STYLE` and to the labels below. */
export type PaymentStatus = PaymentRecordStatus | QRCodeStatus;

const STATUS_STYLE: Record<
  PaymentStatus,
  { variant: BadgeVariant; icon: LucideIcon }
> = {
  created: { variant: "info", icon: ClockIcon },
  active: { variant: "info", icon: CircleDotIcon },
  partially_paid: { variant: "warning", icon: CircleDotDashedIcon },
  paid: { variant: "success", icon: CircleCheckIcon },
  expired: { variant: "secondary", icon: TimerOffIcon },
  cancelled: { variant: "secondary", icon: CircleXIcon },
  superseded: { variant: "secondary", icon: ReplaceIcon },
  closed: { variant: "secondary", icon: CircleOffIcon },
};

type StatusBadgeProps = {
  status: PaymentStatus;
  size?: BadgeSize;
  className?: string;
};

/** A record's status as a badge: always an icon and a label, never colour alone. */
export function StatusBadge({ status, size, className }: StatusBadgeProps) {
  const { t } = useTranslation(I18NNAMESPACE);

  const labels: Record<PaymentStatus, string> = {
    created: t("status_created"),
    active: t("status_active"),
    partially_paid: t("status_partially_paid"),
    paid: t("status_paid"),
    expired: t("status_expired"),
    cancelled: t("status_cancelled"),
    superseded: t("status_superseded"),
    closed: t("status_closed"),
  };

  const { variant, icon: Icon } = STATUS_STYLE[status] ?? {
    variant: "secondary",
    icon: CircleDotIcon,
  };

  return (
    <Badge
      variant={variant}
      size={size}
      className={className}
      data-status={status}
    >
      <Icon aria-hidden="true" />
      {labels[status] ?? status}
    </Badge>
  );
}
