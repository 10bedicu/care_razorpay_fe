import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { PosErrorAlert } from "@/components/pos-admin/PosErrorAlert";
import { useRefreshPosAdmin } from "@/components/pos-admin/queries";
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
import { withoutTerminal } from "@/lib/pos/admin";
import { describePosError } from "@/lib/pos/errors";
import { posQueryKeys } from "@/lib/queryKeys";
import { PosTerminal, PosTerminalList } from "@/types/pos";

type RemoveTerminalDialogProps = {
  facilityId: string;
  /** Kept while the dialog closes, so its text does not change on the way out. */
  terminal: PosTerminal | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * After the server removed it. Also called when the dialog was closed
   * meanwhile, so it must not act on the dialog.
   */
  onRemoved: (terminal: PosTerminal) => void;
  /** Where focus goes when it closes (the row's button is gone after a removal). */
  finalFocus?: () => HTMLElement | boolean | null;
};

/**
 * Confirms removing a terminal, and closes once the server has removed it
 * (or had already: a 404 means it is gone either way). A refusal shows
 * inline: a payment in progress on the terminal (409), or a terminal with
 * an account label, which only a superuser may remove (403). Closing it
 * meanwhile does not stop a removal already sent.
 */
export function RemoveTerminalDialog({
  facilityId,
  terminal,
  open,
  onOpenChange,
  onRemoved,
  finalFocus,
}: RemoveTerminalDialogProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const queryClient = useQueryClient();
  const refresh = useRefreshPosAdmin(facilityId);

  const remove = useMutation<void, APIError, PosTerminal>({
    mutationFn: async (target) => {
      try {
        await apis.pos.terminals.remove(target.id);
      } catch (error) {
        // removed elsewhere already: what the user asked for is done
        if (error instanceof APIError && error.status === 404) return;
        throw error;
      }
    },
    networkMode: "always",
    // Here rather than in mutate(): the list and the confirmation follow
    // even if the dialog was closed meanwhile.
    onSuccess: (_, target) => {
      queryClient.setQueryData<PosTerminalList>(
        posQueryKeys.terminals(facilityId),
        (list) => withoutTerminal(list, target.id)
      );
      void refresh();
      onRemoved(target);
    },
    onError: (error) => {
      // busy: show the list as it is now
      if (error.status === 409) void refresh();
    },
  });

  // a new confirmation starts without the last one's refusal, and detached
  // from its request, whose answer then no longer closes this one
  const { reset } = remove;
  useEffect(() => {
    if (open) reset();
  }, [open, terminal?.id, reset]);

  const name = terminal?.name ?? "";
  const info = remove.error ? describePosError(remove.error, "admin") : null;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("pos_admin__remove_terminal_title", { name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("pos_admin__remove_terminal_description")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {info && (
          <div className="px-4 md:px-6">
            <PosErrorAlert
              info={info}
              error={remove.error}
              title={t("pos_admin__remove_terminal_failed")}
              message={
                // the user removes a terminal, not a label
                info.code === "account_label_forbidden"
                  ? t("pos_admin__remove_needs_superuser")
                  : undefined
              }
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
              if (terminal && !remove.isPending) {
                remove.mutate(terminal, { onSuccess: () => onOpenChange(false) });
              }
            }}
          >
            {t("pos_admin__remove_terminal")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
