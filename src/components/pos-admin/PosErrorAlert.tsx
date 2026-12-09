import { CircleAlertIcon } from "lucide-react";
import { ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { I18NNAMESPACE } from "@/lib/constants";
import { isKnownPosErrorCode, PosErrorInfo, posErrorText } from "@/lib/pos/errors";

type PosErrorAlertProps = {
  /** From `describePosError(error, "admin")`. */
  info: PosErrorInfo;
  title: ReactNode;
  action?: ReactNode;
  /**
   * Scrolls the alert into view when it appears or `error` changes: for the
   * failure of what the user just did, in a scrolling body.
   */
  reveal?: boolean;
  /** The failure itself (stable per failure); `info` is often rebuilt each render. */
  error?: unknown;
  /** Text that fits the action better than the code's own, in its place. */
  message?: ReactNode;
};

/**
 * A refused terminal or credentials request, inline: the sheet lives in a
 * host menu that a toast click would close. A code this plugin has no text
 * for also shows the server's own message.
 */
export function PosErrorAlert({
  info,
  title,
  action,
  reveal = true,
  error,
  message,
}: PosErrorAlertProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const ref = useRef<HTMLDivElement>(null);
  const failure = error ?? info;

  useEffect(() => {
    if (reveal) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [reveal, failure]);

  const unknown =
    !message && !isKnownPosErrorCode(info.code, "admin") && !!info.detail;

  return (
    <Alert
      ref={ref}
      variant="destructive"
      layout={action ? "horizontal" : "vertical"}
      data-error-code={info.code}
    >
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {message ?? posErrorText(t, info)}
        {unknown && <span className="block">{info.detail}</span>}
      </AlertDescription>
      {action && <AlertAction>{action}</AlertAction>}
    </Alert>
  );
}
