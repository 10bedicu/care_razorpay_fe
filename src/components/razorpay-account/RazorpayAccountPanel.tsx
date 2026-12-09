import { InfoIcon, LandmarkIcon } from "lucide-react";
import { ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import { RequestErrorAlert } from "@/components/common/RequestErrorAlert";
import { ConfigureRazorpayAccountForm } from "@/components/razorpay-account/ConfigureRazorpayAccountForm";
import { RazorpayAccountSummary } from "@/components/razorpay-account/RazorpayAccountSummary";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { usePosConfig } from "@/hooks/usePosConfig";
import {
  useFocusAfterRecovery,
  useRetainedError,
} from "@/hooks/useRetainedError";
import { useRazorpayAccount } from "@/hooks/useRazorpayAccount";
import { I18NNAMESPACE } from "@/lib/constants";

/**
 * The account tab of the Configure Razorpay sheet: the facility's linked
 * Razorpay account, and a form for superusers. Renders its own body and
 * footer.
 */
export function RazorpayAccountPanel({
  facilityId,
  onClose,
}: {
  facilityId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const account = useRazorpayAccount(facilityId);
  const posConfig = usePosConfig(facilityId);
  const [saved, setSaved] = useState<"created" | "updated" | null>(null);
  // The skeleton waits for the config's first answer only. A refetch after a
  // failure has no answer for a while; it must not unmount the form (kept
  // mounted, hidden, while the POS tab is open) and lose what was typed.
  const [posAnswered, setPosAnswered] = useState(false);
  if (!posAnswered && !posConfig.isLoading) setPosAnswered(true);
  // kept while Retry runs, so the alert and its focused button stay
  const accountFault = useRetainedError(account.error, account.isSuccess);
  // once it clears, focus left by the Retry button moves to what loaded
  const currentRef = useFocusAfterRecovery<HTMLDivElement>(accountFault);

  if (
    (account.isLoading && accountFault === null) ||
    (!posAnswered && posConfig.isLoading)
  ) {
    return (
      <>
        <SheetBody>
          <div className="flex flex-col gap-4" aria-hidden="true">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
          <p className="sr-only" role="status">
            {t("loading")}
          </p>
        </SheetBody>
        <CloseFooter onClose={onClose} />
      </>
    );
  }

  // Changing the account is for superusers, which POS config reports. Without
  // it (a backend plug from before POS, or the check failed) the form is
  // offered and the account API answers 403 for anyone else.
  const canEdit = posConfig.data
    ? posConfig.data.permissions.can_manage_credentials
    : true;

  const current: ReactNode = (
    <div ref={currentRef} tabIndex={-1} className="outline-none">
      {accountFault !== null ? (
        <RequestErrorAlert
          error={accountFault}
          title={t("razorpay_account_load_failed")}
          role="status"
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={account.isFetching}
              onClick={() => void account.refetch()}
            >
              {t("retry")}
            </Button>
          }
        />
      ) : account.data ? (
        <RazorpayAccountSummary account={account.data} />
      ) : (
        <EmptyState
          icon={
            <LandmarkIcon
              className="size-6 text-muted-foreground"
              aria-hidden="true"
            />
          }
          title={t("razorpay_disabled_reason_no_account")}
          description={
            canEdit
              ? t("razorpay_account_empty_description")
              : t("razorpay_account_empty_ask_superuser")
          }
        />
      )}
    </div>
  );

  if (canEdit && accountFault === null) {
    return (
      <ConfigureRazorpayAccountForm
        facilityId={facilityId}
        account={account.data ?? null}
        saved={saved}
        onSaved={setSaved}
        onClose={onClose}
      >
        {current}
      </ConfigureRazorpayAccountForm>
    );
  }

  return (
    <>
      <SheetBody>
        <div className="flex flex-col gap-6">
          {current}
          {!canEdit && (
            <Alert variant="info" role="status">
              <InfoIcon aria-hidden="true" />
              <AlertDescription>
                {t("only_superuser_can_configure")}
              </AlertDescription>
            </Alert>
          )}
        </div>
      </SheetBody>
      <CloseFooter onClose={onClose} />
    </>
  );
}

function CloseFooter({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(I18NNAMESPACE);
  return (
    <SheetFooter>
      <Button type="button" variant="outline" onClick={onClose}>
        {t("close")}
      </Button>
    </SheetFooter>
  );
}
