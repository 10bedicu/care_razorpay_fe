/*
 * Whether a POS row shows, from the facility's POS config query
 * (`usePosConfig`). The config answers 403 to users with no billing or
 * facility rights and 404 when the backend plug predates POS (or the
 * facility is unknown): POS is simply not there for them, so the rows hide.
 * Any other failure (no answer, 5xx, 423) is a fault to retry, not an
 * absence, so the row stays and its sheet offers Retry.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import { APIError } from "../../apis/request.ts";
import type { PosConfig } from "../../types/pos.ts";

/**
 * - `loading`: no answer yet (hide the rows).
 * - `hidden`: 403 or 404 (hide the rows).
 * - `error`: any other failure, before any answer (show the row; Retry).
 * - `ready`: the config is known (an earlier answer stays usable when a
 *   later refetch fails).
 */
export type PosAccessState = "loading" | "hidden" | "error" | "ready";

export type PosAccess = {
  state: PosAccessState;
  config: PosConfig | undefined;
  /** The failure, for `error`. */
  error: unknown;
  /** Credentials and the vendor's address are set. */
  configured: boolean;
  /** POS is configured and the user may collect: the collect row shows. */
  canCollect: boolean;
  canManageTerminals: boolean;
  /** Superusers: credentials and account labels. */
  canManageCredentials: boolean;
  /** Either of the two above. */
  canManage: boolean;
  /**
   * The POS tab of the Configure Razorpay sheet shows: for those who manage
   * POS, and on a fault (the tab offers Retry). Hidden while loading and on
   * 403/404.
   */
  showsAdmin: boolean;
  /** 0 disables the collect row ("no terminals"). */
  activeTerminalCount: number;
  /** The server cancels a payment still waiting this long after its push. */
  paymentTimeoutSeconds: number | null;
};

export type PosConfigQueryState = {
  data?: PosConfig;
  error?: unknown;
};

/** Statuses that mean POS is not available to this user here. */
const ABSENT = new Set([403, 404]);

export function posAccess({ data, error }: PosConfigQueryState): PosAccess {
  const state: PosAccessState = data
    ? "ready"
    : error === undefined || error === null
      ? "loading"
      : error instanceof APIError && ABSENT.has(error.status)
        ? "hidden"
        : "error";
  const permissions = data?.permissions;
  const canManageTerminals = !!permissions?.can_manage_terminals;
  const canManageCredentials = !!permissions?.can_manage_credentials;
  const canManage = canManageTerminals || canManageCredentials;
  return {
    state,
    config: data,
    error: state === "error" ? error : null,
    configured: !!data?.configured,
    canCollect: !!data?.configured && !!permissions?.can_collect,
    canManageTerminals,
    canManageCredentials,
    canManage,
    showsAdmin: state === "error" || (state === "ready" && canManage),
    activeTerminalCount: data?.active_terminal_count ?? 0,
    paymentTimeoutSeconds: data?.payment_timeout_seconds ?? null,
  };
}

/**
 * Whether a menu offers "Collect on POS terminal". Not while the setup
 * loads, when POS is not there for the user (403, 404), or when the user may
 * not collect. On any other failure it is offered: its sheet says what went
 * wrong and has Retry.
 */
export const posCollectOffered = (access: PosAccess): boolean =>
  access.state === "error" || (access.state === "ready" && access.canCollect);
