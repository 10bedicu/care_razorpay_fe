import { ArrowLeftIcon, CircleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { APIError } from "@/apis/request";
import { InvoiceSheetHeader } from "@/components/common/InvoiceSheetHeader";
import {
  PosCollectForm,
  PosNothingToCollect,
} from "@/components/pos/PosCollectForm";
import { PosResultView } from "@/components/pos/PosResultView";
import { PosWaitingView } from "@/components/pos/PosWaitingView";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { PosCollect } from "@/hooks/usePosCollect";
import { CollectDraft } from "@/lib/collectDraft";
import { I18NNAMESPACE } from "@/lib/constants";
import { posHasOutstanding } from "@/lib/pos/collect";
import { describePosError, posErrorText } from "@/lib/pos/errors";
import { HostInvoice } from "@/types/invoice";

type PosCollectSheetProps = {
  facilityId: string;
  invoice: HostInvoice;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The invoice's POS state (usePosCollect), owned by the menu row. */
  collect: PosCollect;
  /** The host's Collect payment form as it was filled, when opened from it. */
  draft?: CollectDraft | null;
};

/**
 * "Collect on POS terminal": a modal sheet that only Escape or its close
 * button closes (an outside press shakes the button). Closing never cancels
 * a payment: it goes on, the row keeps following it, and opening the sheet
 * again shows it.
 */
export function PosCollectSheet({
  facilityId,
  invoice,
  open,
  onOpenChange,
  collect,
  draft,
}: PosCollectSheetProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const { sheetClosed } = collect;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) sheetClosed();
      }}
    >
      <SheetContent size="md" dismissible={false} className="overflow-hidden">
        <InvoiceSheetHeader title={t("pos__collect_menu")} invoice={invoice} />
        <PosCollectBody
          facilityId={facilityId}
          invoice={invoice}
          collect={collect}
          draft={draft}
          onClose={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
}

type PosCollectBodyProps = {
  facilityId: string;
  invoice: HostInvoice;
  collect: PosCollect;
  draft?: CollectDraft | null;
  onClose: () => void;
};

/** The view for the state: the form, a payment waiting, or how it ended. */
function PosCollectBody({
  facilityId,
  invoice,
  collect,
  draft,
  onClose,
}: PosCollectBodyProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const {
    access,
    configQuery,
    list,
    terminals,
    payment,
    create,
    cancel,
    view,
    viewed,
  } = collect;

  // What is on screen. The form's heading takes focus when the form comes
  // back from another screen (a payment, or a load that failed and was
  // retried), not on opening: loading screens in between do not count.
  const screen =
    access.state === "error"
      ? "config_error"
      : view !== "form"
        ? view
        : list.data
          ? posHasOutstanding(list.data.outstanding)
            ? "form"
            : "nothing"
          : list.error
            ? "list_error"
            : "loading";
  const [returning, setReturning] = useState(false);
  const lastScreen = useRef<string | null>(null);
  useEffect(() => {
    if (screen === "loading") return;
    const last = lastScreen.current;
    if (screen === "form" && last !== null && last !== "form") {
      setReturning(true);
    }
    lastScreen.current = screen;
  }, [screen]);

  if (access.state === "error") {
    return (
      <LoadFailed
        title={t("pos__config_load_failed")}
        error={access.error}
        onRetry={() => configQuery.refetch()}
        onClose={onClose}
      />
    );
  }

  if (view === "form") {
    if (list.data) {
      return posHasOutstanding(list.data.outstanding) ? (
        <PosCollectForm
          facilityId={facilityId}
          invoice={invoice}
          list={list.data}
          terminals={terminals.data?.results}
          terminalsError={terminals.error}
          onRetryTerminals={() => terminals.refetch()}
          otherChannelsOpen={collect.otherChannelsOpen}
          draft={collect.draft}
          carriedAmount={draft?.amount}
          recordAs={draft?.recordAs}
          create={create}
          focusHeading={returning}
          onViewPayment={collect.viewPayment}
          onClose={onClose}
        />
      ) : (
        <PosNothingToCollect
          facilityId={facilityId}
          invoice={invoice}
          onClose={onClose}
        />
      );
    }
    if (list.error) {
      return (
        <LoadFailed
          title={t("pos__payments_load_failed")}
          error={list.error}
          onRetry={() => list.refetch()}
          onClose={onClose}
        />
      );
    }
    return <Loading onClose={onClose} />;
  }

  if (view === "error") {
    return (
      <LoadFailed
        title={t("pos__payment_load_failed")}
        error={payment.error}
        onRetry={() => payment.refetch()}
        onClose={onClose}
        onBack={collect.backToForm}
      />
    );
  }

  if (view === "loading" || !viewed) {
    return <Loading onClose={onClose} />;
  }

  const cancelProps = {
    cancelPending: cancel.isPending,
    cancelError: cancel.error,
    onCancel: async () => {
      try {
        await cancel.mutateAsync(viewed.id);
        return true;
      } catch {
        return false;
      }
    },
    onCancelOpen: () => cancel.reset(),
  };

  if (view === "waiting") {
    return (
      <PosWaitingView
        payment={viewed}
        receivedAt={payment.dataUpdatedAt}
        pollFailures={collect.pollFailures}
        pollStopped={collect.pollStopped}
        pollError={payment.error}
        checking={collect.checking}
        onCheckAgain={collect.checkNow}
        onContinue={onClose}
        {...cancelProps}
      />
    );
  }

  return (
    <PosResultView
      // a new payment is a new receipt: its balancing runs again
      key={viewed.id}
      facilityId={facilityId}
      invoice={invoice}
      payment={viewed}
      outcome={view}
      checking={collect.checking}
      checkError={payment.isError ? payment.error : null}
      onCheckAgain={collect.checkNow}
      onClose={onClose}
      onTryAgain={() => collect.tryAgain(viewed)}
      onNewRequest={collect.backToForm}
      {...cancelProps}
    />
  );
}

function Loading({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(I18NNAMESPACE);
  return (
    <>
      <SheetBody>
        <div className="flex flex-col gap-4" aria-hidden="true">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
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

/** A load that failed, with Retry (and, for a payment, a way back to the form). */
function LoadFailed({
  title,
  error,
  onRetry,
  onClose,
  onBack,
}: {
  title: string;
  error: APIError | unknown;
  onRetry: () => Promise<unknown>;
  onClose: () => void;
  onBack?: () => void;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  // spins for the user's retry only
  const [retrying, setRetrying] = useState(false);
  return (
    <>
      <SheetBody>
        <Alert variant="destructive" role="status" layout="horizontal">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>{title}</AlertTitle>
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
      </SheetBody>
      <SheetFooter>
        <div className="flex w-full flex-wrap justify-between gap-3">
          <Button type="button" variant="outline" onClick={onClose}>
            {t("close")}
          </Button>
          {onBack && (
            <Button type="button" variant="outline" onClick={onBack}>
              <ArrowLeftIcon aria-hidden="true" />
              {t("pos__back_to_form")}
            </Button>
          )}
        </div>
      </SheetFooter>
    </>
  );
}
