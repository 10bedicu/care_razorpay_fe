/*
 * The Razorpay POS API of the backend plug (`/api/care_razorpay/pos_*`), as
 * its serializers render it (care_razorpay/api/serializers/pos.py) and its
 * tests assert it (tests/test_pos_api.py). Money is a decimal string.
 *
 * Every request body is refused (400) when it carries a key the server does
 * not know, so the request types list exactly what may be sent.
 */

import type { RecordAs, RecordAsDetails } from "./record_as.ts";

// --- config ---------------------------------------------------------------

/** Where the facility's POS credentials come from; `null` when there are none. */
export type PosCredentialSource = "facility" | "deployment" | null;

export type PosPermissions = {
  /** May send payments to a terminal (WRITE on payment reconciliations). */
  can_collect: boolean;
  /** May add, change and remove the facility's terminals (superuser or facility update). */
  can_manage_terminals: boolean;
  /** May set the facility's POS credentials and account labels: superusers only. */
  can_manage_credentials: boolean;
};

/** The facility's own credentials, shown to superusers only; the key never is. */
export type PosCredentialOverride = {
  username: string;
  org_code: string;
  has_api_key: boolean;
  /** ISO date-time of the last change. */
  modified_date: string;
};

/** GET `pos_config/{facility_id}/`, and the answer to its PUT. */
export type PosConfig = {
  facility: string;
  /** Credentials and the vendor's address are both set. */
  configured: boolean;
  credential_source: PosCredentialSource;
  deployment_configured: boolean;
  /** Active terminals of the facility, whoever asks. */
  active_terminal_count: number;
  /** A pushed payment still waiting this long is cancelled by the server. */
  payment_timeout_seconds: number;
  permissions: PosPermissions;
  /** Superusers only, when the facility has its own credentials; else `null`. */
  override: PosCredentialOverride | null;
};

/**
 * PUT `pos_config/{facility_id}/` (superusers). `org_code` is always sent: a
 * PUT without it clears it. `api_key` left out (or blank) keeps the stored
 * key; it is required the first time (`api_key_required`).
 */
export type PosConfigUpdate = {
  /** 1-64 characters. */
  username: string;
  /** At most 255 characters; write-only. */
  api_key?: string;
  /** At most 25 characters; "" for none. */
  org_code: string;
};

// --- terminals --------------------------------------------------------------

export type PosTerminalType = "android" | "soundbox";

/** "ALL" lets the customer choose on the terminal. A soundbox takes UPI only. */
export type PosMode = "ALL" | "CARD" | "UPI" | "BHARATQR";

/** A terminal's location, as the terminal API renders it. */
export type PosLocation = {
  id: string;
  name: string;
  parent_name: string | null;
};

/** An item of GET `pos_terminal/?facility=`, and the answer to its POST and PATCH. */
export type PosTerminal = {
  id: string;
  name: string;
  terminal_type: PosTerminalType;
  /** The last four characters of the serial number, for everyone. */
  serial_last4: string;
  location: PosLocation | null;
  is_active: boolean;
  /** A payment in progress holds the terminal. */
  busy: boolean;
  /** The first is the default: `["ALL","CARD","UPI","BHARATQR"]` or `["UPI"]`. */
  modes: PosMode[];
  /** Present for users who manage terminals only (the key is absent otherwise). */
  serial_number?: string;
  /** Present for users who manage terminals only; "" when none. */
  account_label?: string;
};

/**
 * GET `pos_terminal/?facility=`: active terminals for those who collect, all
 * of them for those who manage terminals; ordered by name. Not paginated.
 */
export type PosTerminalList = {
  count: number;
  results: PosTerminal[];
};

/** POST `pos_terminal/` (those who manage terminals). */
export type PosTerminalCreate = {
  facility: string;
  /** 1-100 characters. */
  name: string;
  terminal_type: PosTerminalType;
  /** `^[A-Za-z0-9_-]{1,64}$`, without the "|ezetap_android" suffix. */
  serial_number: string;
  /** Superusers only (403 `account_label_forbidden` otherwise); at most 64. */
  account_label?: string;
  /** A location of the same facility. */
  location?: string | null;
  is_active?: boolean;
};

/**
 * PATCH `pos_terminal/{id}/`: only the keys sent change; `location: null`
 * clears it. Serial number, type and facility are fixed once created.
 */
export type PosTerminalUpdate = {
  name?: string;
  /** Superusers only, when it differs from the stored one. */
  account_label?: string;
  location?: string | null;
  is_active?: boolean;
  terminal_type?: never;
  serial_number?: never;
  facility?: never;
};

// --- payments ---------------------------------------------------------------

/**
 * `initiating`, `pushed`, `cancel_requested` and `unknown` hold the terminal
 * and the invoice; the rest are final.
 */
export type PosPaymentStatus =
  | "initiating"
  | "pushed"
  | "cancel_requested"
  | "unknown"
  | "paid"
  | "failed"
  | "cancelled"
  | "expired";

/** How far the request got on the terminal, from the vendor's message code. */
export type PosVendorStage = "queued" | "sent" | "received" | "done";

export type PosCancelSource = "care" | "timeout" | "terminal";

/** The core payment method a paid payment was recorded with; "" until paid. */
export type PosPaymentMethod = "ccca" | "debc" | "ddpo" | "cash" | "chck" | "";

/** A refusal of the push by the vendor (HTTP 422; also a failed record's code). */
export type PosVendorRefusalCode =
  | "credentials_rejected"
  | "terminal_not_registered"
  | "mode_not_enabled"
  | "amount_rejected"
  | "terminal_offline"
  | "terminal_busy_at_vendor"
  | "vendor_rejected";

/** `error_code` of a payment record; "" when there is none. */
export type PosPaymentErrorCode =
  | ""
  | PosVendorRefusalCode
  | "vendor_unreachable"
  | "push_unconfirmed"
  | "payment_declined"
  | "timed_out"
  | "expired_unconfirmed"
  | "payment_in_progress"
  | "settlement_failed"
  | "settlement_conflict";

/** What the vendor reported for a payment it took. Only `txn_id` is always set. */
export type PosTxn = {
  txn_id: string;
  rrn: string | null;
  auth_code: string | null;
  payment_mode: string | null;
  card_brand: string | null;
  card_type: string | null;
  card_last4: string | null;
  tid: string | null;
  mid: string | null;
  /** ISO date-time, as the vendor reported it. */
  paid_at: string | null;
};

export type PosUserRef = {
  id: string;
  name: string;
};

/** A payment record: every POS payment response, and `payment` in a refusal. */
export type PosPayment = {
  id: string;
  invoice_id: string;
  /** "" when the invoice has no number. */
  invoice_number: string;
  terminal: Pick<PosTerminal, "id" | "name" | "terminal_type">;
  amount: string;
  mode: PosMode;
  status: PosPaymentStatus;
  vendor_stage: PosVendorStage | null;
  error_code: PosPaymentErrorCode;
  /** The server's (English) explanation of `error_code`; "" when none. */
  error_message: string;
  /** What was recorded; set once paid (and as evidence on `settlement_*` rows). */
  paid_amount: string | null;
  method: PosPaymentMethod;
  /** The core payment reconciliation, while it is active and complete. */
  reconciliation_id: string | null;
  /** Set when paid, and on `settlement_failed` / `settlement_conflict` rows. */
  txn: PosTxn | null;
  needs_review: boolean;
  /** One reason per line; "" when none. */
  review_reason: string;
  cancel_source: PosCancelSource | null;
  /** `pushed`, or `unknown` with a vendor request id, and not `settlement_failed`. */
  can_cancel: boolean;
  /** False while the server backs off a vendor that did not answer. */
  vendor_reachable: boolean;
  /** `null` when the user is gone. */
  created_by: PosUserRef | null;
  created_date: string;
  pushed_at: string | null;
  /** `pushed_at` + `payment_timeout_seconds`: the server cancels a payment still waiting then. */
  timeout_at: string | null;
  /** The server's clock when it rendered the record. */
  server_time: string;
  /** How CARE records what is paid, when that was asked for (RecordAsDetails). */
  record_as?: RecordAsDetails | null;
};

/** Why no new payment can be started on the invoice, from the server. */
export type PosBlockedCode = "abdm_order_open" | "unrecorded_payment";

/** GET `pos_payment/?invoice=&limit=`. */
export type PosPaymentList = {
  /** Every payment of the invoice, not just those returned. */
  count: number;
  /** Newest first, at most `limit` (1-50, default 5). */
  results: PosPayment[];
  /** What a new payment asks for by default: the outstanding, floored, never negative. */
  outstanding: string;
  /** The payment still holding the invoice, if any. */
  active_payment_id: string | null;
  blocked_code: PosBlockedCode | null;
};

/** POST `pos_payment/` (those who collect). */
export type PosPaymentCreate = {
  invoice: string;
  terminal: string;
  /** At most 2 decimals; default: the outstanding. Send a 2-decimal string. */
  amount?: string;
  /** One of the terminal's `modes`; default its first. */
  mode?: PosMode;
  /** How CARE records the payment; its location replaces the terminal's. */
  record_as?: RecordAs;
};

// --- errors -----------------------------------------------------------------

/** `code` of a refusal of a payment request (create, list, refresh, cancel). */
export type PosCollectErrorCode =
  | "invalid_request"
  | "amount_invalid"
  | "amount_exceeds_outstanding"
  | "invoice_not_collectible"
  | "pos_not_configured"
  | "terminal_inactive"
  | "mode_not_supported"
  | "invoice_not_found"
  | "terminal_not_found"
  | "terminal_busy"
  | "invoice_busy"
  | "unrecorded_payment"
  | "abdm_order_open"
  // the location of `record_as`
  | "location_not_found"
  | "location_facility_mismatch"
  | "location_forbidden"
  | PosVendorRefusalCode
  | "vendor_unreachable"
  | "push_in_progress";

/** `code` of a refusal of a terminal or credentials request. */
export type PosAdminErrorCode =
  | "invalid_request"
  | "api_key_required"
  | "pos_payments_in_flight"
  | "terminal_serial_exists"
  | "location_not_found"
  | "location_facility_mismatch"
  | "account_label_forbidden"
  | "terminal_busy";

/**
 * The body of a refusal (`APIError.data`). 401, 403, 404 (of a path object)
 * and 423 come as `{detail}` only; a body that does not parse comes as
 * `{errors: [{type, loc, msg}]}`.
 */
export type PosErrorBody = {
  code: PosCollectErrorCode | PosAdminErrorCode | (string & {});
  detail: string;
  /** The request key the refusal is about. */
  field?: string;
  /** The payment the refusal is about: the blocking one, or the failed push. */
  payment?: PosPayment;
};

// --- host locations -----------------------------------------------------------

/**
 * An item of the host's GET `/api/v1/facility/{facility_id}/location/`
 * (`FacilityLocationListSpec`), the part this plugin reads. Only locations the
 * user may list are returned.
 */
export type HostLocation = {
  id: string;
  name: string;
  description: string;
  status: "active" | "inactive" | "unknown";
  mode: "kind" | "instance";
  form: string;
  sort_index: number | null;
  /** The parent location, or `{}` for a root location. */
  parent: { id?: string; name?: string };
};

/** The host's location list: `{count, results}` (limit/offset, at most 200 a page). */
export type HostLocationList = {
  count: number;
  results: HostLocation[];
};

export type HostLocationListParams = {
  /** Case-insensitive part of the name. */
  name?: string;
  /** `kind`: a group of places (a ward, a block); `instance`: one place (a bed, a room). */
  mode?: HostLocation["mode"];
  /** Default "active". */
  status?: HostLocation["status"];
  /** 1-200; default 200. */
  limit?: number;
  offset?: number;
};
