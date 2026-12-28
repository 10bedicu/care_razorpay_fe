import { InfoIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { RequestErrorAlert } from "@/components/common/RequestErrorAlert";
import { PosCredentialsSection } from "@/components/pos-admin/PosCredentialsSection";
import { PosTerminalsSection } from "@/components/pos-admin/PosTerminalsSection";
import { useUserRetry } from "@/components/pos-admin/queries";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SheetBody, SheetFooter } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { usePosConfig } from "@/hooks/usePosConfig";
import {
  useFocusAfterRecovery,
  useRetainedError,
} from "@/hooks/useRetainedError";
import { I18NNAMESPACE } from "@/lib/constants";
import { posSetupIssue } from "@/lib/pos/admin";
import { posAccess } from "@/lib/pos/config";

type PosSettingsPanelProps = {
  facilityId: string;
  onClose: () => void;
};

/**
 * The POS tab of the Configure Razorpay sheet: the facility's terminals, for
 * those who manage them, and its own credentials, for superusers. Renders its
 * own body and footer; the terminals load when the tab first opens.
 */
export function PosSettingsPanel({
  facilityId,
  onClose,
}: PosSettingsPanelProps) {
  const { t } = useTranslation(I18NNAMESPACE);

  return (
    <>
      <PosSettingsBody facilityId={facilityId} />
      <SheetFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("close")}
        </Button>
      </SheetFooter>
    </>
  );
}

function PosSettingsBody({ facilityId }: { facilityId: string }) {
  const { t } = useTranslation(I18NNAMESPACE);
  const config = usePosConfig(facilityId);
  const access = posAccess(config);
  const { retrying, retry } = useUserRetry(config.refetch);
  // kept while Retry runs, so the alert and its focused button stay
  const fault = useRetainedError(
    access.state === "error" ? access.error : null,
    access.state === "ready" || access.state === "hidden",
  );
  // once it clears, focus left by the Retry button moves to what loaded
  const contentRef = useFocusAfterRecovery<HTMLDivElement>(fault);
  // a superuser's saved credentials are not called missing when the
  // deployment lacks the POS server address; a manager cannot tell which
  const setupIssue = access.config ? posSetupIssue(access.config) : null;

  return (
    <SheetBody>
      <div
        ref={contentRef}
        tabIndex={-1}
        className="flex flex-col gap-6 outline-none"
      >
        {access.state === "loading" && !fault && (
          <>
            <div className="flex flex-col gap-4" aria-hidden="true">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
            <p className="sr-only" role="status">
              {t("loading")}
            </p>
          </>
        )}

        {fault !== null && (
          <RequestErrorAlert
            error={fault}
            title={t("pos_admin__config_load_failed")}
            role="status"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={retrying}
                onClick={retry}
              >
                {t("retry")}
              </Button>
            }
          />
        )}

        {(access.state === "hidden" ||
          (access.state === "ready" && !access.canManage)) && (
          <Alert variant="info" role="status">
            <InfoIcon aria-hidden="true" />
            <AlertDescription>
              {t("pos_admin__error_forbidden")}
            </AlertDescription>
          </Alert>
        )}

        {access.state === "ready" && access.config && access.canManage && (
          <>
            {setupIssue && (
              <Alert
                variant="warning"
                role="status"
                data-slot="not-configured"
                data-setup-issue={setupIssue}
              >
                <TriangleAlertIcon aria-hidden="true" />
                <AlertDescription>
                  {setupIssue === "vendor_address"
                    ? t("pos_admin__not_configured_vendor")
                    : access.canManageCredentials
                      ? t("pos_admin__not_configured_setup")
                      : t("pos_admin__not_configured_manager")}
                </AlertDescription>
              </Alert>
            )}

            {access.canManageTerminals && (
              <PosTerminalsSection
                facilityId={facilityId}
                canSetAccountLabel={access.canManageCredentials}
              />
            )}

            <Separator />

            {access.canManageCredentials ? (
              <PosCredentialsSection
                facilityId={facilityId}
                config={access.config}
              />
            ) : (
              <section className="flex flex-col gap-2">
                <h3 className="text-base font-semibold">
                  {t("pos_admin__credentials")}
                </h3>
                <Alert variant="info" role="status">
                  <InfoIcon aria-hidden="true" />
                  <AlertDescription>
                    {t("pos_admin__credentials_superuser_only")}
                  </AlertDescription>
                </Alert>
              </section>
            )}
          </>
        )}
      </div>
    </SheetBody>
  );
}
