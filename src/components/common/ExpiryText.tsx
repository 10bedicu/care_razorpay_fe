import { isValid } from "date-fns";
import { useTranslation } from "react-i18next";

import { I18NNAMESPACE } from "@/lib/constants";
import { formatDate } from "@/lib/utils";

/**
 * When a link or QR code expires: "Expires in 45 minutes", or with the date
 * first ("Expires 08 Dec 2026 07:30 PM (in 45 minutes)"). Past times read
 * "Expired …"; none reads "No expiry".
 */
export function ExpiryText({
  expiresAt,
  relativeOnly = false,
}: {
  expiresAt?: string | null;
  relativeOnly?: boolean;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const date = expiresAt ? new Date(expiresAt) : undefined;

  if (!date || !isValid(date)) {
    return <>{t("no_expiry")}</>;
  }

  const past = date.getTime() <= Date.now();
  const when = formatDate(date, true);
  const at = formatDate(date);
  const text = relativeOnly
    ? past
      ? t("expired_relative", { when })
      : t("expires_relative", { when })
    : past
      ? t("expired_at", { date: at, when })
      : t("expires_at", { date: at, when });

  return (
    <time dateTime={date.toISOString()} title={at}>
      {text}
    </time>
  );
}
