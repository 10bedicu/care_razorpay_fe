import { CreditCardIcon } from "lucide-react";
import { Component, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { HostMenuItem } from "@/components/common/HostMenuItem";
import { I18NNAMESPACE } from "@/lib/constants";

type BoundaryProps = {
  children: ReactNode;
  fallback: ReactNode;
};

type BoundaryState = {
  failed: boolean;
};

class Boundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Keeps a fault in POS collection to its own row, so the invoice menu's
 * other rows (payment link, QR code, other plugins) keep working. The row
 * stays, disabled, with the reason. It resets when the menu is opened again,
 * which mounts the plugin afresh. A payment already sent is not affected: the
 * server follows it and records it.
 *
 * Outside a menu, pass the `fallback` to show instead of the row.
 */
export function PosErrorBoundary({
  children,
  fallback = <PosUnavailableRow />,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return <Boundary fallback={fallback}>{children}</Boundary>;
}

function PosUnavailableRow() {
  const { t } = useTranslation(I18NNAMESPACE);
  return (
    <HostMenuItem disabled description={t("pos__unavailable")}>
      <CreditCardIcon className="text-muted-foreground" aria-hidden="true" />
      {t("pos__collect_menu")}
    </HostMenuItem>
  );
}
