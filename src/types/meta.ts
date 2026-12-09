/** Settings a deployment gives this plugin in its CARE plug config. */
export type MetaConfig = {
  /** Milliseconds until a new payment link expires, as offered in the form. */
  defaultPaymentLinkExpiryMs?: number;
  /** Milliseconds until a new QR code closes, as offered in the form. */
  defaultQrCodeExpiryMs?: number;
  /** Milliseconds between status checks of an open QR code; 0 turns them off. */
  qrAutoRefreshMs?: number;
};

export type Meta = {
  name?: string;
  url?: string;
  config?: MetaConfig;
};

/** The host passes the plugin's meta to every pluggable component. */
export type WithMeta<T = unknown> = T & {
  __meta?: Meta;
};
