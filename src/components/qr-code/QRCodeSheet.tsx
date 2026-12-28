import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { InvoiceSheetHeader } from "@/components/common/InvoiceSheetHeader";
import { PaymentReceivedSection } from "@/components/common/PaymentReceivedSection";
import {
  CreateQRCodeForm,
  CreateQRCodeResult,
} from "@/components/qr-code/CreateQRCodeForm";
import { QRCodeDetails, QROrigin } from "@/components/qr-code/QRCodeDetails";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { CollectDraft } from "@/lib/collectDraft";
import { I18NNAMESPACE } from "@/lib/constants";
import { defaultExpiry, QR_CODE_MIN_LEAD_MS } from "@/lib/expiry";
import { createOrigin, qrState } from "@/lib/paymentState";
import { PluginConfig } from "@/lib/pluginConfig";
import { QR_CODES_QUERY_KEY } from "@/lib/queryKeys";
import { HostInvoice } from "@/types/invoice";
import {
  CreateQRCodeBody,
  qrCodeBody,
  QRCodeView,
  qrCodeViewFromGateway,
  qrCodeViewFromRecord,
} from "@/types/qr-code";

type QRCodeSheetProps = {
  facilityId: string;
  invoice: HostInvoice;
  config: PluginConfig;
  /** The host's Collect payment form as it was filled, when opened from it. */
  draft?: CollectDraft | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type QRSheetView =
  | { kind: "form"; returning: boolean }
  | { kind: "qr"; qr: QRCodeView; origin: QROrigin }
  | { kind: "paid"; qr: QRCodeView };

export function QRCodeSheet({
  facilityId,
  invoice,
  config,
  draft,
  open,
  onOpenChange,
}: QRCodeSheetProps) {
  const { t } = useTranslation(I18NNAMESPACE);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="md" className="overflow-hidden">
        <InvoiceSheetHeader
          title={t("collect_payment_via_razorpay_qr_code")}
          invoice={invoice}
        />
        {/* Unmounted with the sheet, so every opening starts at the form. */}
        <QRCodeFlow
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

function QRCodeFlow({
  facilityId,
  invoice,
  config,
  draft,
  onClose,
}: Omit<QRCodeSheetProps, "open" | "onOpenChange"> & {
  onClose: () => void;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const queryClient = useQueryClient();
  const recordAs = draft?.recordAs;
  const [view, setView] = useState<QRSheetView>({
    kind: "form",
    returning: false,
  });

  const create = useMutation<CreateQRCodeResult, APIError, CreateQRCodeBody>({
    mutationFn: async (body) => {
      const created = await apis.qr_codes.create(body);
      if (
        created.status !== 200 ||
        qrState(qrCodeViewFromGateway(created.data)) !== "paid"
      ) {
        return created;
      }
      // The answer is Razorpay's QR code alone; whether the payment it
      // credited needs review is on CARE's record. When CARE cannot be asked,
      // the receipt shows without the flag.
      const record = await apis.qr_codes
        .list(body.invoice_id)
        .then(({ results }) =>
          results.find((result) => result.qr_id === created.data.id)
        )
        .catch(() => undefined);
      return { ...created, record };
    },
    networkMode: "always",
    onSuccess: ({ data, status, record }) => {
      void queryClient.invalidateQueries({
        queryKey: [QR_CODES_QUERY_KEY, invoice.id],
      });
      const qr = qrCodeViewFromGateway(data, record);
      // A 200 can be the invoice's QR code closed with a payment this request
      // recorded: then there is nothing left to scan.
      setView(
        qrState(qr) === "paid"
          ? { kind: "paid", qr }
          : { kind: "qr", qr, origin: createOrigin(status) }
      );
    },
  });

  const { reset } = create;
  const back = useCallback(() => {
    reset();
    setView({ kind: "form", returning: true });
  }, [reset]);
  const paid = useCallback(
    (qr: QRCodeView) => setView({ kind: "paid", qr }),
    []
  );

  switch (view.kind) {
    case "form":
      return (
        <CreateQRCodeForm
          facilityId={facilityId}
          invoice={invoice}
          config={config}
          recordAs={recordAs}
          create={create}
          focusHeading={view.returning}
          onOpenRecord={(record) =>
            setView({
              kind: "qr",
              qr: qrCodeViewFromRecord(record),
              origin: "opened",
            })
          }
          onCancel={onClose}
        />
      );
    case "qr":
      return (
        <QRCodeDetails
          key={view.qr.id}
          invoice={invoice}
          initial={view.qr}
          origin={view.origin}
          autoRefreshMs={config.qrAutoRefreshMs}
          onPaid={paid}
          onBack={back}
          onRegenerate={() =>
            create.mutate(
              qrCodeBody(
                invoice.id,
                defaultExpiry(config.qrCodeExpiryMs, QR_CODE_MIN_LEAD_MS),
                recordAs
              )
            )
          }
          regenerating={create.isPending}
          regenerateError={create.error}
        />
      );
    case "paid":
      return (
        <PaymentReceivedSection
          facilityId={facilityId}
          invoice={invoice}
          amount={view.qr.payments_amount_received}
          rows={[
            { label: t("payment_method"), value: t("method_qr_code") },
            { label: t("qr_code_id"), value: view.qr.id, mono: true },
          ]}
          needsReview={view.qr.needs_review}
          reviewReason={view.qr.review_reason}
          onClose={onClose}
        />
      );
  }
}
