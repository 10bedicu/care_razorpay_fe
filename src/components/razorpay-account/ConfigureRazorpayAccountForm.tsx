import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleCheckIcon } from "lucide-react";
import { ReactNode, useEffect } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import * as z from "zod";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { RequestErrorAlert } from "@/components/common/RequestErrorAlert";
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
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { razorpayAccountQueryKey } from "@/hooks/useRazorpayAccount";
import { I18NNAMESPACE } from "@/lib/constants";
import { RazorpayAccount } from "@/types/razorpay_account";

export type AccountSaveOutcome = "created" | "updated";

type ConfigureRazorpayAccountFormProps = {
  facilityId: string;
  /** `null` links a new account; otherwise the linked one is changed. */
  account: RazorpayAccount | null;
  /** The last save, confirmed beside the button. */
  saved: AccountSaveOutcome | null;
  onSaved: (outcome: AccountSaveOutcome | null) => void;
  onClose: () => void;
  /** Shown above the fields, e.g. the account as it is now. */
  children?: ReactNode;
};

// The message is a translation key; FormMessage translates it. Razorpay's
// linked account ids are "acc_" and 14 letters or digits.
const accountFormSchema = z.object({
  account_id: z
    .string()
    .trim()
    .regex(/^acc_[A-Za-z0-9]{14}$/, { message: "razorpay_account_id_invalid" }),
  is_enabled: z.boolean(),
});

type AccountFormValues = z.infer<typeof accountFormSchema>;

/**
 * The account sheet's body and footer for a superuser: link or change the
 * account. It stays mounted when a new account is linked, so the confirmation
 * is announced and focus stays on the button.
 */
export function ConfigureRazorpayAccountForm({
  facilityId,
  account,
  saved,
  onSaved,
  onClose,
  children,
}: ConfigureRazorpayAccountFormProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const queryClient = useQueryClient();

  const form = useForm<AccountFormValues>({
    resolver: zodResolver(accountFormSchema),
    defaultValues: {
      account_id: account?.account_id ?? "",
      is_enabled: account?.is_enabled ?? true,
    },
  });

  // Follows the account when it changes under the form (saved here, or
  // reloaded), keeping whatever the user has edited.
  const accountId = account?.account_id;
  const isEnabled = account?.is_enabled;
  useEffect(() => {
    if (accountId !== undefined && isEnabled !== undefined) {
      form.reset(
        { account_id: accountId, is_enabled: isEnabled },
        { keepDirtyValues: true }
      );
    }
  }, [form, accountId, isEnabled]);

  const save = useMutation<RazorpayAccount, APIError, AccountFormValues>({
    mutationFn: (values) =>
      account
        ? apis.razorpay_accounts.update(facilityId, values)
        : apis.razorpay_accounts.create({ facility_id: facilityId, ...values }),
    networkMode: "always",
    onSuccess: (saved) => {
      queryClient.setQueryData(razorpayAccountQueryKey(facilityId), saved);
      form.reset({
        account_id: saved.account_id,
        is_enabled: saved.is_enabled,
      });
      onSaved(account ? "updated" : "created");
    },
  });

  return (
    <Form {...form}>
      <form
        onSubmit={(event) => {
          // the sheet is rendered inside the host's page; keep the submit here
          event.stopPropagation();
          onSaved(null);
          void form.handleSubmit((values) => save.mutate(values))(event);
        }}
        noValidate
        className="flex min-h-0 flex-1 flex-col"
      >
        <SheetBody>
          <div className="flex flex-col gap-6">
            {children}

            <section className="flex flex-col gap-4">
              <h3 className="text-base font-semibold">
                {account
                  ? t("change_razorpay_account")
                  : t("link_razorpay_account")}
              </h3>
              <FormField
                control={form.control}
                name="account_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("razorpay_account_id")}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        className="font-mono"
                        placeholder="acc_"
                        autoComplete="off"
                        autoCapitalize="off"
                        spellCheck={false}
                      />
                    </FormControl>
                    <FormDescription>
                      {t("razorpay_account_id_help")}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="is_enabled"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between gap-3 rounded-lg border border-border p-3">
                    <div className="flex flex-col gap-0.5">
                      <FormLabel>
                        {t("enable_payment_collection_through_razorpay")}
                      </FormLabel>
                      <FormDescription>
                        {t("enable_payment_collection_description")}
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
              {save.error && (
                <RequestErrorAlert
                  error={save.error}
                  title={
                    account
                      ? t("razorpay_account_update_failed")
                      : t("razorpay_account_creation_failed")
                  }
                  reveal
                />
              )}
            </section>
          </div>
        </SheetBody>

        <SheetFooter>
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <Button type="button" variant="outline" onClick={onClose}>
              {t("close")}
            </Button>
            <p
              role="status"
              className="flex items-center gap-1.5 text-sm font-medium text-green-700"
            >
              {saved && (
                <CircleCheckIcon className="size-4" aria-hidden="true" />
              )}
              {saved === "created"
                ? t("razorpay_account_created")
                : saved === "updated"
                  ? t("razorpay_account_updated")
                  : null}
            </p>
            <Button
              type="submit"
              loading={save.isPending}
              disabled={!!account && !form.formState.isDirty}
              // a save leaves nothing to save; the button keeps focus
              focusableWhenDisabled
            >
              {account ? t("save_changes") : t("link_account")}
            </Button>
          </div>
        </SheetFooter>
      </form>
    </Form>
  );
}
