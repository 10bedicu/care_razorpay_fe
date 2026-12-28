import { UseMutationResult } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  EqualApproximatelyIcon,
  InfoIcon,
  SendIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { APIError, errorMessage } from "@/apis/request";
import { AmountBlock } from "@/components/common/AmountBlock";
import { MonetaryDisplay } from "@/components/common/MonetaryDisplay";
import { MoneyInput } from "@/components/common/MoneyInput";
import { RecordAsSummary } from "@/components/common/RecordAsSummary";
import { PosStatusBadge } from "@/components/pos/PosStatusBadge";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useInvoiceBalance } from "@/hooks/useInvoiceBalance";
import { PosCreateRequest } from "@/hooks/usePosCollect";
import { I18NNAMESPACE } from "@/lib/constants";
import { amountDue, amountPaid, fixed2, formatINR, isPositive } from "@/lib/money";
import {
  PosDraft,
  posAmountProblem,
  posCarriedAmount,
  posCollectTerminals,
  posIsFullAmount,
  posModeFor,
  posRemainingDue,
  posResumeId,
} from "@/lib/pos/collect";
import {
  describePosError,
  posErrorKey,
  posErrorText,
  PosErrorInfo,
} from "@/lib/pos/errors";
import { posTerminalTypeLabel } from "@/lib/pos/labels";
import { pickDefaultTerminal, readLastTerminal } from "@/lib/pos/lastTerminal";
import { HostInvoice } from "@/types/invoice";
import {
  PosMode,
  PosPayment,
  PosPaymentList,
  PosTerminal,
} from "@/types/pos";
import { RecordAs } from "@/types/record_as";

type PosFormValues = {
  amount: string;
  terminal: string;
  mode: PosMode;
};

/** The form fields a refusal can point at (lib/pos/errors). */
const FORM_FIELDS: readonly (keyof PosFormValues)[] = [
  "amount",
  "terminal",
  "mode",
];

const isFormField = (field: string | undefined): field is keyof PosFormValues =>
  (FORM_FIELDS as readonly string[]).includes(field ?? "");

export type PosCreateMutation = UseMutationResult<
  PosPayment,
  APIError,
  PosCreateRequest
>;

type PosCollectFormProps = {
  facilityId: string;
  invoice: HostInvoice;
  /** The invoice's POS payments, outstanding and blocks (loaded). */
  list: PosPaymentList;
  /** The facility's terminals, as the terminal list answered; undefined while loading. */
  terminals: PosTerminal[] | undefined;
  terminalsError: APIError | null;
  onRetryTerminals: () => Promise<unknown>;
  /** The invoice has an unpaid payment link or an open QR code. */
  otherChannelsOpen: boolean;
  /** Values to start from ("Try again"); otherwise the outstanding and the last terminal. */
  draft: PosDraft | null;
  /** The amount in the host's Collect payment form, when opened from it: the amount starts there. */
  carriedAmount?: string;
  /** How CARE records the payment, when the host's Collect payment form was filled for it. */
  recordAs?: RecordAs;
  create: PosCreateMutation;
  /** Moves focus to the form's heading (coming back from another view). */
  focusHeading: boolean;
  onViewPayment: (paymentId: string) => void;
  onClose: () => void;
};

/**
 * The collect sheet's form: what is due, the invoice's recent terminal
 * payments, and a new request (amount, terminal, mode). The server checks
 * everything again. Its refusals land under the field they are about while
 * that field is a control still showing what was refused (focused, and
 * described by the message); any other refusal shows in an alert above the
 * button, naming the terminal when it is about one no longer selected. They
 * are read from the mutation, so one that arrives while the sheet is closed
 * shows when it opens again.
 */
export function PosCollectForm({
  facilityId,
  invoice,
  list,
  terminals,
  terminalsError,
  onRetryTerminals,
  otherChannelsOpen,
  draft,
  carriedAmount,
  recordAs,
  create,
  focusHeading,
  onViewPayment,
  onClose,
}: PosCollectFormProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const submitting = useRef(false);
  const modeLabelId = useId();
  const { outstanding, blocked_code: blockedCode } = list;

  const options = useMemo(() => posCollectTerminals(terminals), [terminals]);
  const free = options.filter((terminal) => !terminal.busy);
  const [remembered] = useState(() => readLastTerminal(facilityId));
  const defaultTerminal = pickDefaultTerminal(
    options,
    draft?.terminal ?? remembered
  );
  const terminalOf = (id: string) => options.find((option) => option.id === id);
  // as the form opened: what is due may change under it
  const [carried] = useState(() =>
    posCarriedAmount(carriedAmount, outstanding)
  );

  const form = useForm<PosFormValues>({
    mode: "onTouched",
    defaultValues: {
      amount: draft?.amount ?? carried ?? fixed2(outstanding),
      terminal: defaultTerminal ?? "",
      mode: draft?.mode ?? posModeFor(terminalOf(defaultTerminal ?? "")),
    },
  });
  const amount = useWatch({ control: form.control, name: "amount" });
  const terminalId = useWatch({ control: form.control, name: "terminal" });
  const selected = terminalOf(terminalId);

  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
  }, [focusHeading]);

  // --- the server's refusal of the last send ---------------------------------
  const sent = create.variables;
  const info: PosErrorInfo | null = create.error
    ? describePosError(create.error, "collect")
    : null;
  // a refusal that resumed a payment is not an error to show
  const resumed = !!info && !!posResumeId(info, invoice.id);
  const refusedField =
    info && !resumed && isFormField(info.field) ? info.field : null;
  // under its field only while that field is a real control showing what
  // was refused; a summary with nothing to choose cannot take focus
  const sameTerminal = !!sent && sent.body.terminal === terminalId;
  const fieldRefusal =
    refusedField === "amount" ||
    (refusedField === "terminal" && options.length > 1 && sameTerminal) ||
    (refusedField === "mode" &&
      sameTerminal &&
      (selected?.modes.length ?? 0) > 1)
      ? refusedField
      : null;
  const refusalText = info ? posErrorText(t, info) : "";
  // a refusal the user acted on by picking another terminal
  const [dismissedError, setDismissedError] = useState<unknown>(null);
  const formError =
    info && !resumed && !fieldRefusal && create.error !== dismissedError
      ? info
      : null;
  const refusedTerminal =
    formError && refusedField && refusedField !== "amount"
      ? (formError.payment?.terminal.name ?? sent?.terminalName ?? null)
      : null;

  // A new refusal goes under its field once, with focus there.
  const appliedError = useRef<unknown>(null);
  useEffect(() => {
    const error = create.error;
    if (!error || appliedError.current === error) return;
    appliedError.current = error;
    if (fieldRefusal) {
      form.setError(
        fieldRefusal,
        { type: "server", message: refusalText },
        { shouldFocus: true }
      );
    }
  }, [create.error, fieldRefusal, refusalText, form]);
  // A terminal or mode that moved on takes its refusal to the alert.
  useEffect(() => {
    for (const name of ["terminal", "mode"] as const) {
      if (
        name !== fieldRefusal &&
        form.getFieldState(name).error?.type === "server"
      ) {
        form.clearErrors(name);
      }
    }
  }, [fieldRefusal, form]);

  // While the amount is untouched it follows what is due, which a payment
  // elsewhere (cash, a link) may change while the form is open. An amount
  // the server refused stays, checked against what is due now, so the
  // cashier sees why nothing was sent ("Use full amount" fixes it). So does
  // one brought from "Try again" or the host's form: the cashier chose it.
  const followed = useRef(outstanding);
  useEffect(() => {
    if (followed.current === outstanding) return;
    followed.current = outstanding;
    if (draft || carried) return;
    const state = form.getFieldState("amount");
    if (state.isDirty) return;
    if (state.error) {
      void form.trigger("amount");
      return;
    }
    form.resetField("amount", { defaultValue: fixed2(outstanding) });
  }, [outstanding, draft, carried, form]);

  // Terminals arrive after the form, and their `busy` changes: keep a
  // terminal the user chose, otherwise move to the default one.
  useEffect(() => {
    const current = form.getValues("terminal");
    const chosen = form.getFieldState("terminal").isDirty;
    const option = options.find((terminal) => terminal.id === current);
    if (!option || (!chosen && option.busy)) {
      form.setValue("terminal", defaultTerminal ?? "");
    }
  }, [options, defaultTerminal, form]);

  // Another terminal: a mode the user chose (or "Try again" brought back)
  // stays if the terminal takes it; otherwise the terminal's own default.
  const modeChosen = useRef(!!draft);
  useEffect(() => {
    if (!selected) return;
    const current = form.getValues("mode");
    const mode = posModeFor(selected, modeChosen.current ? current : null);
    if (mode !== current) form.setValue("mode", mode);
  }, [selected, form]);

  // into view when a new refusal arrives, not on every render while it shows
  const shownError = formError ? create.error : null;
  useEffect(() => {
    if (shownError) alertRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [shownError]);

  const blocked = blockedCode !== null;
  const noTerminal = terminals !== undefined && free.length === 0;

  function onSubmit(values: PosFormValues) {
    if (submitting.current || create.isPending || blocked) return;
    submitting.current = true;
    create.mutate(
      {
        body: {
          invoice: invoice.id,
          terminal: values.terminal,
          amount: fixed2(values.amount),
          mode: values.mode,
          ...(recordAs ? { record_as: recordAs } : {}),
        },
        terminalName: terminalOf(values.terminal)?.name ?? "",
      },
      {
        // refusals are shown from create.error (see above)
        onSettled: () => {
          submitting.current = false;
        },
      }
    );
  }

  const amountMessages = {
    required: t("pos__amount_required"),
    min: t("pos__amount_min"),
    max: t("pos__amount_max", { amount: formatINR(outstanding) }),
  };
  const remaining = posRemainingDue(amount ?? "", outstanding);
  const validAmount = !posAmountProblem(amount ?? "", outstanding);
  const paid = amountPaid(invoice);

  return (
    <Form {...form}>
      <form
        onSubmit={(event) => {
          event.stopPropagation();
          void form.handleSubmit(onSubmit)(event);
        }}
        noValidate
        className="flex min-h-0 flex-1 flex-col"
      >
        <SheetBody>
          <div className="flex flex-col gap-6">
            <AmountBlock
              total={invoice.total_gross}
              due={outstanding}
              paid={isPositive(paid) ? paid : undefined}
            />

            {recordAs && (
              <RecordAsSummary facilityId={facilityId} recordAs={recordAs} />
            )}

            {blockedCode && (
              <Alert variant="warning" role="status">
                <TriangleAlertIcon aria-hidden="true" />
                <AlertTitle>{t("pos__blocked_title")}</AlertTitle>
                <AlertDescription>
                  {posErrorText(t, {
                    key: posErrorKey(blockedCode, "collect"),
                  })}
                  {blockedCode === "unrecorded_payment" &&
                    ` ${t("pos__blocked_unrecorded_hint")}`}
                </AlertDescription>
              </Alert>
            )}

            {otherChannelsOpen && (
              <Alert variant="info" role="status">
                <InfoIcon aria-hidden="true" />
                <AlertTitle>{t("pos__warn_other_channels_title")}</AlertTitle>
                <AlertDescription>{t("pos__warn_other_channels")}</AlertDescription>
              </Alert>
            )}

            <RecentPayments
              payments={list.results}
              onView={onViewPayment}
            />

            <section className="flex flex-col gap-4">
              <h3
                ref={headingRef}
                tabIndex={-1}
                className="text-base font-semibold outline-none"
              >
                {t("pos__new_request")}
              </h3>

              <FormField
                control={form.control}
                name="amount"
                rules={{
                  validate: (value) => {
                    const problem = posAmountProblem(value, outstanding);
                    return problem ? amountMessages[problem] : true;
                  },
                }}
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center justify-between gap-2">
                      <FormLabel>{t("pos__amount")}</FormLabel>
                      {!posIsFullAmount(field.value, outstanding) && (
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          className="h-auto px-0"
                          onClick={() => {
                            form.setValue("amount", fixed2(outstanding), {
                              shouldDirty: true,
                              shouldValidate: true,
                            });
                            // this button goes with a full amount: focus
                            // moves to the amount, not to the page
                            form.setFocus("amount");
                          }}
                        >
                          {t("pos__use_full_amount")}
                        </Button>
                      )}
                    </div>
                    <FormControl>
                      <MoneyInput
                        ref={field.ref}
                        name={field.name}
                        value={field.value}
                        onValueChange={field.onChange}
                        onBlur={field.onBlur}
                        disabled={field.disabled}
                      />
                    </FormControl>
                    {remaining && (
                      <FormDescription>
                        {t("pos__remaining_due", {
                          amount: formatINR(remaining),
                        })}
                      </FormDescription>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="terminal"
                rules={{
                  validate: (value) =>
                    value ? true : t("pos__terminal_required"),
                }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("pos__terminal")}</FormLabel>
                    {terminals === undefined && !terminalsError ? (
                      <Skeleton className="h-10 w-full" aria-hidden="true" />
                    ) : terminalsError && terminals === undefined ? (
                      <TerminalsLoadFailed
                        error={terminalsError}
                        onRetry={onRetryTerminals}
                      />
                    ) : options.length === 0 ? null : options.length === 1 ? (
                      // one terminal: nothing to choose
                      <FormControl>
                        <div
                          ref={field.ref}
                          tabIndex={-1}
                          className="outline-none"
                        >
                          <TerminalSummary terminal={options[0]} />
                        </div>
                      </FormControl>
                    ) : (
                      <Select<string>
                        value={field.value}
                        onValueChange={(value) => {
                          field.onChange(value);
                          form.clearErrors("terminal");
                          // the refusal was about the one left
                          setDismissedError(create.error);
                        }}
                        items={options.map((option) => ({
                          value: option.id,
                          label: option.name,
                        }))}
                      >
                        <FormControl>
                          <SelectTrigger
                            ref={field.ref}
                            onBlur={field.onBlur}
                            className="w-full"
                          >
                            <SelectValue placeholder={t("pos__select_terminal")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {options.map((option) => (
                            <SelectItem
                              key={option.id}
                              value={option.id}
                              disabled={option.busy}
                              textValue={option.name}
                            >
                              <TerminalOption terminal={option} />
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    {noTerminal && (
                      <FormDescription>
                        {options.length === 0
                          ? t("pos__no_terminals")
                          : t("pos__all_terminals_busy")}
                      </FormDescription>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              {selected && (
                <FormField
                  control={form.control}
                  name="mode"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel id={modeLabelId}>{t("pos__mode")}</FormLabel>
                      {selected.modes.length > 1 ? (
                        // FormControl: the group is described by a refusal
                        // and marked invalid; a refusal focuses its checked
                        // card
                        <FormControl>
                          <RadioGroup<PosMode>
                            ref={(group: HTMLDivElement | null) =>
                              field.ref(
                                group && {
                                  focus: () =>
                                    (
                                      group.querySelector<HTMLElement>(
                                        '[role="radio"][aria-checked="true"]'
                                      ) ??
                                      group.querySelector<HTMLElement>(
                                        '[role="radio"]'
                                      )
                                    )?.focus(),
                                }
                              )
                            }
                            aria-labelledby={modeLabelId}
                            value={field.value}
                            onValueChange={(value) => {
                              modeChosen.current = true;
                              field.onChange(value);
                              form.clearErrors("mode");
                            }}
                            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                          >
                            {selected.modes.map((mode) => (
                              <ModeChoice key={mode} mode={mode} />
                            ))}
                          </RadioGroup>
                        </FormControl>
                      ) : (
                        <div
                          ref={field.ref}
                          tabIndex={-1}
                          className="flex flex-col gap-1 rounded-md border border-border p-3 outline-none"
                        >
                          <span className="text-sm font-medium">
                            <ModeLabel mode={field.value} />
                          </span>
                          {selected.terminal_type === "soundbox" && (
                            <span className="text-sm text-muted-foreground">
                              {t("pos__mode_soundbox_hint")}
                            </span>
                          )}
                        </div>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              {formError && (
                <Alert ref={alertRef} variant="destructive">
                  <CircleAlertIcon aria-hidden="true" />
                  <AlertTitle>{t("pos__send_failed")}</AlertTitle>
                  <AlertDescription className="flex flex-col gap-1">
                    <span>
                      {refusedTerminal
                        ? t("pos__refused_terminal", {
                            terminal: refusedTerminal,
                            message: posErrorText(t, formError),
                          })
                        : posErrorText(t, formError)}
                    </span>
                    {/* the server's words where ours are only a catch-all */}
                    {(formError.key === posErrorKey("generic", "collect") ||
                      formError.code === "vendor_rejected") &&
                      formError.detail && <span>{formError.detail}</span>}
                  </AlertDescription>
                </Alert>
              )}
            </section>
          </div>
        </SheetBody>

        <SheetFooter>
          <div className="flex w-full flex-wrap justify-between gap-3">
            <Button type="button" variant="outline" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button
              type="submit"
              loading={create.isPending}
              disabled={blocked || noTerminal}
            >
              {!create.isPending && <SendIcon aria-hidden="true" />}
              {create.isPending
                ? t("pos__sending")
                : validAmount
                  ? t("pos__send", { amount: formatINR(amount) })
                  : t("pos__send_to_terminal")}
            </Button>
          </div>
        </SheetFooter>
      </form>
    </Form>
  );
}

function ModeLabel({ mode }: { mode: PosMode }) {
  const { t } = useTranslation(I18NNAMESPACE);
  const labels: Record<PosMode, string> = {
    ALL: t("pos__mode_all"),
    CARD: t("pos__mode_card"),
    UPI: t("pos__mode_upi"),
    BHARATQR: t("pos__mode_bharatqr"),
  };
  return <>{labels[mode] ?? mode}</>;
}

/** A mode as a choice card: the radio, its name and, for "ALL", what it means. */
function ModeChoice({ mode }: { mode: PosMode }) {
  const { t } = useTranslation(I18NNAMESPACE);
  const id = useId();
  return (
    <FieldLabel htmlFor={id}>
      <Field orientation="horizontal">
        <RadioGroupItem id={id} value={mode} />
        <FieldContent>
          <FieldTitle>
            <ModeLabel mode={mode} />
          </FieldTitle>
          {mode === "ALL" && (
            <FieldDescription>{t("pos__mode_all_hint")}</FieldDescription>
          )}
        </FieldContent>
      </Field>
    </FieldLabel>
  );
}

function TerminalOption({ terminal }: { terminal: PosTerminal }) {
  const { t } = useTranslation(I18NNAMESPACE);
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-medium">{terminal.name}</span>
      <span className="text-muted-foreground">
        {posTerminalTypeLabel(t, terminal.terminal_type)}
      </span>
      <span className="font-mono text-muted-foreground">
        {t("pos__last4", { last4: terminal.serial_last4 })}
      </span>
      {terminal.busy && (
        <Badge variant="warning" size="sm">
          {t("pos__terminal_busy_badge")}
        </Badge>
      )}
    </span>
  );
}

/** The only terminal, shown instead of a choice. */
function TerminalSummary({ terminal }: { terminal: PosTerminal }) {
  const { t } = useTranslation(I18NNAMESPACE);
  return (
    <Item variant="outline" size="sm">
      <ItemContent>
        <ItemTitle className="flex-wrap">
          {terminal.name}
          {terminal.busy && (
            <Badge variant="warning" size="sm">
              {t("pos__terminal_busy_badge")}
            </Badge>
          )}
        </ItemTitle>
        <ItemDescription>
          {posTerminalTypeLabel(t, terminal.terminal_type)}{" "}
          <span className="font-mono">
            {t("pos__last4", { last4: terminal.serial_last4 })}
          </span>
        </ItemDescription>
      </ItemContent>
    </Item>
  );
}

function TerminalsLoadFailed({
  error,
  onRetry,
}: {
  error: APIError;
  onRetry: () => Promise<unknown>;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  // spins for the user's retry only, not for the timed refreshes
  const [retrying, setRetrying] = useState(false);
  return (
    <Alert variant="destructive" role="status" layout="horizontal">
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>{t("pos__terminals_load_failed")}</AlertTitle>
      <AlertDescription>
        {posErrorText(t, describePosError(error, "collect"))}
      </AlertDescription>
      <AlertAction>
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={retrying}
          onClick={() => {
            setRetrying(true);
            void onRetry().finally(() => setRetrying(false));
          }}
        >
          {t("retry")}
        </Button>
      </AlertAction>
    </Alert>
  );
}

/** The invoice's latest terminal payments, newest first; nothing when none. */
function RecentPayments({
  payments,
  onView,
}: {
  payments: PosPayment[];
  onView: (paymentId: string) => void;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const headingId = useId();
  if (payments.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-sm font-semibold">
        {t("pos__recent_payments")}
      </h3>
      <ItemGroup className="gap-2">
        {payments.map((payment) => {
          const time = format(new Date(payment.created_date), "d MMM, p");
          return (
            <Item key={payment.id} role="listitem" variant="outline" size="sm">
              <ItemContent>
                <ItemTitle className="flex-wrap">
                  <MonetaryDisplay amount={payment.paid_amount ?? payment.amount} />
                  <PosStatusBadge payment={payment} size="sm" />
                  {payment.needs_review && (
                    <Badge variant="warning" size="sm">
                      {t("needs_review")}
                    </Badge>
                  )}
                </ItemTitle>
                <ItemDescription>
                  {payment.created_by
                    ? t("pos__attempt_line_by", {
                        terminal: payment.terminal.name,
                        time,
                        name: payment.created_by.name,
                      })
                    : t("pos__attempt_line", {
                        terminal: payment.terminal.name,
                        time,
                      })}
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={t("pos__view_payment", {
                    amount: formatINR(payment.amount),
                    time,
                  })}
                  onClick={() => onView(payment.id)}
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

// --- nothing left to collect --------------------------------------------------------

type PosNothingToCollectProps = {
  facilityId: string;
  invoice: Pick<HostInvoice, "id">;
  onClose: () => void;
};

/**
 * The invoice is paid in full (for example by a payment the server recorded
 * with no sheet open), but still issued: offer to mark it balanced, as the
 * host's payment sheet would have.
 */
export function PosNothingToCollect({
  facilityId,
  invoice,
  onClose,
}: PosNothingToCollectProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const [balancing, setBalancing] = useState(false);
  return (
    <>
      <SheetBody>
        <div className="flex flex-col gap-6">
          <EmptyState
            icon={
              <CircleCheckIcon
                className="size-6 text-muted-foreground"
                aria-hidden="true"
              />
            }
            title={t("pos__nothing_to_collect_title")}
            description={t("pos__nothing_to_collect_description")}
            action={
              // stays once clicked, disabled but focusable: focus is not
              // dropped, and the outcome is announced below
              <Button
                type="button"
                variant="outline_primary"
                disabled={balancing}
                focusableWhenDisabled
                onClick={() => setBalancing(true)}
              >
                <EqualApproximatelyIcon aria-hidden="true" />
                {t("mark_as_balanced")}
              </Button>
            }
          />
          {/* a live region before it fills, so the outcome is announced */}
          <div role="status">
            {balancing && (
              <MarkBalanced facilityId={facilityId} invoiceId={invoice.id} />
            )}
          </div>
        </div>
      </SheetBody>
      <SheetFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("close")}
        </Button>
      </SheetFooter>
    </>
  );
}

/** Runs the host's balancing once when mounted, and says how it went. */
function MarkBalanced({
  facilityId,
  invoiceId,
}: {
  facilityId: string;
  invoiceId: string;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const { balance, retry } = useInvoiceBalance(facilityId, invoiceId);
  if (balance === "balancing") {
    return (
      <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner role={undefined} aria-hidden="true" />
        {t("marking_invoice_as_balanced")}
      </p>
    );
  }
  if (balance.outcome === "failed") {
    return (
      <Alert variant="warning" role="none" layout="horizontal">
        <AlertTitle>{t("failed_to_mark_invoice_as_balanced")}</AlertTitle>
        <AlertDescription>{errorMessage(balance.error, "")}</AlertDescription>
        <AlertAction>
          <Button variant="outline_primary" size="sm" onClick={retry}>
            {t("retry")}
          </Button>
        </AlertAction>
      </Alert>
    );
  }
  if (balance.outcome === "still_due") {
    return (
      <p className="text-center text-sm text-muted-foreground">
        {t("amount_still_due", {
          amount: balance.invoice ? formatINR(amountDue(balance.invoice)) : "-",
        })}
      </p>
    );
  }
  return (
    <div className="flex justify-center">
      <Badge variant="success" size="lg">
        <CircleCheckIcon aria-hidden="true" />
        {balance.invoice?.status === "balanced"
          ? t("invoice_balanced")
          : t("invoice_no_longer_open")}
      </Badge>
    </div>
  );
}
