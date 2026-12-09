import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { ExpiryText } from "@/components/common/ExpiryText";
import { MonetaryDisplay } from "@/components/common/MonetaryDisplay";
import { RequestErrorAlert } from "@/components/common/RequestErrorAlert";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { I18NNAMESPACE } from "@/lib/constants";
import { formatINR, isPositive } from "@/lib/money";
import { QR_CODES_QUERY_KEY } from "@/lib/queryKeys";
import { QRCodeRecord } from "@/types/qr-code";

/** The invoice's open QR codes, newest first; nothing when none. */
export function ActiveQRCodes({
  invoiceId,
  onOpen,
}: {
  invoiceId: string;
  onOpen: (record: QRCodeRecord) => void;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const headingId = useId();

  const { data, isLoading, error, refetch, isFetching } = useQuery<
    { count: number; results: QRCodeRecord[] },
    APIError
  >({
    queryKey: [QR_CODES_QUERY_KEY, invoiceId],
    queryFn: () => apis.qr_codes.list(invoiceId, "active"),
    enabled: !!invoiceId,
  });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2" aria-hidden="true">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <RequestErrorAlert
        error={error}
        title={t("qr_codes_load_failed")}
        role="status"
        action={
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={isFetching}
            onClick={() => void refetch()}
          >
            {t("retry")}
          </Button>
        }
      />
    );
  }

  const records = data?.results ?? [];
  if (records.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-sm font-semibold">
        {t("existing_qr_codes")}
      </h3>
      <ItemGroup className="gap-2">
        {records.map((record) => {
          const received = isPositive(record.amount_received);
          return (
            <Item key={record.id} role="listitem" variant="outline" size="sm">
              <ItemContent>
                <ItemTitle className="flex-wrap">
                  {record.amount === null ? (
                    t("any_amount")
                  ) : (
                    <MonetaryDisplay amount={record.amount} />
                  )}
                  <StatusBadge
                    status={received ? "partially_paid" : record.status}
                    size="sm"
                  />
                  {record.needs_review && (
                    <Badge variant="warning" size="sm">
                      {t("needs_review")}
                    </Badge>
                  )}
                </ItemTitle>
                <ItemDescription>
                  {received ? (
                    t("amount_received_so_far", {
                      amount: formatINR(record.amount_received),
                    })
                  ) : (
                    <ExpiryText expiresAt={record.close_by} relativeOnly />
                  )}
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={
                    record.amount === null
                      ? t("view_qr_code_any_amount")
                      : t("view_qr_code_for", {
                          amount: formatINR(record.amount),
                        })
                  }
                  onClick={() => onOpen(record)}
                >
                  {t("view")}
                </Button>
              </ItemActions>
            </Item>
          );
        })}
      </ItemGroup>
    </section>
  );
}
