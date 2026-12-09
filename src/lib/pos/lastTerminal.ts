/*
 * The terminal a cashier last sent a payment to, per facility, so the next
 * collect form starts on it. Only the terminal id is stored. Storage that is
 * missing, full or refused (private browsing, blocked cookies) is ignored:
 * this is a convenience, never a reason for the form to fail.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import type { PosTerminal } from "../../types/pos.ts";

/** What this module needs of `localStorage`. */
export type KeyValueStorage = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

export const lastTerminalStorageKey = (facilityId: string) =>
  `care_razorpay:pos_terminal:${facilityId}`;

// a terminal id is a UUID; anything else in the slot was not written here
const STORED_ID = /^[0-9A-Za-z-]{1,64}$/;

/** `localStorage`, or null where reading it throws or it does not exist. */
const defaultStorage = (): KeyValueStorage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** The facility's remembered terminal id, or null. */
export function readLastTerminal(
  facilityId: string,
  storage: KeyValueStorage | null = defaultStorage()
): string | null {
  if (!storage || !facilityId) return null;
  try {
    const value = storage.getItem(lastTerminalStorageKey(facilityId));
    return value && STORED_ID.test(value) ? value : null;
  } catch {
    return null;
  }
}

/** Remembers the terminal for the facility; does nothing if storage refuses. */
export function rememberLastTerminal(
  facilityId: string,
  terminalId: string,
  storage: KeyValueStorage | null = defaultStorage()
): void {
  if (!storage || !facilityId || !STORED_ID.test(terminalId)) return;
  try {
    storage.setItem(lastTerminalStorageKey(facilityId), terminalId);
  } catch {
    // full or refused
  }
}

export function forgetLastTerminal(
  facilityId: string,
  storage: KeyValueStorage | null = defaultStorage()
): void {
  if (!storage || !facilityId) return;
  try {
    storage.removeItem(lastTerminalStorageKey(facilityId));
  } catch {
    // refused
  }
}

/**
 * The terminal the collect form starts on: the remembered one when it is
 * active and free, else the first active free one, else null (all busy or
 * none).
 */
export function pickDefaultTerminal(
  terminals: readonly Pick<PosTerminal, "id" | "is_active" | "busy">[],
  rememberedId: string | null
): string | null {
  const free = terminals.filter(
    (terminal) => terminal.is_active && !terminal.busy
  );
  return (
    free.find((terminal) => terminal.id === rememberedId)?.id ??
    free[0]?.id ??
    null
  );
}
