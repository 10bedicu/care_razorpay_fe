/*
 * Labels both POS surfaces show (the admin's terminal list and dialog, the
 * cashier's terminal picker). The keys are spelled out in `t(...)` so
 * `npm run check-i18n` sees them.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import type { PosTerminalType } from "../../types/pos.ts";
import type { Translate } from "./errors.ts";

/** "Android POS" or "Soundbox". */
export function posTerminalTypeLabel(
  t: Translate,
  type: PosTerminalType
): string {
  return type === "soundbox"
    ? t("pos__terminal_type_soundbox")
    : t("pos__terminal_type_android");
}
