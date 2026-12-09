import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleCheckIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import * as z from "zod";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { refocusIfLost } from "@/lib/focus";
import { PosErrorAlert } from "@/components/pos-admin/PosErrorAlert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { I18NNAMESPACE } from "@/lib/constants";
import {
  credentialsBody,
  credentialsFormDefaults,
  CredentialsFormValues,
  credentialsKeyRequired,
  credentialState,
} from "@/lib/pos/admin";
import { describePosError, PosErrorInfo, posErrorText } from "@/lib/pos/errors";
import { posQueryKeys } from "@/lib/queryKeys";
import { PosConfig } from "@/types/pos";

// Translation keys; FormMessage translates them.
const FORM_MESSAGE_KEYS = {
  usernameRequired: "pos_admin__username_required",
  usernameTooLong: "pos_admin__username_too_long",
  keyRequired: "pos_admin__app_key_required",
  keyTooLong: "pos_admin__app_key_too_long",
  orgCodeTooLong: "pos_admin__org_code_too_long",
} as const;

/** The backend's limits (POSConfigRequest). The key is never trimmed here. */
const credentialsSchema = (keyRequired: boolean) =>
  z.object({
    username: z
      .string()
      .trim()
      .min(1, FORM_MESSAGE_KEYS.usernameRequired)
      .max(64, FORM_MESSAGE_KEYS.usernameTooLong),
    api_key: z
      .string()
      .max(255, FORM_MESSAGE_KEYS.keyTooLong)
      .refine((key) => !keyRequired || key.trim() !== "", {
        message: FORM_MESSAGE_KEYS.keyRequired,
      }),
    org_code: z.string().trim().max(25, FORM_MESSAGE_KEYS.orgCodeTooLong),
  });

/**
 * The vendor's username and app key are not a CARE login: asks password
 * managers (1Password, LastPass, Bitwarden, Dashlane) not to fill, save or
 * generate them.
 */
const NOT_A_LOGIN = {
  "data-1p-ignore": "true",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other",
} as const;

const FIELDS = new Set<keyof CredentialsFormValues>([
  "username",
  "api_key",
  "org_code",
]);
const isField = (field?: string): field is keyof CredentialsFormValues =>
  !!field && FIELDS.has(field as keyof CredentialsFormValues);

type PosCredentialsSectionProps = {
  facilityId: string;
  config: PosConfig;
};

/**
 * The facility's own POS credentials (superusers). The app key is
 * write-only: no API returns it, the field is never filled, a blank field
 * keeps the saved key, and the field is cleared after each save. It is sent
 * with a plain request, not a react-query mutation, so it is never kept in
 * the shared mutation cache either.
 */
export function PosCredentialsSection({
  facilityId,
  config,
}: PosCredentialsSectionProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const queryClient = useQueryClient();
  const headingId = useId();
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const removedRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<{
    info: PosErrorInfo;
    error: unknown;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const [removeOpen, setRemoveOpen] = useState(false);

  const keyRequired = credentialsKeyRequired(config);
  const schema = useMemo(() => credentialsSchema(keyRequired), [keyRequired]);
  const form = useForm<CredentialsFormValues>({
    resolver: zodResolver(schema),
    defaultValues: credentialsFormDefaults(config),
  });

  // Follows the saved override when it changes under the form (saved,
  // removed, reloaded), keeping what the user has typed and the refusal
  // that made it read the config again.
  const username = config.override?.username ?? "";
  const orgCode = config.override?.org_code ?? "";
  useEffect(() => {
    form.reset(
      { username, api_key: "", org_code: orgCode },
      { keepDirtyValues: true, keepErrors: true },
    );
  }, [form, username, orgCode]);

  const state = credentialState(config);
  const override = config.override;

  // The override's controls go with it; a removal that lands after its
  // confirmation was closed takes the focused one, so focus moves to Save.
  const hadOverride = useRef(!!override);
  useEffect(() => {
    if (hadOverride.current && !override) refocusIfLost(saveButtonRef.current);
    hadOverride.current = !!override;
  }, [override]);

  const submit = form.handleSubmit(async (values) => {
    setSaving(true);
    try {
      const saved = await apis.pos.config.put(
        facilityId,
        credentialsBody(values),
      );
      // the key field is emptied: it is never shown again
      form.reset(credentialsFormDefaults(saved));
      queryClient.setQueryData(posQueryKeys.config(facilityId), saved);
      setNotice(t("pos_admin__credentials_saved"));
    } catch (error) {
      const info = describePosError(error, "admin");
      // The saved override changed under the form (removed elsewhere: the
      // key is required again), or the facility or the user's rights did:
      // read the config again so the form stops describing the old one.
      if (
        info.code === "api_key_required" ||
        info.status === 403 ||
        info.status === 404
      ) {
        void queryClient.invalidateQueries({
          queryKey: posQueryKeys.config(facilityId),
        });
      }
      if (isField(info.field)) {
        form.setError(
          info.field,
          { type: "server", message: posErrorText(t, info) },
          { shouldFocus: true },
        );
      } else {
        setSaveError({ info, error });
      }
    } finally {
      setSaving(false);
    }
  });

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 id={headingId} className="text-base font-semibold">
            {t("pos_admin__credentials")}
          </h3>
          <p className="text-sm text-muted-foreground">
            {t("pos_admin__credentials_description")}
          </p>
        </div>
        <Badge
          data-credential-state={state}
          variant={
            state === "facility"
              ? "primary"
              : state === "deployment"
                ? "secondary"
                : "warning"
          }
        >
          {state === "facility"
            ? t("pos_admin__override_badge")
            : state === "deployment"
              ? t("pos_admin__default_badge")
              : t("pos_admin__not_configured_badge")}
        </Badge>
      </div>

      {!override && config.deployment_configured && (
        <p className="text-sm text-muted-foreground">
          {t("pos_admin__default_in_use")}
        </p>
      )}

      <Form {...form}>
        <form
          onSubmit={(event) => {
            // the sheet is rendered inside the host's page; keep the submit here
            event.stopPropagation();
            setNotice("");
            setSaveError(null);
            void submit(event);
          }}
          noValidate
          autoComplete="off"
          className="flex flex-col gap-4"
        >
          <FormField
            control={form.control}
            name="username"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("pos_admin__username")}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    maxLength={64}
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    {...NOT_A_LOGIN}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="api_key"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("pos_admin__app_key")}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type="password"
                    // "new-password" keeps browsers from filling in the user's
                    // saved CARE password (they ignore "off" on password
                    // fields). It does not stop a browser's own password
                    // manager offering to save the key or suggest one;
                    // NOT_A_LOGIN asks add-on password managers to leave it
                    // alone, and Chrome's own has no such switch
                    autoComplete="new-password"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    {...NOT_A_LOGIN}
                    placeholder={
                      override?.has_api_key
                        ? t("pos_admin__app_key_saved_placeholder")
                        : undefined
                    }
                  />
                </FormControl>
                <FormDescription>
                  {override?.has_api_key
                    ? t("pos_admin__app_key_help_saved")
                    : t("pos_admin__app_key_help_new")}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="org_code"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("pos_admin__org_code")}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    maxLength={25}
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </FormControl>
                <FormDescription>
                  {t("pos_admin__org_code_help")}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          {saveError && (
            <PosErrorAlert
              info={saveError.info}
              error={saveError.error}
              title={t("pos_admin__credentials_save_failed")}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {override ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => {
                  setNotice("");
                  setSaveError(null);
                  removedRef.current = false;
                  setRemoveOpen(true);
                }}
              >
                {t("pos_admin__remove_override")}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex flex-wrap items-center justify-end gap-3">
              {/* aria-live: exposed while the remove confirmation still hides the sheet */}
              <p
                role="status"
                aria-live="polite"
                aria-atomic="true"
                data-slot="credentials-status"
                className="flex items-center gap-1.5 text-sm font-medium text-green-700"
              >
                {notice && (
                  <CircleCheckIcon className="size-4" aria-hidden="true" />
                )}
                {notice}
              </p>
              <Button
                ref={saveButtonRef}
                type="submit"
                loading={saving}
                disabled={!!override && !form.formState.isDirty}
                // nothing to save yet; it stays reachable
                focusableWhenDisabled
              >
                {t("pos_admin__save_credentials")}
              </Button>
            </div>
          </div>
        </form>
      </Form>

      <RemoveOverrideDialog
        facilityId={facilityId}
        deploymentConfigured={config.deployment_configured}
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        // also after the confirmation was closed: the confirmation text only;
        // the config re-read then keeps whatever the user has typed since
        onRemoved={() => setNotice(t("pos_admin__override_removed"))}
        // only while the confirmation is still open
        onCleared={() => {
          removedRef.current = true;
          form.reset({ username: "", api_key: "", org_code: "" });
        }}
        // the remove button goes once the override has
        finalFocus={() => (removedRef.current ? saveButtonRef.current : true)}
      />
    </section>
  );
}

type RemoveOverrideDialogProps = {
  facilityId: string;
  deploymentConfigured: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * After the server removed them. Also called when the confirmation was
   * closed meanwhile, so it must not act on the form or the dialog.
   */
  onRemoved: () => void;
  /** After the server removed them, while the confirmation is still open. */
  onCleared: () => void;
  finalFocus?: () => HTMLElement | boolean | null;
};

/** Confirms removing the facility's own credentials; a refusal shows inline. */
function RemoveOverrideDialog({
  facilityId,
  deploymentConfigured,
  open,
  onOpenChange,
  onRemoved,
  onCleared,
  finalFocus,
}: RemoveOverrideDialogProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const queryClient = useQueryClient();
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const remove = useMutation<void, APIError>({
    mutationFn: () => apis.pos.config.delete(facilityId),
    networkMode: "always",
    // Here rather than in mutate(): the config and the confirmation follow
    // even if the dialog was closed meanwhile.
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: posQueryKeys.config(facilityId),
      });
      onRemoved();
    },
  });

  // a new confirmation starts without the last one's refusal, and detached
  // from its request
  const { reset } = remove;
  useEffect(() => {
    if (open) reset();
  }, [open, reset]);

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("pos_admin__remove_override_title")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {deploymentConfigured
              ? t("pos_admin__remove_override_description_default")
              : t("pos_admin__remove_override_description_none")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {remove.error && (
          <div className="px-4 md:px-6">
            <PosErrorAlert
              info={describePosError(remove.error, "admin")}
              error={remove.error}
              title={t("pos_admin__remove_override_failed")}
            />
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            loading={remove.isPending}
            onClick={() => {
              if (remove.isPending) return;
              remove.mutate(undefined, {
                // closed meanwhile: what the user has typed since stays
                onSuccess: () => {
                  if (!openRef.current) return;
                  onCleared();
                  onOpenChange(false);
                },
              });
            }}
          >
            {t("pos_admin__remove_override")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
