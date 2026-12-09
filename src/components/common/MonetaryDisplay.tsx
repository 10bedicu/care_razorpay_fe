import { ComponentProps, ReactNode } from "react";

import { Amount, fixed2, formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";

type MonetaryDisplayProps = Omit<ComponentProps<"data">, "children"> & {
  /** Rupees, best as the decimal string CARE sends. */
  amount: Amount;
  /** Shown when `amount` is missing or not a number. */
  fallback?: ReactNode;
};

/** An amount in rupees, as the host shows it ("₹1,23,456.50"). */
export function MonetaryDisplay({
  amount,
  fallback = "-",
  className,
  ...props
}: MonetaryDisplayProps) {
  const value = fixed2(amount);
  if (!value) {
    return <>{fallback}</>;
  }

  return (
    <data
      data-slot="monetary-value"
      value={value}
      className={cn("tabular-nums", className)}
      {...props}
    >
      {formatINR(value)}
    </data>
  );
}
