import { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { MonetaryDisplay } from "@/components/common/MonetaryDisplay";
import { I18NNAMESPACE } from "@/lib/constants";
import { Amount } from "@/lib/money";
import { cn } from "@/lib/utils";

type AmountBlockProps = {
  /** The invoice total. */
  total: Amount;
  /** What is left to collect; the large figure. */
  due: Amount;
  /** Collected so far; the line is left out when not given. */
  paid?: Amount;
  /** Replaces "Amount due", e.g. for a link or QR code of a fixed amount. */
  dueLabel?: ReactNode;
  /** Shown below the figures, e.g. a progress bar. */
  children?: ReactNode;
  className?: string;
};

/** The amounts at the top of a payment sheet, laid out as the host's sheet does. */
export function AmountBlock({
  total,
  due,
  paid,
  dueLabel,
  children,
  className,
}: AmountBlockProps) {
  const { t } = useTranslation(I18NNAMESPACE);

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg border border-border bg-soft-background p-4",
        className
      )}
    >
      <dl className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-center text-sm text-muted-foreground">
        <div className="flex basis-full flex-col items-center gap-1 pb-1">
          <dt>{dueLabel ?? t("amount_due")}</dt>
          <dd className="text-3xl font-bold text-foreground">
            <MonetaryDisplay amount={due} />
          </dd>
        </div>
        <div className="flex gap-1">
          <dt>{t("invoice_total")}:</dt>
          <dd className="font-medium text-foreground">
            <MonetaryDisplay amount={total} />
          </dd>
        </div>
        {paid !== undefined && (
          <div className="flex gap-1">
            <dt>{t("amount_paid")}:</dt>
            <dd className="font-medium text-foreground">
              <MonetaryDisplay amount={paid} />
            </dd>
          </div>
        )}
      </dl>
      {children}
    </div>
  );
}
