import type { HostLocationListParams } from "../types/pos.ts";

/** Lists of an invoice's payment links: `[PAYMENT_LINKS_QUERY_KEY, invoiceId]`. */
export const PAYMENT_LINKS_QUERY_KEY = "razorpayPaymentLinks";
/** Lists of an invoice's QR codes: `[QR_CODES_QUERY_KEY, invoiceId]`. */
export const QR_CODES_QUERY_KEY = "razorpayQRCodes";
/** A link's status check (POST refresh): `[…, linkId]`. */
export const PAYMENT_LINK_STATUS_QUERY_KEY = "razorpayPaymentLinkStatus";
/** A QR code's status check (POST refresh): `[…, qrId]`. */
export const QR_CODE_STATUS_QUERY_KEY = "razorpayQRCodeStatus";

const POS = ["care_razorpay", "pos"] as const;

/**
 * Razorpay POS queries, all under `["care_razorpay", "pos"]`. Keys carry ids
 * and list parameters only, never credentials or anything typed into a form.
 * A shorter key is a prefix of the longer ones, so it invalidates them all:
 * `payments(invoiceId)` covers every `limit`, `locations(facilityId)` every
 * search.
 */
export const posQueryKeys = {
  all: POS,
  /** GET pos_config/{facilityId}/ */
  config: (facilityId: string) => [...POS, "config", facilityId] as const,
  /** GET pos_terminal/?facility= */
  terminals: (facilityId: string) => [...POS, "terminals", facilityId] as const,
  /** GET pos_payment/?invoice=&limit=; without `limit`, the prefix of every list. */
  payments: (invoiceId: string, limit?: number) =>
    limit === undefined
      ? ([...POS, "payments", invoiceId] as const)
      : ([...POS, "payments", invoiceId, { limit }] as const),
  /** One payment, as its refresh (or retrieve) last answered. */
  payment: (paymentId: string) => [...POS, "payment", paymentId] as const,
  /** The host's locations that the user may list; without `params`, the prefix. */
  locations: (facilityId: string, params?: HostLocationListParams) =>
    params === undefined
      ? ([...POS, "locations", facilityId] as const)
      : ([...POS, "locations", facilityId, params] as const),
};

/** One of the host's locations, for its name: `[…, facilityId, locationId]`. */
export const LOCATION_QUERY_KEY = "razorpayLocation";
