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
import { formatINR } from "@/lib/money";
import { PAYMENT_LINKS_QUERY_KEY } from "@/lib/queryKeys";
import { PaymentRecord } from "@/types/payment_link";

/** The invoice's links that can still be paid, newest first; nothing when none. */
export function PendingPaymentLinks({
  invoiceId,
  onOpen,
}: {
  invoiceId: string;
  onOpen: (record: PaymentRecord) => void;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const headingId = useId();

  const { data, isLoading, error, refetch, isFetching } = useQuery<
    { count: number; results: PaymentRecord[] },
    APIError
  >({
    queryKey: [PAYMENT_LINKS_QUERY_KEY, invoiceId],
    queryFn: () => apis.payment_links.list(invoiceId, "created,partially_paid"),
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
        title={t("payment_links_load_failed")}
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
        {t("existing_payment_links")}
      </h3>
      <ItemGroup className="gap-2">
        {records.map((record) => (
          <Item key={record.id} role="listitem" variant="outline" size="sm">
            <ItemContent>
              <ItemTitle className="flex-wrap">
                <MonetaryDisplay amount={record.amount} />
                <StatusBadge status={record.status} size="sm" />
                {record.needs_review && (
                  <Badge variant="warning" size="sm">
                    {t("needs_review")}
                  </Badge>
                )}
              </ItemTitle>
              <ItemDescription>
                <ExpiryText expiresAt={record.expires_at} relativeOnly />
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={t("view_payment_link_for", {
                  amount: formatINR(record.amount),
                })}
                onClick={() => onOpen(record)}
              >
                {t("view")}
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
      <p className="text-xs text-muted-foreground">{t("pending_links_hint")}</p>
    </section>
  );
}
