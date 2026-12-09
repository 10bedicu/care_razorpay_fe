import { ComponentProps, ReactNode } from "react";

import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type HostMenuItemProps = ComponentProps<"button"> & {
  variant?: "default" | "destructive";
  loading?: boolean;
  /** A second, smaller line: what the row does, or why it is disabled. */
  description?: ReactNode;
};

/**
 * A row for the host's dropdown menus. The plugin renders inside the host's
 * menu popup, where the host's own `DropdownMenuItem` is out of reach, so this
 * is a plain button that looks like one (care_fe `ui/dropdown-menu`).
 */
export function HostMenuItem({
  variant = "default",
  loading = false,
  disabled,
  description,
  className,
  children,
  onClick,
  ...props
}: HostMenuItemProps) {
  // The native `disabled` dims the whole row and takes it out of reach, which
  // hides the reason it is disabled. With a reason to show, the row stays
  // reachable and only stops acting.
  const explained = Boolean(disabled && description);

  const label = (
    <>
      {loading && <Spinner aria-hidden="true" />}
      {children}
    </>
  );

  return (
    <button
      type="button"
      data-variant={variant}
      disabled={explained ? undefined : disabled || loading}
      aria-disabled={explained || undefined}
      onClick={explained ? undefined : onClick}
      className={cn(
        "relative flex min-h-11 w-full cursor-default items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-sm whitespace-nowrap outline-hidden select-none focus-visible:bg-accent focus-visible:text-accent-foreground disabled:pointer-events-none disabled:opacity-50 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus-visible:bg-destructive/10 md:min-h-10 md:px-2 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        !explained &&
          "hover:bg-accent hover:text-accent-foreground data-[variant=destructive]:hover:bg-destructive/10 data-[variant=destructive]:hover:text-destructive",
        className,
      )}
      {...props}
    >
      {description ? (
        <span className="flex min-w-0 flex-col gap-0.5">
          <span
            className={cn("flex items-center gap-2", explained && "opacity-50")}
          >
            {label}
          </span>
          <span className="text-xs whitespace-normal text-muted-foreground">
            {description}
          </span>
        </span>
      ) : (
        label
      )}
    </button>
  );
}
