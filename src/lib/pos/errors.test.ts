import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { APIError } from "../../apis/request.ts";
import type { PosPayment } from "../../types/pos.ts";
import {
  POS_ERROR_I18N_KEYS,
  type Translate,
  describePosError,
  isKnownPosErrorCode,
  posErrorBody,
  posErrorField,
  posErrorKey,
  posErrorText,
  posPaymentErrorKey,
} from "./errors.ts";

const LOCALE = JSON.parse(
  readFileSync(
    new URL("../../../public/locale/en.json", import.meta.url),
    "utf8"
  )
) as Record<string, string>;

/** What requestRaw throws for a JSON error response. */
const refusal = (status: number, data: unknown) =>
  new APIError((data as { detail?: string })?.detail ?? "", data, status);

const blocker = (fields: Partial<PosPayment> = {}) =>
  ({
    id: "pay-9",
    invoice_id: "inv-9",
    invoice_number: "INV-0042",
    status: "pushed",
    terminal: { id: "term-1", name: "Counter 1", terminal_type: "android" },
    ...fields,
  }) as PosPayment;

// the backend's codes (care_razorpay pos.py, api/viewsets/pos.py, utils/ezetap.py)
const COLLECT_CODES: Record<string, string | undefined> = {
  invalid_request: undefined,
  amount_invalid: "amount",
  amount_exceeds_outstanding: "amount",
  invoice_not_collectible: undefined,
  pos_not_configured: undefined,
  terminal_inactive: "terminal",
  mode_not_supported: "mode",
  invoice_not_found: undefined,
  terminal_not_found: "terminal",
  terminal_busy: "terminal",
  invoice_busy: undefined,
  unrecorded_payment: undefined,
  abdm_order_open: undefined,
  location_not_found: undefined,
  location_facility_mismatch: undefined,
  location_forbidden: undefined,
  credentials_rejected: undefined,
  terminal_not_registered: "terminal",
  mode_not_enabled: "mode",
  amount_rejected: "amount",
  terminal_offline: "terminal",
  terminal_busy_at_vendor: "terminal",
  vendor_rejected: undefined,
  vendor_unreachable: undefined,
  push_in_progress: undefined,
};
const ADMIN_CODES: Record<string, string | undefined> = {
  invalid_request: undefined,
  api_key_required: "api_key",
  pos_payments_in_flight: undefined,
  terminal_serial_exists: "serial_number",
  location_not_found: "location",
  location_facility_mismatch: "location",
  account_label_forbidden: "account_label",
  terminal_busy: undefined,
};
const RECORD_CODES = [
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

test("every collect refusal has its key and form field", () => {
  for (const [code, field] of Object.entries(COLLECT_CODES)) {
    assert.equal(posErrorKey(code, "collect"), `pos__error_${code}`, code);
    assert.equal(posErrorField(code, "collect"), field, code);
    const info = describePosError(
      refusal(400, { code, detail: "Refused.", field: "invoice" }),
      "collect"
    );
    assert.equal(info.code, code);
    assert.equal(info.key, `pos__error_${code}`);
    // the server's field names request keys; the form field comes from the table
    assert.equal(info.field, field, code);
    assert.equal(info.detail, "Refused.");
    assert.equal(info.status, 400);
  }
});

test("every admin refusal has its key and form field", () => {
  for (const [code, field] of Object.entries(ADMIN_CODES)) {
    assert.equal(posErrorKey(code, "admin"), `pos_admin__error_${code}`, code);
    assert.equal(posErrorField(code, "admin"), field, code);
    const info = describePosError(
      refusal(409, { code, detail: "No." }),
      "admin"
    );
    assert.equal(info.key, `pos_admin__error_${code}`);
    assert.equal(info.field, field);
  }
});

test("a code from the other scope or the future is generic", () => {
  assert.equal(isKnownPosErrorCode("terminal_serial_exists", "collect"), false);
  assert.equal(isKnownPosErrorCode("amount_invalid", "admin"), false);
  assert.equal(
    posErrorKey("amount_invalid", "admin"),
    "pos_admin__error_generic"
  );
  const info = describePosError(
    refusal(400, {
      code: "brand_new_code",
      detail: "Something new.",
      field: "amount",
    }),
    "collect"
  );
  assert.equal(info.code, "brand_new_code");
  assert.equal(info.key, "pos__error_generic");
  assert.equal(info.field, undefined);
  assert.equal(info.detail, "Something new.");
});

test("a refusal hands over the payment it is about", () => {
  const failed = blocker({ status: "failed", error_code: "terminal_offline" });
  const info = describePosError(
    refusal(422, {
      code: "terminal_offline",
      detail: "Offline.",
      payment: failed,
    }),
    "collect"
  );
  assert.equal(info.payment, failed);
  assert.equal(info.field, "terminal");

  const pinned = describePosError(
    refusal(409, {
      code: "invoice_busy",
      detail: "In progress.",
      payment: blocker(),
    }),
    "collect"
  );
  assert.equal(pinned.payment?.id, "pay-9");
  assert.equal(pinned.field, undefined);

  // anything that is not a record is dropped
  for (const payment of [null, {}, "pay-9", { id: "x" }, []]) {
    const body = posErrorBody(
      refusal(409, { code: "invoice_busy", detail: "x", payment })
    );
    assert.ok(body);
    assert.equal("payment" in body, false, JSON.stringify(payment));
  }
});

test("terminal_busy names the blocking invoice when the user may see it", () => {
  const seen = describePosError(
    refusal(409, {
      code: "terminal_busy",
      detail: "This terminal is in use for invoice INV-0042.",
      field: "terminal",
      payment: blocker(),
    }),
    "collect"
  );
  assert.equal(seen.key, "pos__error_terminal_busy_invoice");
  assert.deepEqual(seen.values, { invoice: "INV-0042" });
  assert.equal(seen.field, "terminal");

  // without the payment (no permission to see payments) or without a number
  for (const data of [
    {
      code: "terminal_busy",
      detail: "This terminal is in use.",
      field: "terminal",
    },
    {
      code: "terminal_busy",
      detail: "This terminal is in use.",
      payment: blocker({ invoice_number: "" }),
    },
  ]) {
    const info = describePosError(refusal(409, data), "collect");
    assert.equal(info.key, "pos__error_terminal_busy");
    assert.equal(info.values, undefined);
  }

  const removing = describePosError(
    refusal(409, {
      code: "terminal_busy",
      detail: "x",
      field: "terminal",
      payment: blocker(),
    }),
    "admin"
  );
  assert.equal(removing.key, "pos_admin__error_terminal_busy_invoice");
  assert.equal(removing.field, undefined);
});

test("a body the server could not parse goes under the field it names", () => {
  const info = describePosError(
    refusal(400, {
      errors: [
        {
          type: "string_too_long",
          loc: ["name"],
          msg: "String should have at most 100 characters",
        },
      ],
    }),
    "admin"
  );
  assert.equal(info.code, "string_too_long");
  assert.equal(info.key, "pos_admin__error_invalid_request");
  assert.equal(info.field, "name");

  const extra = describePosError(
    refusal(400, {
      errors: [
        {
          type: "extra_forbidden",
          loc: ["serial_number"],
          msg: "Extra inputs are not permitted",
        },
      ],
    }),
    "admin"
  );
  assert.equal(extra.field, "serial_number");

  const whole = describePosError(
    refusal(400, {
      errors: [{ type: "value_error", loc: [], msg: "Bad body" }],
    }),
    "collect"
  );
  assert.equal(whole.key, "pos__error_invalid_request");
  assert.equal(whole.field, undefined);
  assert.equal(whole.code, "value_error");
});

test("errors without a code are named after their status", () => {
  const cases: [unknown, string, number | null][] = [
    [
      refusal(423, {
        detail: "The resource you are trying to access is locked",
      }),
      "locked",
      423,
    ],
    [
      refusal(403, { detail: "Cannot see the payments of this facility" }),
      "forbidden",
      403,
    ],
    [refusal(404, { detail: "POS payment not found" }), "not_found", 404],
    [new APIError("", new TypeError("Failed to fetch"), 0), "network", 0],
    [refusal(500, null), "generic", 500],
    [refusal(401, { detail: "Token expired" }), "generic", 401],
    [new Error("boom"), "generic", null],
    [undefined, "generic", null],
  ];
  for (const [error, code, status] of cases) {
    for (const scope of ["collect", "admin"] as const) {
      const info = describePosError(error, scope);
      assert.equal(info.code, code, `${status} ${scope}`);
      assert.equal(
        info.key,
        `${scope === "collect" ? "pos__error_" : "pos_admin__error_"}${code}`
      );
      assert.equal(info.status, status);
      assert.equal(info.field, undefined);
      assert.equal(info.payment, undefined);
    }
  }
  // a network failure has no server message
  assert.equal(
    describePosError(new APIError("", new TypeError("x"), 0), "collect").detail,
    ""
  );
  assert.equal(
    describePosError(refusal(403, { detail: "No." }), "admin").detail,
    "No."
  );
});

test("a record's error code has a message, or none for the record's own text", () => {
  for (const code of RECORD_CODES) {
    assert.equal(posPaymentErrorKey(code), `pos__error_${code}`, code);
  }
  assert.equal(posPaymentErrorKey(""), null);
  assert.equal(posPaymentErrorKey("something_new"), null);
});

test("posErrorText translates the key with its values", () => {
  const calls: unknown[] = [];
  const t: Translate = (key: string, values?: Record<string, string>) => {
    calls.push([key, values]);
    return `<${key}>`;
  };
  const info = describePosError(
    refusal(409, { code: "terminal_busy", detail: "x", payment: blocker() }),
    "collect"
  );
  assert.equal(posErrorText(t, info), "<pos__error_terminal_busy_invoice>");
  assert.equal(
    posErrorText(t, { key: "pos__error_payment_declined" }),
    "<pos__error_payment_declined>"
  );
  assert.deepEqual(calls, [
    ["pos__error_terminal_busy_invoice", { invoice: "INV-0042" }],
    ["pos__error_payment_declined", undefined],
  ]);
});

test("every key the helpers return is declared and translated", () => {
  const returned = new Set<string>();
  for (const scope of ["collect", "admin"] as const) {
    const codes = Object.keys(
      scope === "collect" ? COLLECT_CODES : ADMIN_CODES
    );
    for (const code of [
      ...codes,
      "locked",
      "forbidden",
      "network",
      "not_found",
      "generic",
    ]) {
      returned.add(posErrorKey(code, scope));
    }
    returned.add(
      `${scope === "collect" ? "pos__error_" : "pos_admin__error_"}terminal_busy_invoice`
    );
  }
  for (const code of RECORD_CODES)
    returned.add(posPaymentErrorKey(code) as string);

  assert.deepEqual([...POS_ERROR_I18N_KEYS].sort(), [...returned].sort());
  assert.equal(new Set(POS_ERROR_I18N_KEYS).size, POS_ERROR_I18N_KEYS.length);
  for (const key of POS_ERROR_I18N_KEYS) {
    assert.equal(
      typeof LOCALE[key],
      "string",
      `${key} is missing from en.json`
    );
    assert.ok(LOCALE[key].trim(), key);
  }
  assert.match(LOCALE["pos__error_terminal_busy_invoice"], /\{\{invoice\}\}/);
  assert.match(
    LOCALE["pos_admin__error_terminal_busy_invoice"],
    /\{\{invoice\}\}/
  );
});
