import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { InvoiceSheetHeader } from "@/components/common/InvoiceSheetHeader";
import { PaymentReceivedSection } from "@/components/common/PaymentReceivedSection";
import {
  CreatePaymentLinkForm,
  LinkNotification,
} from "@/components/payment-link/CreatePaymentLinkForm";
import {
  LinkOrigin,
  PaymentLinkDetails,
} from "@/components/payment-link/PaymentLinkDetails";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { CollectDraft } from "@/lib/collectDraft";
import { I18NNAMESPACE } from "@/lib/constants";
import { PluginConfig } from "@/lib/pluginConfig";
import { PAYMENT_LINKS_QUERY_KEY } from "@/lib/queryKeys";
import { HostInvoice } from "@/types/invoice";
import {
  PaymentLinkView,
  paymentLinkViewFromRecord,
} from "@/types/payment_link";

type PaymentLinkSheetProps = {
  facilityId: string;
  invoice: HostInvoice;
  config: PluginConfig;
  /** The host's Collect payment form as it was filled, when opened from it. */
  draft?: CollectDraft | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type LinkSheetView =
  | { kind: "form"; returning: boolean }
  | {
      kind: "link";
      link: PaymentLinkView;
      origin: LinkOrigin;
      notification?: LinkNotification;
    }
  | { kind: "paid"; link: PaymentLinkView };

export function PaymentLinkSheet({
  facilityId,
  invoice,
  config,
  draft,
  open,
  onOpenChange,
}: PaymentLinkSheetProps) {
  const { t } = useTranslation(I18NNAMESPACE);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="md" className="overflow-hidden">
        <InvoiceSheetHeader
          title={t("collect_payment_via_razorpay_link")}
          invoice={invoice}
        />
        {/* Unmounted with the sheet, so every opening starts at the form. */}
        <PaymentLinkFlow
          facilityId={facilityId}
          invoice={invoice}
          config={config}
          draft={draft}
          onClose={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
}

function PaymentLinkFlow({
  facilityId,
  invoice,
  config,
  draft,
  onClose,
}: Omit<PaymentLinkSheetProps, "open" | "onOpenChange"> & {
  onClose: () => void;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const queryClient = useQueryClient();
  const [view, setView] = useState<LinkSheetView>({
    kind: "form",
    returning: false,
  });

  const back = useCallback(
    () => setView({ kind: "form", returning: true }),
    []
  );
  const paid = useCallback(
    (link: PaymentLinkView) => setView({ kind: "paid", link }),
    []
  );

  switch (view.kind) {
    case "form":
      return (
        <CreatePaymentLinkForm
          facilityId={facilityId}
          invoice={invoice}
          config={config}
          recordAs={draft?.recordAs}
          focusHeading={view.returning}
          onCreated={(link, origin, notification) => {
            void queryClient.invalidateQueries({
              queryKey: [PAYMENT_LINKS_QUERY_KEY, invoice.id],
            });
            setView({ kind: "link", link, origin, notification });
          }}
          onOpenRecord={(record) =>
            setView({
              kind: "link",
              link: paymentLinkViewFromRecord(record),
              origin: "opened",
            })
          }
          onCancel={onClose}
        />
      );
    case "link":
      return (
        <PaymentLinkDetails
          key={view.link.id}
          invoice={invoice}
          initial={view.link}
          origin={view.origin}
          notification={view.notification}
          onPaid={paid}
          onBack={back}
        />
      );
    case "paid":
      return (
        <PaymentReceivedSection
          facilityId={facilityId}
          invoice={invoice}
          amount={
            view.link.amount_paid > 0 ? view.link.amount_paid : view.link.amount
          }
          rows={[
            { label: t("payment_method"), value: t("method_payment_link") },
            { label: t("payment_id"), value: view.link.reference, mono: true },
            { label: t("payment_link_id"), value: view.link.id, mono: true },
          ]}
          needsReview={view.link.needs_review}
          reviewReason={view.link.review_reason}
          onClose={onClose}
        />
      );
  }
}
