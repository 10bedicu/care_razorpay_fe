import {
  CircleCheckIcon,
  CircleOffIcon,
  CircleXIcon,
  ClockIcon,
  LucideIcon,
  TimerOffIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { Badge, BadgeSize, BadgeVariant } from "@/components/ui/badge";
import { I18NNAMESPACE } from "@/lib/constants";
import { PosView, posView } from "@/lib/pos/status";
import { PosPayment } from "@/types/pos";

const STYLE: Record<PosView, { variant: BadgeVariant; icon: LucideIcon }> = {
  waiting: { variant: "info", icon: ClockIcon },
  paid: { variant: "success", icon: CircleCheckIcon },
  failed: { variant: "destructive", icon: CircleXIcon },
  cancelled: { variant: "secondary", icon: CircleOffIcon },
  expired: { variant: "secondary", icon: TimerOffIcon },
  unconfirmed: { variant: "warning", icon: TriangleAlertIcon },
};

type PosStatusBadgeProps = {
  payment: Pick<PosPayment, "status" | "error_code" | "cancel_source">;
  size?: BadgeSize;
};

/** How a POS payment stands, as the sheet reads it: an icon and a label. */
export function PosStatusBadge({ payment, size }: PosStatusBadgeProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const view = posView(payment);
  const labels: Record<PosView, string> = {
    waiting: t("pos__status_waiting"),
    paid: t("pos__status_paid"),
    failed: t("pos__status_failed"),
    cancelled: t("pos__status_cancelled"),
    expired: t("pos__status_expired"),
    unconfirmed: t("pos__status_unconfirmed"),
  };
  const { variant, icon: Icon } = STYLE[view];
  return (
    <Badge variant={variant} size={size} data-status={view}>
      <Icon aria-hidden="true" />
      {labels[view]}
    </Badge>
  );
}
