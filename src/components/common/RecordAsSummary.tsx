import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { Skeleton } from "@/components/ui/skeleton";
import { I18NNAMESPACE } from "@/lib/constants";
import { LOCATION_QUERY_KEY } from "@/lib/queryKeys";
import { HostLocation } from "@/types/pos";
import { RecordAs } from "@/types/record_as";

type RecordAsSummaryProps = {
  facilityId: string;
  recordAs: RecordAs;
};

/**
 * What the host's Collect payment form was filled with, shown where a link, a
 * QR code or a POS payment is made from it: CARE records the payment this way
 * once Razorpay confirms it. Nothing when the form carried nothing over.
 */
export function RecordAsSummary({ facilityId, recordAs }: RecordAsSummaryProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const headingId = useId();
  const {
    reconciliation_type: type,
    issuer_type: issuer,
    location: locationId,
    note,
  } = recordAs;

  // the host's form holds the location's id only
  const location = useQuery<HostLocation, APIError>({
    queryKey: [LOCATION_QUERY_KEY, facilityId, locationId],
    queryFn: () => apis.locations.get(facilityId, locationId ?? ""),
    enabled: !!locationId,
    staleTime: 5 * 60_000,
    retry: false,
  });

  if (!type && !issuer && !locationId && !note) return null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-lg border border-border p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 id={headingId} className="text-sm font-semibold">
          {t("record_as__title")}
        </h3>
        <p className="text-sm text-muted-foreground">
          {t("record_as__description")}
        </p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {type && (
          <div className="contents">
            <dt className="text-muted-foreground">{t("record_as__type")}</dt>
            <dd className="min-w-0 font-medium">
              {type === "advance"
                ? t("record_as__type_advance")
                : t("record_as__type_payment")}
            </dd>
          </div>
        )}
        {issuer && (
          <div className="contents">
            <dt className="text-muted-foreground">{t("record_as__issuer")}</dt>
            <dd className="min-w-0 font-medium">
              {issuer === "insurer"
                ? t("record_as__issuer_insurer")
                : t("record_as__issuer_patient")}
            </dd>
          </div>
        )}
        {locationId && (
          <div className="contents">
            <dt className="text-muted-foreground">
              {t("record_as__location")}
            </dt>
            <dd className="min-w-0 font-medium break-words">
              {location.data ? (
                location.data.name
              ) : location.isError ? (
                // recorded all the same: only its name could not be read
                t("record_as__location_unnamed")
              ) : (
                <>
                  <Skeleton className="h-5 w-32" aria-hidden="true" />
                  <span className="sr-only">{t("loading")}</span>
                </>
              )}
            </dd>
          </div>
        )}
        {note && (
          <div className="contents">
            <dt className="text-muted-foreground">{t("record_as__note")}</dt>
            <dd className="min-w-0 font-medium break-words whitespace-pre-wrap">
              {note}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
