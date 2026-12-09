import {
  DEFAULT_PAYMENT_LINK_EXPIRY_MS,
  DEFAULT_QR_CODE_EXPIRY_MS,
} from "./constants.ts";
import type { MetaConfig } from "../types/meta.ts";

export type PluginConfig = {
  /** Offered as the expiry of a new payment link, from now. */
  paymentLinkExpiryMs: number;
  /** Offered as the closing time of a new QR code, from now. */
  qrCodeExpiryMs: number;
  /** Between status checks of a QR code on screen; 0 turns them off. */
  qrAutoRefreshMs: number;
};

export const QR_AUTO_REFRESH_MS = 10 * 1000;
/** Each check asks Razorpay twice (the QR code and its payments). */
export const QR_AUTO_REFRESH_MIN_MS = 5 * 1000;

// The deployment's plug config is JSON; a number may arrive as a string.
const asNumber = (value: unknown): number | undefined => {
  const number =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number)
    ? number
    : undefined;
};

const positive = (value: unknown) => {
  const number = asNumber(value);
  return number !== undefined && number > 0 ? number : undefined;
};

/** The plugin's settings from the meta the host passes, with defaults. */
export function resolveConfig(config?: MetaConfig): PluginConfig {
  const refresh = asNumber(config?.qrAutoRefreshMs);
  return {
    paymentLinkExpiryMs:
      positive(config?.defaultPaymentLinkExpiryMs) ??
      DEFAULT_PAYMENT_LINK_EXPIRY_MS,
    qrCodeExpiryMs:
      positive(config?.defaultQrCodeExpiryMs) ?? DEFAULT_QR_CODE_EXPIRY_MS,
    qrAutoRefreshMs:
      refresh === undefined || refresh < 0
        ? QR_AUTO_REFRESH_MS
        : refresh === 0
          ? 0
          : Math.max(refresh, QR_AUTO_REFRESH_MIN_MS),
  };
}
