import { CircleAlertIcon, CircleXIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { I18NNAMESPACE } from "@/lib/constants";
import { describePosError, posErrorText } from "@/lib/pos/errors";

type CancelPosRequestDialogProps = {
  /** The server allows a cancel now (`can_cancel`). */
  canCancel: boolean;
  /** A cancel the user asked for is on its way. */
  pending: boolean;
  /** Why the last cancel failed, shown in the dialog. */
  error: unknown;
  /** Sends the cancel; true when the server took it. */
  onConfirm: () => Promise<boolean>;
  /** The dialog opened: forget the last failure. */
  onOpen: () => void;
};

/**
 * "Cancel request" and its confirmation. Only the server's answer changes
 * the view: a customer who paid before the cancel arrived is still
 * recorded, and the sheet then shows the receipt.
 */
export function CancelPosRequestDialog({
  canCancel,
  pending,
  error,
  onConfirm,
  onOpen,
}: CancelPosRequestDialogProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={!canCancel}
        // keeps focus here once the cancel is sent and the button turns off
        focusableWhenDisabled
        onClick={() => {
          onOpen();
          setOpen(true);
        }}
      >
        <CircleXIcon aria-hidden="true" />
        {t("pos__cancel_request")}
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          // the answer decides; Escape does not walk away from it
          if (!next && pending) return;
          setOpen(next);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("pos__cancel_title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("pos__cancel_description")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {!!error && (
            <div className="px-4 md:px-6">
              <Alert variant="destructive">
                <CircleAlertIcon aria-hidden="true" />
                <AlertTitle>{t("pos__cancel_failed")}</AlertTitle>
                <AlertDescription>
                  {posErrorText(t, describePosError(error, "collect"))}
                </AlertDescription>
              </Alert>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>
              {t("pos__keep_waiting")}
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              loading={pending}
              onClick={async () => {
                if (await onConfirm()) setOpen(false);
              }}
            >
              {t("pos__cancel_request")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
