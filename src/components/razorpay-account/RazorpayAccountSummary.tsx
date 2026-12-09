import { CircleCheckIcon, CircleOffIcon, LandmarkIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Badge } from "@/components/ui/badge";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { I18NNAMESPACE } from "@/lib/constants";
import { RazorpayAccount } from "@/types/razorpay_account";

/** The linked account as Razorpay last described it. */
export function RazorpayAccountSummary({
  account,
}: {
  account: RazorpayAccount;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const metadata = account.metadata ?? {};
  const details = [
    {
      label: t("customer_facing_business_name"),
      value: metadata.customer_facing_business_name,
    },
    { label: t("contact_email"), value: metadata.email },
  ].filter((detail) => detail.value);

  return (
    <div className="flex flex-col gap-3">
      <ItemGroup>
        <Item role="listitem" variant="outline">
          <ItemMedia variant="icon">
            <LandmarkIcon aria-hidden="true" />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>
              {metadata.legal_business_name || t("razorpay_account")}
            </ItemTitle>
            <ItemDescription className="font-mono">
              {account.account_id}
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            {account.is_enabled ? (
              <Badge variant="success">
                <CircleCheckIcon aria-hidden="true" />
                {t("payment_collection_enabled")}
              </Badge>
            ) : (
              <Badge variant="secondary">
                <CircleOffIcon aria-hidden="true" />
                {t("payment_collection_disabled")}
              </Badge>
            )}
          </ItemActions>
        </Item>
      </ItemGroup>
      {details.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-1 text-sm">
          {details.map((detail) => (
            <div key={detail.label} className="contents">
              <dt className="text-muted-foreground">{detail.label}</dt>
              <dd className="min-w-0 font-medium break-all">{detail.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
