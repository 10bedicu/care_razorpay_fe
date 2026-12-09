/*
 * A terminal's serial number as an admin types or pastes it. Razorpay lists
 * devices as "<serial>|ezetap_android" (Android POS) or
 * "<serial>|razorpay_pos_soundbox" (soundbox); the API takes the serial alone
 * plus the type, and adds the suffix itself.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import type { PosTerminalType } from "../../types/pos.ts";

/** The backend's pattern (POSTerminalCreateRequest.serial_number). */
export const POS_SERIAL_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const POS_SERIAL_MAX_LENGTH = 64;

/** The vendor's device suffix of each terminal type. */
export const POS_DEVICE_SUFFIXES: Record<PosTerminalType, string> = {
  android: "ezetap_android",
  soundbox: "razorpay_pos_soundbox",
};

export type NormalisedPosSerial = {
  /** The serial to send: trimmed, without a known device suffix. */
  serial: string;
  /** The type a pasted suffix names, else null (keep the type chosen). */
  terminalType: PosTerminalType | null;
  /** Whether `serial` matches POS_SERIAL_PATTERN. */
  valid: boolean;
};

export const isValidPosSerial = (serial: string) =>
  POS_SERIAL_PATTERN.test(serial);

/**
 * Trims the input and, when it ends in "|<a known suffix>" (any case,
 * spaces around the bar allowed), drops the suffix and reports the type it
 * names. Anything else is left as typed for validation to refuse: an
 * unknown suffix keeps its "|", which the pattern does not allow.
 */
export function normalisePosSerial(input: string): NormalisedPosSerial {
  let serial = input.trim();
  let terminalType: PosTerminalType | null = null;
  const bar = serial.lastIndexOf("|");
  if (bar !== -1) {
    const suffix = serial
      .slice(bar + 1)
      .trim()
      .toLowerCase();
    const type = (Object.keys(POS_DEVICE_SUFFIXES) as PosTerminalType[]).find(
      (key) => POS_DEVICE_SUFFIXES[key] === suffix
    );
    if (type) {
      serial = serial.slice(0, bar).trim();
      terminalType = type;
    }
  }
  return { serial, terminalType, valid: isValidPosSerial(serial) };
}
