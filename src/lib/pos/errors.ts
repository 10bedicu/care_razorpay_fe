/*
 * What a failed POS request means to the user: the i18n key to show, the
 * form field it belongs under, and the payment it is about.
 *
 * Show the text with `posErrorText(t, info)`, never `t(info.key)`: that call
 * is the one place these keys are translated, and `npm run check-i18n` reads
 * POS_ERROR_I18N_KEYS to check every one of them is in the locale.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import { APIError, errorCode } from "../../apis/request.ts";
import type {
  PosAdminErrorCode,
  PosCollectErrorCode,
  PosErrorBody,
  PosPayment,
  PosPaymentErrorCode,
} from "../../types/pos.ts";

/**
 * `collect`: payment requests (create, list, refresh, cancel), keys
 * `pos__error_<code>`. `admin`: terminal and credential requests, keys
 * `pos_admin__error_<code>`.
 */
export type PosErrorScope = "collect" | "admin";

/** A translate function: react-i18next's `t` from `useTranslation(I18NNAMESPACE)`. */
export type Translate = {
  (key: string): string;
  (key: string, values: Record<string, string>): string;
};

/** Codes made here when the server sent none (from the HTTP status). */
export type PosClientErrorCode =
  "locked" | "forbidden" | "network" | "not_found" | "generic";

export type PosErrorInfo = {
  /**
   * The server's `code`; for a body that did not parse, the first error's
   * `type` (for example `string_too_long`); otherwise a PosClientErrorCode.
   */
  code: string;
  /** The i18n key to show; a generic one for a code this module does not know. */
  key: string;
  /** Interpolation values for `key`. */
  values?: Record<string, string>;
  /** The form field to show it under; absent for a form-level alert. */
  field?: string;
  /** The payment the refusal is about (the blocking one, or the failed push). */
  payment?: PosPayment;
  /** HTTP status; 0 when the request never got an answer; null for a non-HTTP error. */
  status: number | null;
  /** The server's own (English) message; "" when it sent none. */
  detail: string;
};

const COLLECT = "pos__error_";
const ADMIN = "pos_admin__error_";

const CLIENT_CODES: readonly PosClientErrorCode[] = [
  "locked",
  "forbidden",
  "network",
  "not_found",
  "generic",
];

/**
 * Refusals of payment requests, with the form field each belongs under in
 * the collect form (`amount`, `terminal`, `mode`) or `null` for the form.
 * The server's own `field` is not used: it names request keys, some of
 * which (`invoice`, `limit`) are not form fields.
 */
const COLLECT_FIELDS: Record<PosCollectErrorCode, string | null> = {
  invalid_request: null,
  amount_invalid: "amount",
  amount_exceeds_outstanding: "amount",
  invoice_not_collectible: null,
  pos_not_configured: null,
  terminal_inactive: "terminal",
  mode_not_supported: "mode",
  invoice_not_found: null,
  terminal_not_found: "terminal",
  terminal_busy: "terminal",
  invoice_busy: null,
  unrecorded_payment: null,
  abdm_order_open: null,
  // the location is chosen in the host's Collect payment form, not here
  location_not_found: null,
  location_facility_mismatch: null,
  location_forbidden: null,
  credentials_rejected: null,
  terminal_not_registered: "terminal",
  mode_not_enabled: "mode",
  amount_rejected: "amount",
  terminal_offline: "terminal",
  terminal_busy_at_vendor: "terminal",
  vendor_rejected: null,
  vendor_unreachable: null,
  push_in_progress: null,
};

/**
 * Refusals of terminal and credential requests, with the field each belongs
 * under in the terminal dialog (`serial_number`, `location`,
 * `account_label`) or the credentials form (`api_key`); `null` for the form.
 */
const ADMIN_FIELDS: Record<PosAdminErrorCode, string | null> = {
  invalid_request: null,
  api_key_required: "api_key",
  pos_payments_in_flight: null,
  terminal_serial_exists: "serial_number",
  location_not_found: "location",
  location_facility_mismatch: "location",
  account_label_forbidden: "account_label",
  terminal_busy: null,
};

/** `error_code` values a payment record can carry, each with a `pos__error_` key. */
const PAYMENT_ERROR_CODES: readonly Exclude<PosPaymentErrorCode, "">[] = [
  "credentials_rejected",
  "terminal_not_registered",
  "mode_not_enabled",
  "amount_rejected",
  "terminal_offline",
  "terminal_busy_at_vendor",
  "vendor_rejected",
  "vendor_unreachable",
  "push_unconfirmed",
  "payment_declined",
  "timed_out",
  "expired_unconfirmed",
  "payment_in_progress",
  "settlement_failed",
  "settlement_conflict",
];

/** A variant naming the blocking invoice, used when the refusal embeds it. */
const WITH_INVOICE = "_invoice";
const INVOICE_VARIANTS = new Set(["terminal_busy"]);

const has = <T extends string>(table: Record<T, unknown>, code: string) =>
  Object.prototype.hasOwnProperty.call(table, code);

const fieldsOf = (scope: PosErrorScope): Record<string, string | null> =>
  scope === "collect" ? COLLECT_FIELDS : ADMIN_FIELDS;

const prefixOf = (scope: PosErrorScope) =>
  scope === "collect" ? COLLECT : ADMIN;

/** Whether this module has a message for the code in the scope. */
export function isKnownPosErrorCode(code: string, scope: PosErrorScope) {
  return (
    has(fieldsOf(scope), code) ||
    (CLIENT_CODES as readonly string[]).includes(code)
  );
}

/** The i18n key for a code: `pos__error_<code>`, or the scope's generic key. */
export function posErrorKey(code: string, scope: PosErrorScope): string {
  return `${prefixOf(scope)}${isKnownPosErrorCode(code, scope) ? code : "generic"}`;
}

/** The form field a code belongs under, or undefined for a form-level message. */
export function posErrorField(
  code: string,
  scope: PosErrorScope
): string | undefined {
  const fields = fieldsOf(scope);
  return has(fields, code) ? (fields[code] ?? undefined) : undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** A payment as the server embeds it: only an object that looks like a record. */
const asPayment = (value: unknown): PosPayment | undefined =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.status === "string"
    ? (value as PosPayment)
    : undefined;

/** The `{code, detail, field?, payment?}` body of a POS refusal, or null. */
export function posErrorBody(error: unknown): PosErrorBody | null {
  if (!(error instanceof APIError) || error.status === 0) return null;
  const data = error.data;
  if (!isRecord(data) || typeof data.code !== "string" || !data.code) {
    return null;
  }
  return {
    code: data.code,
    detail: typeof data.detail === "string" ? data.detail : "",
    ...(typeof data.field === "string" ? { field: data.field } : {}),
    ...(asPayment(data.payment) ? { payment: asPayment(data.payment) } : {}),
  };
}

/**
 * A body the server did not parse (400 `{errors: [{type, loc, msg}]}`):
 * `{field}` from the first error's `loc[0]` (absent for the body as a
 * whole), or null for any other error.
 */
const validationError = (error: APIError): { field?: string } | null => {
  if (error.status !== 400 || !isRecord(error.data)) return null;
  const { errors } = error.data;
  if (!Array.isArray(errors) || errors.length === 0) return null;
  const loc = isRecord(errors[0]) ? errors[0].loc : undefined;
  return Array.isArray(loc) && typeof loc[0] === "string"
    ? { field: loc[0] }
    : {};
};

/**
 * What a failed POS request means, for `posErrorText`. Every error gets a
 * key: an unknown code falls back to the scope's generic message (show
 * `detail` beside it if useful).
 *
 * - A refusal (`{code, …}`): its key and field (see the tables above), and
 *   the embedded `payment` when there is one.
 * - A body that did not parse (`{errors: [...]}`): `invalid_request`, under
 *   the field its first error names.
 * - Otherwise by status: 423 `locked`, 403 `forbidden`, 404 `not_found`,
 *   no answer `network`, anything else `generic`.
 */
export function describePosError(
  error: unknown,
  scope: PosErrorScope
): PosErrorInfo {
  const status = error instanceof APIError ? error.status : null;
  const detail =
    error instanceof APIError && status !== 0 ? (error.message ?? "") : "";
  const body = posErrorBody(error);

  if (body) {
    const known = isKnownPosErrorCode(body.code, scope);
    const invoice = body.payment?.invoice_number;
    const variant =
      known && INVOICE_VARIANTS.has(body.code) && invoice ? WITH_INVOICE : "";
    return {
      code: body.code,
      key: posErrorKey(body.code, scope) + variant,
      ...(variant ? { values: { invoice: invoice as string } } : {}),
      ...(posErrorField(body.code, scope)
        ? { field: posErrorField(body.code, scope) }
        : {}),
      ...(body.payment ? { payment: body.payment } : {}),
      status,
      detail,
    };
  }

  const invalid = error instanceof APIError ? validationError(error) : null;
  if (invalid) {
    return {
      code: errorCode(error),
      key: posErrorKey("invalid_request", scope),
      ...invalid,
      status,
      detail,
    };
  }

  const fallback = errorCode(error);
  const code: PosClientErrorCode =
    fallback === "locked" || fallback === "forbidden" || fallback === "network"
      ? fallback
      : status === 404
        ? "not_found"
        : "generic";
  return { code, key: posErrorKey(code, scope), status, detail };
}

/**
 * The `pos__error_<code>` key for a payment record's `error_code`, or null
 * for none and for a code this module does not know (show the record's
 * `error_message` then).
 */
export function posPaymentErrorKey(code: string): string | null {
  return (PAYMENT_ERROR_CODES as readonly string[]).includes(code)
    ? `${COLLECT}${code}`
    : null;
}

/** The message for a described error, or for `{key}` from `posPaymentErrorKey`. */
export function posErrorText(
  t: Translate,
  message: Pick<PosErrorInfo, "key" | "values">
): string {
  return message.values ? t(message.key, message.values) : t(message.key);
}

/** Every key the helpers above can return; `npm run check-i18n` checks them all. */
export const POS_ERROR_I18N_KEYS: readonly string[] = [
  ...new Set([
    ...[...Object.keys(COLLECT_FIELDS), ...CLIENT_CODES].map(
      (code) => `${COLLECT}${code}`
    ),
    ...[...Object.keys(ADMIN_FIELDS), ...CLIENT_CODES].map(
      (code) => `${ADMIN}${code}`
    ),
    ...PAYMENT_ERROR_CODES.map((code) => `${COLLECT}${code}`),
    ...[...INVOICE_VARIANTS].flatMap((code) => [
      `${COLLECT}${code}${WITH_INVOICE}`,
      `${ADMIN}${code}${WITH_INVOICE}`,
    ]),
  ]),
];
