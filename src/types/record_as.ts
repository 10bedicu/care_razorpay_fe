export const RECONCILIATION_TYPES = ["payment", "advance"] as const;

export type ReconciliationType = (typeof RECONCILIATION_TYPES)[number];

export const ISSUER_TYPES = ["patient", "insurer"] as const;

export type IssuerType = (typeof ISSUER_TYPES)[number];

/**
 * How CARE records the payment once Razorpay confirms it: the choices the
 * host's Collect payment form offers for a manual payment. Sent as
 * `record_as` with a link, a QR code or a POS payment made from that form.
 * Without it the backend records a payment from the patient, with a POS
 * terminal's location and no note of the user's.
 */
export type RecordAs = {
  reconciliation_type?: ReconciliationType;
  issuer_type?: IssuerType;
  /** A facility location's id. */
  location?: string | null;
  note?: string | null;
};

/**
 * `record_as` on a link's, a QR code's or a POS payment's record: what was
 * asked for, with the location's name. `null` when nothing was asked for;
 * absent from a backend that predates it.
 */
export type RecordAsDetails = {
  reconciliation_type: ReconciliationType;
  issuer_type: IssuerType;
  location: { id: string; name: string } | null;
  note: string | null;
};
