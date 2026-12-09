import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { SmartphoneIcon, Volume2Icon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import * as z from "zod";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { PosErrorAlert } from "@/components/pos-admin/PosErrorAlert";
import { PosLocationSelect } from "@/components/pos-admin/PosLocationSelect";
import { useRefreshPosAdmin } from "@/components/pos-admin/queries";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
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
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { I18NNAMESPACE } from "@/lib/constants";
import {
  serialFieldChange,
  terminalCreateBody,
  terminalFormDefaults,
  TerminalFormValues,
  terminalUpdateBody,
} from "@/lib/pos/admin";
import { describePosError, PosErrorInfo, posErrorText } from "@/lib/pos/errors";
import { posTerminalTypeLabel } from "@/lib/pos/labels";
import { POS_SERIAL_PATTERN } from "@/lib/pos/serial";
import { PosTerminal, PosTerminalType } from "@/types/pos";

// Translation keys; FormMessage translates them.
const FORM_MESSAGE_KEYS = {
  nameRequired: "pos_admin__terminal_name_required",
  nameTooLong: "pos_admin__terminal_name_too_long",
  serialRequired: "pos_admin__serial_number_required",
  serialInvalid: "pos_admin__serial_number_invalid",
  labelTooLong: "pos_admin__account_label_too_long",
} as const;

const TERMINAL_TYPES: PosTerminalType[] = ["android", "soundbox"];

/** The backend's limits (POSTerminalCreateRequest). */
const terminalSchema = (creating: boolean) =>
  z.object({
    name: z
      .string()
      .trim()
      .min(1, FORM_MESSAGE_KEYS.nameRequired)
      .max(100, FORM_MESSAGE_KEYS.nameTooLong),
    terminal_type: z.enum(["android", "soundbox"]),
    // fixed once created, so only checked when adding
    serial_number: creating
      ? z
          .string()
          .trim()
          .min(1, FORM_MESSAGE_KEYS.serialRequired)
          .regex(POS_SERIAL_PATTERN, FORM_MESSAGE_KEYS.serialInvalid)
      : z.string(),
    account_label: z.string().trim().max(64, FORM_MESSAGE_KEYS.labelTooLong),
    location: z.string(),
  });

type PosTerminalDialogProps = {
  facilityId: string;
  /** `null` adds a terminal; otherwise this one is edited. */
  terminal: PosTerminal | null;
  /**
   * Changes with every opening: each gets a fresh form, so the answer to an
   * earlier opening's save never closes or changes a later one.
   */
  session: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Superusers: the account label is editable. */
  canSetAccountLabel: boolean;
  /**
   * After the server saved it; `created` for a new terminal. Also called
   * when the dialog was closed meanwhile, so it must not act on the dialog.
   */
  onSaved: (terminal: PosTerminal, created: boolean) => void;
  /** Where focus goes when it closes. */
  finalFocus?: () => HTMLElement | boolean | null;
};

/**
 * Add a terminal, or change one's name, location and (superusers) account
 * label. Its type and serial number are fixed once added. The form starts
 * afresh each time the dialog opens, and the dialog closes once saved.
 */
export function PosTerminalDialog({
  facilityId,
  terminal,
  session,
  open,
  onOpenChange,
  canSetAccountLabel,
  onSaved,
  finalFocus,
}: PosTerminalDialogProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        finalFocus={finalFocus}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>
            {terminal
              ? t("pos_admin__edit_terminal_title")
              : t("pos_admin__add_terminal_title")}
          </DialogTitle>
          <DialogDescription>
            {terminal
              ? t("pos_admin__edit_terminal_description")
              : t("pos_admin__add_terminal_description")}
          </DialogDescription>
        </DialogHeader>
        {/* Unmounted with the dialog: every opening starts from the terminal. */}
        <PosTerminalForm
          key={session}
          facilityId={facilityId}
          terminal={terminal}
          canSetAccountLabel={canSetAccountLabel}
          onCancel={() => onOpenChange(false)}
          onSaved={onSaved}
        />
      </DialogContent>
    </Dialog>
  );
}

type PosTerminalFormProps = Pick<
  PosTerminalDialogProps,
  "facilityId" | "terminal" | "canSetAccountLabel" | "onSaved"
> & { onCancel: () => void };

function PosTerminalForm({
  facilityId,
  terminal,
  canSetAccountLabel,
  onCancel,
  onSaved,
}: PosTerminalFormProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const refresh = useRefreshPosAdmin(facilityId);
  const creating = terminal === null;
  const options = { canSetAccountLabel };
  const typeLegendId = useId();
  const [suffixType, setSuffixType] = useState<PosTerminalType | null>(null);
  const [formError, setFormError] = useState<{
    info: PosErrorInfo;
    error: unknown;
  } | null>(null);

  const schema = useMemo(() => terminalSchema(creating), [creating]);
  const form = useForm<TerminalFormValues>({
    resolver: zodResolver(schema),
    defaultValues: terminalFormDefaults(terminal),
  });

  // An existing label is shown to everyone who manages terminals; only a
  // superuser may set or change one.
  const showLabel =
    canSetAccountLabel || (!creating && !!terminal.account_label);

  /** The field a refusal belongs under, when that field is on screen. */
  const fieldOf = (info: PosErrorInfo): keyof TerminalFormValues | undefined => {
    switch (info.field) {
      case "name":
      case "location":
        return info.field;
      case "serial_number":
        return creating ? info.field : undefined;
      case "account_label":
        return canSetAccountLabel && info.code !== "account_label_forbidden"
          ? info.field
          : undefined;
      default:
        return undefined;
    }
  };

  const save = useMutation<PosTerminal, APIError, TerminalFormValues>({
    mutationFn: (values) =>
      terminal
        ? apis.pos.terminals.update(
            terminal.id,
            terminalUpdateBody(terminal, values, options)
          )
        : apis.pos.terminals.create(
            terminalCreateBody(facilityId, values, options)
          ),
    networkMode: "always",
    // Here rather than in mutate(): the list and the confirmation follow
    // even if the dialog was closed meanwhile. Closing the dialog is left
    // to mutate(), which this form's unmounting silences.
    onSuccess: (saved) => {
      void refresh();
      onSaved(saved, creating);
    },
    onError: (error) => {
      const info = describePosError(error, "admin");
      const field = fieldOf(info);
      if (field) {
        form.setError(
          field,
          { type: "server", message: posErrorText(t, info) },
          { shouldFocus: true }
        );
      } else {
        setFormError({ info, error });
      }
      // a terminal removed meanwhile: show the list as it is now
      if (info.status === 404) void refresh();
    },
  });

  const submit = form.handleSubmit((values) => {
    if (terminal) {
      const changes = terminalUpdateBody(terminal, values, options);
      if (Object.keys(changes).length === 0) {
        onCancel();
        return;
      }
    }
    // only while this form is mounted: a later opening has a form of its own
    save.mutate(values, { onSuccess: onCancel });
  });

  return (
    <Form {...form}>
      <form
        onSubmit={(event) => {
          // the dialog is rendered inside the host's page; keep the submit here
          event.stopPropagation();
          setFormError(null);
          void submit(event);
        }}
        noValidate
        className="flex flex-col gap-5"
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("pos_admin__terminal_name")}</FormLabel>
              <FormControl>
                <Input {...field} maxLength={100} autoComplete="off" />
              </FormControl>
              <FormDescription>{t("pos_admin__terminal_name_help")}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {creating ? (
          <>
            <FormField
              control={form.control}
              name="terminal_type"
              render={({ field }) => (
                <FieldSet>
                  <FieldLegend id={typeLegendId} variant="label">
                    {t("pos_admin__terminal_type")}
                  </FieldLegend>
                  <RadioGroup<PosTerminalType>
                    value={field.value}
                    onValueChange={field.onChange}
                    aria-labelledby={typeLegendId}
                    className="grid gap-3 sm:grid-cols-2"
                  >
                    {TERMINAL_TYPES.map((type) => (
                      <TerminalTypeCard key={type} type={type} />
                    ))}
                  </RadioGroup>
                </FieldSet>
              )}
            />
            <FormField
              control={form.control}
              name="serial_number"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("pos_admin__serial_number")}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      onChange={(event) => {
                        const next = serialFieldChange(event.target.value);
                        field.onChange(next.value);
                        if (next.terminalType) {
                          form.setValue("terminal_type", next.terminalType, {
                            shouldDirty: true,
                          });
                        }
                        // said once, for the paste that set the type
                        setSuffixType(next.terminalType);
                      }}
                      className="font-mono"
                      autoComplete="off"
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                  </FormControl>
                  <FormDescription>
                    {t("pos_admin__serial_number_help")}
                  </FormDescription>
                  <p role="status" className="text-sm text-muted-foreground">
                    {suffixType &&
                      t("pos_admin__serial_suffix_removed", {
                        type: posTerminalTypeLabel(t, suffixType),
                      })}
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />
          </>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <dt className="text-muted-foreground">{t("pos_admin__terminal_type")}</dt>
            <dd>{posTerminalTypeLabel(t, terminal.terminal_type)}</dd>
            <dt className="text-muted-foreground">{t("pos_admin__serial_number")}</dt>
            <dd className="font-mono break-all">
              {terminal.serial_number || `•••• ${terminal.serial_last4}`}
            </dd>
          </dl>
        )}

        {showLabel && (
          <FormField
            control={form.control}
            name="account_label"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("pos_admin__account_label")}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    readOnly={!canSetAccountLabel}
                    className="font-mono"
                    maxLength={64}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </FormControl>
                <FormDescription>
                  {canSetAccountLabel
                    ? t("pos_admin__account_label_help")
                    : t("pos_admin__account_label_superuser_only")}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <FormField
          control={form.control}
          name="location"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("pos_admin__location")}</FormLabel>
              <PosLocationSelect
                facilityId={facilityId}
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                current={terminal?.location ?? null}
                ref={field.ref}
              />
              <FormDescription>{t("pos_admin__location_help")}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {formError && (
          <PosErrorAlert
            info={formError.info}
            error={formError.error}
            title={t("pos_admin__terminal_save_failed")}
            message={
              // removed meanwhile: the list has been read again already
              !creating && formError.info.status === 404
                ? t("pos_admin__terminal_gone")
                : undefined
            }
          />
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button
            type="submit"
            loading={save.isPending}
            disabled={!creating && !form.formState.isDirty}
            // nothing to save yet; it stays reachable
            focusableWhenDisabled
          >
            {creating ? t("pos_admin__add_terminal") : t("save_changes")}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

function TerminalTypeCard({ type }: { type: PosTerminalType }) {
  const { t } = useTranslation(I18NNAMESPACE);
  const id = useId();
  const Icon = type === "soundbox" ? Volume2Icon : SmartphoneIcon;
  return (
    <FieldLabel
      htmlFor={id}
      className="w-full cursor-pointer items-start rounded-lg border border-border p-3"
      data-terminal-type={type}
    >
      <RadioGroupItem value={type} id={id} className="mt-0.5" />
      <FieldContent>
        <FieldTitle>
          <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
          {posTerminalTypeLabel(t, type)}
        </FieldTitle>
        <FieldDescription>
          {type === "soundbox"
            ? t("pos_admin__terminal_type_soundbox_help")
            : t("pos_admin__terminal_type_android_help")}
        </FieldDescription>
      </FieldContent>
    </FieldLabel>
  );
}
