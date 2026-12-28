import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { apis } from "@/apis";
import { APIError, fieldErrors } from "@/apis/request";
import { AmountBlock } from "@/components/common/AmountBlock";
import { RecordAsSummary } from "@/components/common/RecordAsSummary";
import { RequestErrorAlert } from "@/components/common/RequestErrorAlert";
import { PendingPaymentLinks } from "@/components/payment-link/PendingPaymentLinks";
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
import { Input } from "@/components/ui/input";
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { I18NNAMESPACE } from "@/lib/constants";
import {
  defaultExpiry,
  isExpiryTooSoon,
  leadMinutes,
  PAYMENT_LINK_MIN_LEAD_MS,
} from "@/lib/expiry";
import { amountDue, amountPaid, isPositive } from "@/lib/money";
import { createOrigin, CreateOrigin } from "@/lib/paymentState";
import { PluginConfig } from "@/lib/pluginConfig";
import { normalisePhoneNumber } from "@/lib/utils";
import { HostInvoice } from "@/types/invoice";
import {
  CreatePaymentLinkBody,
  PaymentLink,
  PaymentLinkView,
  paymentLinkViewFromGateway,
  PaymentRecord,
} from "@/types/payment_link";
import { RecordAs } from "@/types/record_as";

export type LinkNotification = { sms: boolean; email: boolean };

type CreatePaymentLinkFormProps = {
  facilityId: string;
  invoice: HostInvoice;
  config: PluginConfig;
  /** How CARE records the payment, when the host's Collect payment form was filled for it. */
  recordAs?: RecordAs;
  /** Focus the form's heading on mount, when the user came back to it. */
  focusHeading?: boolean;
  onCreated: (
    link: PaymentLinkView,
    origin: CreateOrigin,
    notification: LinkNotification
  ) => void;
  onOpenRecord: (record: PaymentRecord) => void;
  onCancel: () => void;
};

// Messages are translation keys, which FormMessage translates, or text
// translated already. The email and the phone number are only checked while
// their switch is on, since their inputs are hidden otherwise. The phone
// number is checked, and sent, in the form normalisePhoneNumber gives it.
const linkFormSchema = (expiryTooSoon: string) =>
  z
    .object({
      notify_via_sms: z.boolean(),
      phone_number: z.string().transform(normalisePhoneNumber).optional(),
      notify_via_email: z.boolean(),
      email: z.string().trim().optional(),
      expires_at: z.date().optional(),
    })
    .superRefine((data, ctx) => {
      if (data.notify_via_email) {
        if (!data.email) {
          ctx.addIssue({
            path: ["email"],
            code: "custom",
            message: "email_required_for_email_notification",
          });
        } else if (!z.email().safeParse(data.email).success) {
          ctx.addIssue({
            path: ["email"],
            code: "custom",
            message: "invalid_email",
          });
        }
      }
      if (data.notify_via_sms) {
        if (!data.phone_number) {
          ctx.addIssue({
            path: ["phone_number"],
            code: "custom",
            message: "phone_required_for_sms_notification",
          });
        } else if (!z.e164().safeParse(data.phone_number).success) {
          ctx.addIssue({
            path: ["phone_number"],
            code: "custom",
            message: "invalid_phone_number",
          });
        }
      }
      if (
        data.expires_at &&
        isExpiryTooSoon(data.expires_at, PAYMENT_LINK_MIN_LEAD_MS)
      ) {
        ctx.addIssue({
          path: ["expires_at"],
          code: "custom",
          message: expiryTooSoon,
        });
      }
    });

type LinkFormValues = z.infer<ReturnType<typeof linkFormSchema>>;

const SERVER_FIELDS = ["email", "phone_number", "expires_at"] as const;

/** The server's field errors this form has a field to show them on. */
const shownFieldErrors = (error: unknown) =>
  fieldErrors(error).flatMap(({ field, message }) => {
    const name = SERVER_FIELDS.find((known) => known === field);
    return name ? [{ field: name, message }] : [];
  });

/** The link sheet's first view: what is due, unpaid links, and a new link. */
export function CreatePaymentLinkForm({
  facilityId,
  invoice,
  config,
  recordAs,
  focusHeading = false,
  onCreated,
  onOpenRecord,
  onCancel,
}: CreatePaymentLinkFormProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const minutes = leadMinutes(PAYMENT_LINK_MIN_LEAD_MS);
  const [openedAt] = useState(() => new Date());

  const schema = useMemo(
    () => linkFormSchema(t("expiry_too_soon", { minutes })),
    [t, minutes]
  );

  const freshExpiry = () =>
    defaultExpiry(config.paymentLinkExpiryMs, PAYMENT_LINK_MIN_LEAD_MS);

  const form = useForm<LinkFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      notify_via_sms: true,
      phone_number: invoice.account.patient.phone_number ?? "",
      notify_via_email: false,
      email: "",
      expires_at: freshExpiry(),
    },
  });

  const create = useMutation<
    { data: PaymentLink; status: number },
    APIError,
    CreatePaymentLinkBody
  >({
    mutationFn: apis.payment_links.create,
    networkMode: "always",
  });

  useEffect(() => {
    if (focusHeading) {
      headingRef.current?.focus();
    }
  }, [focusHeading]);

  const due = amountDue(invoice);
  const nothingDue = !isPositive(due);
  const paid = amountPaid(invoice);

  function onSubmit(values: LinkFormValues) {
    create.mutate(
      {
        invoice_id: invoice.id,
        email: values.notify_via_email ? values.email : undefined,
        phone_number: values.notify_via_sms ? values.phone_number : undefined,
        is_partial_payment_allowed: false,
        expires_at: values.expires_at?.toISOString(),
        ...(recordAs ? { record_as: recordAs } : {}),
      },
      {
        onSuccess: ({ data, status }) =>
          onCreated(paymentLinkViewFromGateway(data), createOrigin(status), {
            sms: values.notify_via_sms,
            email: values.notify_via_email,
          }),
        onError: (error) => {
          for (const { field, message } of shownFieldErrors(error)) {
            form.setError(field, { message }, { shouldFocus: true });
          }
        },
      }
    );
  }

  // errors the fields show need no alert as well
  const createError =
    create.error && shownFieldErrors(create.error).length === 0
      ? create.error
      : null;

  return (
    <Form {...form}>
      <form
        onSubmit={(event) => {
          event.stopPropagation();
          // The default is counted from when the form opened; one the user
          // left alone moves with the clock, so it is never refused as too soon.
          if (!form.getFieldState("expires_at").isDirty) {
            form.resetField("expires_at", { defaultValue: freshExpiry() });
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
                {t("payment_link_amount_note")}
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

            <PendingPaymentLinks invoiceId={invoice.id} onOpen={onOpenRecord} />

            <section className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h3
                  ref={headingRef}
                  tabIndex={-1}
                  className="text-base font-semibold outline-none"
                >
                  {t("create_payment_link")}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t("razorpay_link_description")}
                </p>
              </div>

              <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
                <FormField
                  control={form.control}
                  name="notify_via_sms"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between gap-3">
                      <div className="flex flex-col gap-0.5">
                        <FormLabel>{t("notify_via_sms")}</FormLabel>
                        <FormDescription>
                          {t("notify_via_sms_description")}
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
                {form.watch("notify_via_sms") && (
                  <FormField
                    control={form.control}
                    name="phone_number"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="sr-only">
                          {t("enter_phone_number")}
                        </FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            value={field.value ?? ""}
                            placeholder={t("enter_phone_number")}
                            type="tel"
                            autoComplete="off"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
              </div>

              <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
                <FormField
                  control={form.control}
                  name="notify_via_email"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between gap-3">
                      <div className="flex flex-col gap-0.5">
                        <FormLabel>{t("notify_via_email")}</FormLabel>
                        <FormDescription>
                          {t("notify_via_email_description")}
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
                {form.watch("notify_via_email") && (
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="sr-only">
                          {t("enter_email")}
                        </FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            value={field.value ?? ""}
                            placeholder={t("enter_email")}
                            type="email"
                            autoComplete="off"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
              </div>

              <FormField
                control={form.control}
                name="expires_at"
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
                      {t("payment_link_expiry_hint", { minutes })}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {createError && (
                <RequestErrorAlert
                  error={createError}
                  title={t("payment_link_creation_failed")}
                  busyMessage={t("payment_link_create_busy")}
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
              {t("generate_payment_link")}
            </Button>
          </div>
        </SheetFooter>
      </form>
    </Form>
  );
}
