import { zodResolver } from "@hookform/resolvers/zod";
import { UseMutationResult } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { APIError, fieldErrors } from "@/apis/request";
import { AmountBlock } from "@/components/common/AmountBlock";
import { RecordAsSummary } from "@/components/common/RecordAsSummary";
import { RequestErrorAlert } from "@/components/common/RequestErrorAlert";
import { ActiveQRCodes } from "@/components/qr-code/ActiveQRCodes";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { I18NNAMESPACE } from "@/lib/constants";
import {
  defaultExpiry,
  isExpiryTooSoon,
  leadMinutes,
  QR_CODE_MIN_LEAD_MS,
} from "@/lib/expiry";
import { amountDue, amountPaid, isPositive } from "@/lib/money";
import { PluginConfig } from "@/lib/pluginConfig";
import { HostInvoice } from "@/types/invoice";
import {
  CreateQRCodeBody,
  QRCode,
  qrCodeBody,
  QRCodeRecord,
} from "@/types/qr-code";
import { RecordAs } from "@/types/record_as";

/** What create answered, with CARE's record when the answer was a payment. */
export type CreateQRCodeResult = {
  data: QRCode;
  status: number;
  record?: QRCodeRecord;
};

export type CreateQRCodeMutation = UseMutationResult<
  CreateQRCodeResult,
  APIError,
  CreateQRCodeBody
>;

type CreateQRCodeFormProps = {
  facilityId: string;
  invoice: HostInvoice;
  config: PluginConfig;
  /** How CARE records the payment, when the host's Collect payment form was filled for it. */
  recordAs?: RecordAs;
  /** Owned by the sheet, which also offers a new QR code once one closes. */
  create: CreateQRCodeMutation;
  focusHeading?: boolean;
  onOpenRecord: (record: QRCodeRecord) => void;
  onCancel: () => void;
};

const qrFormSchema = (expiryTooSoon: string) =>
  z.object({ closes_at: z.date().optional() }).superRefine((data, ctx) => {
    if (
      data.closes_at &&
      isExpiryTooSoon(data.closes_at, QR_CODE_MIN_LEAD_MS)
    ) {
      ctx.addIssue({
        path: ["closes_at"],
        code: "custom",
        message: expiryTooSoon,
      });
    }
  });

type QRFormValues = z.infer<ReturnType<typeof qrFormSchema>>;

/** The QR sheet's first view: what is due, open QR codes, and a new one. */
export function CreateQRCodeForm({
  facilityId,
  invoice,
  config,
  recordAs,
  create,
  focusHeading = false,
  onOpenRecord,
  onCancel,
}: CreateQRCodeFormProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const minutes = leadMinutes(QR_CODE_MIN_LEAD_MS);
  const [openedAt] = useState(() => new Date());

  const schema = useMemo(
    () => qrFormSchema(t("expiry_too_soon", { minutes })),
    [t, minutes]
  );

  const freshExpiry = () =>
    defaultExpiry(config.qrCodeExpiryMs, QR_CODE_MIN_LEAD_MS);

  const form = useForm<QRFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { closes_at: freshExpiry() },
  });

  useEffect(() => {
    if (focusHeading) {
      headingRef.current?.focus();
    }
  }, [focusHeading]);

  const due = amountDue(invoice);
  const nothingDue = !isPositive(due);
  const paid = amountPaid(invoice);

  function onSubmit(values: QRFormValues) {
    create.mutate(qrCodeBody(invoice.id, values.closes_at, recordAs), {
      onError: (error) => {
        const closesAt = fieldErrors(error).find(
          ({ field }) => field === "closes_at"
        );
        if (closesAt) {
          form.setError(
            "closes_at",
            { message: closesAt.message },
            { shouldFocus: true }
          );
        }
      },
    });
  }

  // an error the expiry field shows needs no alert as well
  const createError =
    create.error &&
    !fieldErrors(create.error).some(({ field }) => field === "closes_at")
      ? create.error
      : null;

  return (
    <Form {...form}>
      <form
        onSubmit={(event) => {
          event.stopPropagation();
          // The default is counted from when the form opened; one the user
          // left alone moves with the clock, so it is never refused as too soon.
          if (!form.getFieldState("closes_at").isDirty) {
            form.resetField("closes_at", { defaultValue: freshExpiry() });
          }
          void form.handleSubmit(onSubmit)(event);
        }}
        noValidate
        className="flex min-h-0 flex-1 flex-col"
      >
        <SheetBody>
          <div className="flex flex-col gap-6">
            <AmountBlock
              total={invoice.total_gross}
              due={due}
              paid={isPositive(paid) ? paid : undefined}
            >
              <p className="text-center text-sm text-muted-foreground">
                {t("qr_code_amount_note")}
              </p>
            </AmountBlock>

            {nothingDue && (
              <Alert variant="info" role="status">
                <AlertTitle>{t("nothing_due_title")}</AlertTitle>
                <AlertDescription>
                  {t("nothing_due_description")}
                </AlertDescription>
              </Alert>
            )}

            {recordAs && (
              <RecordAsSummary facilityId={facilityId} recordAs={recordAs} />
            )}

            <ActiveQRCodes invoiceId={invoice.id} onOpen={onOpenRecord} />

            <section className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h3
                  ref={headingRef}
                  tabIndex={-1}
                  className="text-base font-semibold outline-none"
                >
                  {t("create_qr_code")}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t("razorpay_qr_code_description")}
                </p>
              </div>

              <FormField
                control={form.control}
                name="closes_at"
                render={({ field, fieldState }) => (
                  <FormItem>
                    <FormLabel>{t("expiry_time")}</FormLabel>
                    <FormControl>
                      <DateTimePicker
                        ref={field.ref}
                        value={field.value}
                        onChange={field.onChange}
                        minDate={openedAt}
                        hasError={!!fieldState.error}
                      />
                    </FormControl>
                    <FormDescription>
                      {t("qr_code_expiry_hint", { minutes })}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {createError && (
                <RequestErrorAlert
                  error={createError}
                  title={t("qr_code_creation_failed")}
                  busyMessage={t("qr_create_busy")}
                  reveal
                />
              )}
            </section>
          </div>
        </SheetBody>

        <SheetFooter>
          <div className="flex w-full justify-between gap-3">
            <Button type="button" variant="outline" onClick={onCancel}>
              {t("cancel")}
            </Button>
            <Button
              type="submit"
              loading={create.isPending}
              disabled={nothingDue}
            >
              {t("generate_qr_code")}
            </Button>
          </div>
        </SheetFooter>
      </form>
    </Form>
  );
}
