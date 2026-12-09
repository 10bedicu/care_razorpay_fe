import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CircleCheckIcon,
  LoaderIcon,
  PencilIcon,
  PlusIcon,
  SmartphoneIcon,
  SmartphoneNfcIcon,
  Trash2Icon,
  Volume2Icon,
} from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { RequestErrorAlert } from "@/components/common/RequestErrorAlert";
import { refocusIfLost } from "@/lib/focus";
import { PosErrorAlert } from "@/components/pos-admin/PosErrorAlert";
import { PosTerminalDialog } from "@/components/pos-admin/PosTerminalDialog";
import {
  usePosTerminals,
  useRefreshPosAdmin,
  useUserRetry,
} from "@/components/pos-admin/queries";
import { RemoveTerminalDialog } from "@/components/pos-admin/RemoveTerminalDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { I18NNAMESPACE } from "@/lib/constants";
import {
  terminalRemoveBlock,
  terminalSerial,
  withTerminal,
  withTerminalActive,
} from "@/lib/pos/admin";
import { describePosError, PosErrorInfo } from "@/lib/pos/errors";
import { posTerminalTypeLabel } from "@/lib/pos/labels";
import { posLocationLabel } from "@/lib/pos/location";
import { posQueryKeys } from "@/lib/queryKeys";
import { cn } from "@/lib/utils";
import { PosTerminal, PosTerminalList } from "@/types/pos";

type PosTerminalsSectionProps = {
  facilityId: string;
  /** Superusers: account labels can be set and changed. */
  canSetAccountLabel: boolean;
};

/** A refused switch: shown in its row, or above the list once the row is gone. */
type ActionError = {
  terminalId: string;
  title: string;
  info: PosErrorInfo;
  error: unknown;
  /** In place of the code's own text. */
  message?: string;
};

/**
 * The facility's terminals, for those who manage them: add, edit, switch
 * on and off, remove. Outcomes are confirmed inline, never with a toast: a
 * toast click closes the host's menu, and the sheet with it.
 */
export function PosTerminalsSection({
  facilityId,
  canSetAccountLabel,
}: PosTerminalsSectionProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const queryClient = useQueryClient();
  const headingId = useId();
  const removeHintId = useId();
  const terminals = usePosTerminals(facilityId);
  const { retrying, retry } = useUserRetry(terminals.refetch);

  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState<ActionError | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<PosTerminal | null>(null);
  // a fresh form for every opening: a late answer never acts on the next one
  const [editSession, setEditSession] = useState(0);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removing, setRemoving] = useState<PosTerminal | null>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);

  const startAction = useCallback(() => {
    setNotice("");
    setActionError(null);
  }, []);

  const openDialog = (terminal: PosTerminal | null) => {
    startAction();
    setEditing(terminal);
    setEditSession((session) => session + 1);
    setEditOpen(true);
  };

  const openRemove = (terminal: PosTerminal) => {
    startAction();
    setRemoving(terminal);
    setRemoveOpen(true);
  };

  const list = terminals.data?.results;

  /** Whether the list still has the terminal (read when a dialog closes). */
  const listed = (terminal: PosTerminal | null) =>
    !!terminal &&
    !!queryClient
      .getQueryData<PosTerminalList>(posQueryKeys.terminals(facilityId))
      ?.results.some((item) => item.id === terminal.id);

  // A row that goes (removed here or elsewhere) takes its focused button
  // with it; focus then moves to Add terminal rather than off the sheet.
  const listedIds = useRef<string[]>([]);
  useEffect(() => {
    const now = (list ?? []).map((terminal) => terminal.id);
    const gone = listedIds.current.some((id) => !now.includes(id));
    listedIds.current = now;
    if (gone) refocusIfLost(addButtonRef.current);
  }, [list]);

  // a refused switch is shown in its row while the row is there
  const rowError =
    actionError &&
    list?.some((terminal) => terminal.id === actionError.terminalId)
      ? actionError
      : null;
  const sectionError = actionError && !rowError ? actionError : null;
  const labelBlocksRemoval =
    !!list &&
    list.some(
      (terminal) =>
        terminalRemoveBlock(terminal, { canSetAccountLabel }) ===
        "account_label",
    );

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 id={headingId} className="text-base font-semibold">
            {t("pos_admin__terminals")}
          </h3>
          <p className="text-sm text-muted-foreground">
            {t("pos_admin__terminals_description")}
          </p>
          {labelBlocksRemoval && (
            <p id={removeHintId} className="text-sm text-muted-foreground">
              {t("pos_admin__remove_needs_superuser")}
            </p>
          )}
        </div>
        <Button
          ref={addButtonRef}
          type="button"
          size="sm"
          variant="outline"
          onClick={() => openDialog(null)}
        >
          <PlusIcon aria-hidden="true" />
          {t("pos_admin__add_terminal")}
        </Button>
      </div>

      {/*
       * aria-live, not only role=status: a nested dialog hides the rest of
       * the sheet (aria-hidden) until it has closed, except live regions,
       * and these confirmations are written as it closes.
       */}
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-slot="terminals-status"
        className="flex items-center gap-1.5 text-sm font-medium text-green-700"
      >
        {notice && <CircleCheckIcon className="size-4" aria-hidden="true" />}
        {notice}
      </p>

      {sectionError && (
        <PosErrorAlert
          info={sectionError.info}
          error={sectionError.error}
          title={sectionError.title}
          message={sectionError.message}
        />
      )}

      {terminals.isPending && !terminals.isError ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3" aria-hidden="true">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
          <p className="sr-only" role="status">
            {t("loading")}
          </p>
        </div>
      ) : terminals.isError && !terminals.data ? (
        <RequestErrorAlert
          error={terminals.error}
          title={t("pos_admin__terminals_load_failed")}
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
      ) : !list || list.length === 0 ? (
        <EmptyState
          icon={
            <SmartphoneNfcIcon
              className="size-6 text-muted-foreground"
              aria-hidden="true"
            />
          }
          title={t("pos_admin__no_terminals_title")}
          description={t("pos_admin__no_terminals_description")}
        />
      ) : (
        <ItemGroup aria-labelledby={headingId} className="gap-2">
          {list.map((terminal) => (
            <TerminalItem
              key={terminal.id}
              facilityId={facilityId}
              terminal={terminal}
              canSetAccountLabel={canSetAccountLabel}
              removeHintId={removeHintId}
              error={rowError?.terminalId === terminal.id ? rowError : null}
              onEdit={() => openDialog(terminal)}
              onRemove={() => openRemove(terminal)}
              onToggleStart={startAction}
              onToggled={(saved) =>
                setNotice(
                  saved.is_active
                    ? t("pos_admin__terminal_activated", { name: saved.name })
                    : t("pos_admin__terminal_deactivated", {
                        name: saved.name,
                      }),
                )
              }
              onToggleFailed={(failed, error) => {
                const info = describePosError(error, "admin");
                setActionError({
                  terminalId: failed.id,
                  title: t("pos_admin__toggle_failed", { name: failed.name }),
                  info,
                  error,
                  ...(info.status === 404
                    ? { message: t("pos_admin__terminal_gone") }
                    : {}),
                });
              }}
            />
          ))}
        </ItemGroup>
      )}

      <PosTerminalDialog
        facilityId={facilityId}
        terminal={editing}
        session={editSession}
        open={editOpen}
        onOpenChange={setEditOpen}
        canSetAccountLabel={canSetAccountLabel}
        // also after the dialog was closed: the confirmation only
        onSaved={(saved, created) =>
          setNotice(
            created
              ? t("pos_admin__terminal_added", { name: saved.name })
              : t("pos_admin__terminal_saved", { name: saved.name }),
          )
        }
        // the row's edit button is gone with a terminal removed meanwhile
        finalFocus={() =>
          editing && !listed(editing) ? addButtonRef.current : true
        }
      />
      <RemoveTerminalDialog
        facilityId={facilityId}
        terminal={removing}
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        // also after the dialog was closed: the confirmation only
        onRemoved={(removed) =>
          setNotice(t("pos_admin__terminal_removed", { name: removed.name }))
        }
        // the row's remove button goes with the row
        finalFocus={() => (listed(removing) ? true : addButtonRef.current)}
      />
    </section>
  );
}

type TerminalItemProps = {
  facilityId: string;
  terminal: PosTerminal;
  canSetAccountLabel: boolean;
  /** The section's line saying why a labelled terminal cannot be removed. */
  removeHintId: string;
  /** Its switch was refused. */
  error: ActionError | null;
  onEdit: () => void;
  onRemove: () => void;
  onToggleStart: () => void;
  onToggled: (saved: PosTerminal) => void;
  onToggleFailed: (terminal: PosTerminal, error: APIError) => void;
};

function TerminalItem({
  facilityId,
  terminal,
  canSetAccountLabel,
  removeHintId,
  error,
  onEdit,
  onRemove,
  onToggleStart,
  onToggled,
  onToggleFailed,
}: TerminalItemProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const queryClient = useQueryClient();
  const refresh = useRefreshPosAdmin(facilityId);
  const busyId = useId();
  const key = posQueryKeys.terminals(facilityId);

  // The switch moves at once and moves back if the server refuses. Only
  // this terminal is set back, so another row's change survives.
  const toggle = useMutation<PosTerminal, APIError, boolean>({
    mutationFn: (active) =>
      apis.pos.terminals.update(terminal.id, { is_active: active }),
    networkMode: "always",
    onMutate: async (active) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<PosTerminalList>(key, (list) =>
        withTerminalActive(list, terminal.id, active),
      );
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<PosTerminalList>(key, (list) =>
        withTerminal(list, saved),
      );
      onToggled(saved);
    },
    onError: (error, active) => {
      queryClient.setQueryData<PosTerminalList>(key, (list) =>
        withTerminalActive(list, terminal.id, !active),
      );
      onToggleFailed(terminal, error);
    },
    // the config counts active terminals; the invoice's collect row reads it
    onSettled: () => void refresh(),
  });

  const Icon =
    terminal.terminal_type === "soundbox" ? Volume2Icon : SmartphoneIcon;
  const serial = terminalSerial(terminal);
  const name = terminal.name;
  // busy: the "In use" badge says why; a label: the section's line does
  const removeBlock = terminalRemoveBlock(terminal, { canSetAccountLabel });

  return (
    <Item
      variant="outline"
      size="sm"
      role="listitem"
      data-terminal-id={terminal.id}
      className={cn(
        "items-start sm:items-center",
        // the refusal takes a line of its own, under the switch
        error ? "flex-wrap" : "flex-nowrap",
      )}
    >
      <ItemMedia variant="icon" className="mt-0.5 sm:mt-0">
        <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="line-clamp-none flex-wrap">
          <span className="break-words">{name}</span>
          <Badge variant="secondary" size="sm">
            {posTerminalTypeLabel(t, terminal.terminal_type)}
          </Badge>
          {!terminal.is_active && (
            <Badge variant="neutral" size="sm" data-badge="inactive">
              {t("pos_admin__inactive")}
            </Badge>
          )}
          {terminal.busy && (
            <Badge id={busyId} variant="warning" size="sm" data-badge="in-use">
              <LoaderIcon aria-hidden="true" />
              {t("pos_admin__in_use")}
            </Badge>
          )}
        </ItemTitle>
        <ItemDescription className="line-clamp-none flex flex-wrap gap-x-3 gap-y-0.5">
          <span>
            {t("pos_admin__serial_label")}{" "}
            <span
              className="font-mono"
              data-serial={serial.full ? "full" : "masked"}
            >
              {serial.text}
            </span>
          </span>
          {terminal.account_label && (
            <span>
              {t("pos_admin__account_label")}{" "}
              <span className="font-mono">{terminal.account_label}</span>
            </span>
          )}
          <span>
            {terminal.location
              ? posLocationLabel(terminal.location)
              : t("pos_admin__no_location")}
          </span>
        </ItemDescription>
      </ItemContent>
      <ItemActions className="shrink-0 gap-1">
        <Switch
          checked={terminal.is_active}
          // stays focusable while the change is sent; a second flip waits
          readOnly={toggle.isPending}
          onCheckedChange={(active) => {
            onToggleStart();
            toggle.mutate(active);
          }}
          aria-label={t("pos_admin__toggle_terminal_named", { name })}
          className="mr-2"
        />
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          onClick={onEdit}
          aria-label={t("pos_admin__edit_terminal_named", { name })}
        >
          <PencilIcon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          onClick={onRemove}
          disabled={removeBlock !== null}
          focusableWhenDisabled
          aria-describedby={
            removeBlock === "busy"
              ? busyId
              : removeBlock === "account_label"
                ? removeHintId
                : undefined
          }
          aria-label={t("pos_admin__remove_terminal_named", { name })}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
      </ItemActions>
      {error && (
        <ItemFooter className="flex-col items-stretch">
          <PosErrorAlert
            info={error.info}
            error={error.error}
            title={error.title}
            message={error.message}
          />
        </ItemFooter>
      )}
    </Item>
  );
}
