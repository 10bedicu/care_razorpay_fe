import { CircleAlertIcon } from "lucide-react";
import { ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { APIError, errorCode, errorMessage } from "@/apis/request";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { I18NNAMESPACE } from "@/lib/constants";

type RequestErrorAlertProps = {
  error: unknown;
  title: ReactNode;
  /** Shown instead of the server's message for 423 (busy) and 503 (slow). */
  busyMessage?: ReactNode;
  /** `status` for a failure that was there when the view opened. */
  role?: "alert" | "status";
  action?: ReactNode;
  /**
   * Scrolls the alert into view when it appears or the error changes: for the
   * failure of what the user just did, when the alert sits in a scrolling
   * body away from the button that did it.
   */
  reveal?: boolean;
};

/**
 * A failed request, inline: the plugin's overlays live in a host menu that a
 * toast click would close. The server's message is shown when it sent one.
 */
export function RequestErrorAlert({
  error,
  title,
  busyMessage,
  role = "alert",
  action,
  reveal = false,
}: RequestErrorAlertProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reveal) {
      ref.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [reveal, error]);
  const status = error instanceof APIError ? error.status : undefined;

  const description =
    errorCode(error) === "network"
      ? t("network_error")
      : busyMessage && (status === 423 || status === 503)
        ? busyMessage
        : errorMessage(error, t("something_went_wrong"));

  return (
    <Alert
      ref={ref}
      variant="destructive"
      role={role}
      layout={action ? "horizontal" : "vertical"}
    >
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
      {action && <AlertAction>{action}</AlertAction>}
    </Alert>
  );
}
