/*
 * How soon a new payment link or QR code may expire. The plug refuses an
 * expiry closer than these (api/serializers/payment_link.py, qr_code.py), so
 * the forms check the same rule before sending.
 */

export const PAYMENT_LINK_MIN_LEAD_MS = 15 * 60 * 1000;
export const QR_CODE_MIN_LEAD_MS = 2 * 60 * 1000;

/** The server checks against its own clock, after the request has travelled. */
export const EXPIRY_SLACK_MS = 10 * 1000;

/** Whether the server would refuse `expiry` as too soon, sent at `now`. */
export function isExpiryTooSoon(
  expiry: Date,
  minLeadMs: number,
  now: number = Date.now()
): boolean {
  return expiry.getTime() < now + minLeadMs + EXPIRY_SLACK_MS;
}

/** The lead as whole minutes, for messages. */
export const leadMinutes = (minLeadMs: number) =>
  Math.ceil(minLeadMs / (60 * 1000));

/** A default expiry `durationMs` from now, never inside the minimum lead. */
export function defaultExpiry(
  durationMs: number,
  minLeadMs: number,
  now: number = Date.now()
): Date {
  return new Date(now + Math.max(durationMs, minLeadMs + 60 * 1000));
}
