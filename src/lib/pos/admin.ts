/*
 * What the POS admin sheet sends and shows: request bodies built from its
 * forms, the credential badge, and the terminal list as the active switch
 * changes it before the server answers.
 *
 * The server refuses any key it does not know and changes only the keys a
 * PATCH carries, so bodies hold exactly what the user may and did change.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import type {
  PosConfig,
  PosConfigUpdate,
  PosTerminal,
  PosTerminalCreate,
  PosTerminalList,
  PosTerminalType,
  PosTerminalUpdate,
} from "../../types/pos.ts";
import { normalisePosSerial } from "./serial.ts";

// --- terminal dialog ----------------------------------------------------------

export type TerminalFormValues = {
  name: string;
  terminal_type: PosTerminalType;
  serial_number: string;
  account_label: string;
  /** A location id, or "" for none. */
  location: string;
};

export type TerminalFormOptions = {
  /** Superusers only: the server refuses anyone else's change (403). */
  canSetAccountLabel: boolean;
};

/** The dialog's starting values: blank for a new terminal, else the terminal's. */
export function terminalFormDefaults(
  terminal: PosTerminal | null
): TerminalFormValues {
  return {
    name: terminal?.name ?? "",
    terminal_type: terminal?.terminal_type ?? "android",
    serial_number: terminal?.serial_number ?? "",
    account_label: terminal?.account_label ?? "",
    location: terminal?.location?.id ?? "",
  };
}

/**
 * The serial field after the user typed or pasted `raw`. A pasted device id
 * ("<serial>|ezetap_android") becomes the serial alone plus the type its
 * suffix names; anything else is kept as typed, for validation to judge.
 */
export function serialFieldChange(raw: string): {
  value: string;
  terminalType: PosTerminalType | null;
} {
  const { serial, terminalType } = normalisePosSerial(raw);
  return terminalType ? { value: serial, terminalType } : { value: raw, terminalType: null };
}

/**
 * POST `pos_terminal/`. The account label is sent only by those who may set
 * it and only when there is one; the location only when one is chosen.
 */
export function terminalCreateBody(
  facilityId: string,
  values: TerminalFormValues,
  { canSetAccountLabel }: TerminalFormOptions
): PosTerminalCreate {
  const body: PosTerminalCreate = {
    facility: facilityId,
    name: values.name.trim(),
    terminal_type: values.terminal_type,
    serial_number: normalisePosSerial(values.serial_number).serial,
  };
  const label = values.account_label.trim();
  if (canSetAccountLabel && label) body.account_label = label;
  if (values.location) body.location = values.location;
  return body;
}

/**
 * PATCH `pos_terminal/{id}/` with the keys the user changed, and nothing
 * else: a location the user may not list is never cleared by accident, and
 * the type and serial number are never sent. Empty when nothing changed.
 */
export function terminalUpdateBody(
  terminal: PosTerminal,
  values: TerminalFormValues,
  { canSetAccountLabel }: TerminalFormOptions
): PosTerminalUpdate {
  const body: PosTerminalUpdate = {};
  const name = values.name.trim();
  if (name !== terminal.name) body.name = name;
  const label = values.account_label.trim();
  if (canSetAccountLabel && label !== (terminal.account_label ?? "")) {
    body.account_label = label;
  }
  const location = values.location || null;
  if (location !== (terminal.location?.id ?? null)) body.location = location;
  return body;
}

// --- terminal list --------------------------------------------------------------

/** The list with one terminal's `is_active` set, for the switch's optimistic update. */
export function withTerminalActive(
  list: PosTerminalList | undefined,
  terminalId: string,
  active: boolean
): PosTerminalList | undefined {
  if (!list) return list;
  return {
    ...list,
    results: list.results.map((terminal) =>
      terminal.id === terminalId ? { ...terminal, is_active: active } : terminal
    ),
  };
}

/** The list with the server's copy of a terminal in place of the old one. */
export function withTerminal(
  list: PosTerminalList | undefined,
  saved: PosTerminal
): PosTerminalList | undefined {
  if (!list) return list;
  return {
    ...list,
    results: list.results.map((terminal) =>
      terminal.id === saved.id ? saved : terminal
    ),
  };
}

/** The list without a terminal the server has removed. */
export function withoutTerminal(
  list: PosTerminalList | undefined,
  terminalId: string
): PosTerminalList | undefined {
  if (!list || !list.results.some((terminal) => terminal.id === terminalId)) {
    return list;
  }
  return {
    ...list,
    count: Math.max(0, list.count - 1),
    results: list.results.filter((terminal) => terminal.id !== terminalId),
  };
}

/**
 * Why a terminal cannot be removed now, or null when it can:
 * - `account_label`: it has an account label, and only a superuser may
 *   remove one of those (the server answers 403 to anyone else). Checked
 *   first, as the server does: it lasts, while `busy` passes.
 * - `busy`: a payment holds it (the server answers 409).
 */
export type TerminalRemoveBlock = "busy" | "account_label";

export function terminalRemoveBlock(
  terminal: Pick<PosTerminal, "busy" | "account_label">,
  { canSetAccountLabel }: TerminalFormOptions
): TerminalRemoveBlock | null {
  if (!canSetAccountLabel && terminal.account_label) return "account_label";
  if (terminal.busy) return "busy";
  return null;
}

/**
 * The serial as the list shows it: the full number for those who manage
 * terminals (the server sends it to them only), else its last four.
 */
export function terminalSerial(
  terminal: Pick<PosTerminal, "serial_number" | "serial_last4">
): { full: boolean; text: string } {
  return terminal.serial_number
    ? { full: true, text: terminal.serial_number }
    : { full: false, text: `•••• ${terminal.serial_last4}` };
}

// --- credentials ------------------------------------------------------------------

/**
 * Whether the facility's own credentials are complete (a username and a
 * saved key): what the server needs before it uses them.
 */
const overrideComplete = (override: PosConfig["override"]): boolean =>
  !!override?.username && override.has_api_key;

/**
 * Which credentials the facility has:
 * - `facility`: its own (in use, or complete but unused because the
 *   deployment has no POS server address: see `posSetupIssue`).
 * - `deployment`: the deployment's default credentials are in use.
 * - `none`: no usable credentials.
 *
 * The server's `credential_source` is null whenever POS is off, even with
 * the facility's credentials saved, so a complete override counts as
 * `facility` on its own.
 */
export type PosCredentialState = "facility" | "deployment" | "none";

export function credentialState(
  config: Pick<PosConfig, "credential_source" | "override">
): PosCredentialState {
  if (config.credential_source) return config.credential_source;
  return overrideComplete(config.override) ? "facility" : "none";
}

/**
 * Why payments cannot be sent to terminals yet, as far as the config tells:
 * - null: they can (`configured`).
 * - `vendor_address`: the facility's own credentials are saved and complete,
 *   so the one thing missing is the deployment's POS server address (which
 *   no API reports, and only the team that runs CARE can set).
 * - `not_set_up`: credentials, that address, or both are missing; the
 *   config does not say which (managers never see the override).
 */
export type PosSetupIssue = "vendor_address" | "not_set_up";

export function posSetupIssue(
  config: Pick<PosConfig, "configured" | "override">
): PosSetupIssue | null {
  if (config.configured) return null;
  return overrideComplete(config.override) ? "vendor_address" : "not_set_up";
}

export type CredentialsFormValues = {
  username: string;
  /** Write-only: never filled from the server, cleared after a save. */
  api_key: string;
  org_code: string;
};

/** The form's starting values. The key is always blank: no API returns it. */
export function credentialsFormDefaults(
  config: Pick<PosConfig, "override">
): CredentialsFormValues {
  return {
    username: config.override?.username ?? "",
    api_key: "",
    org_code: config.override?.org_code ?? "",
  };
}

/** The key must be entered when the facility has none saved. */
export function credentialsKeyRequired(
  config: Pick<PosConfig, "override">
): boolean {
  return !config.override?.has_api_key;
}

/**
 * PUT `pos_config/{facility}/`. `org_code` is always sent, since leaving it
 * out clears it; a blank key is left out, which keeps the saved one.
 */
export function credentialsBody(values: CredentialsFormValues): PosConfigUpdate {
  const body: PosConfigUpdate = {
    username: values.username.trim(),
    org_code: values.org_code.trim(),
  };
  if (values.api_key.trim()) body.api_key = values.api_key;
  return body;
}
