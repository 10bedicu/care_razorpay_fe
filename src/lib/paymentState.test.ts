import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_PAYMENT_LINK_EXPIRY_MS,
  DEFAULT_QR_CODE_EXPIRY_MS,
} from "./constants.ts";
import {
  defaultExpiry,
  EXPIRY_SLACK_MS,
  isExpiryTooSoon,
  leadMinutes,
  PAYMENT_LINK_MIN_LEAD_MS,
  QR_CODE_MIN_LEAD_MS,
} from "./expiry.ts";
import {
  createOrigin,
  linkPaymentUnrecorded,
  linkState,
  qrState,
} from "./paymentState.ts";
import {
  QR_AUTO_REFRESH_MIN_MS,
  QR_AUTO_REFRESH_MS,
  resolveConfig,
} from "./pluginConfig.ts";

const qr = (
  overrides: Partial<Parameters<typeof qrState>[0]> = {}
): Parameters<typeof qrState>[0] => ({
  status: "active",
  payment_amount: 500,
  payments_amount_received: 0,
  payments_count_received: 0,
  ...overrides,
});

test("linkState waits on a created link and closes the rest", () => {
  assert.equal(linkState("created"), "open");
  assert.equal(linkState("partially_paid"), "partially_paid");
  assert.equal(linkState("paid"), "paid");
  assert.equal(linkState("expired"), "closed");
  assert.equal(linkState("cancelled"), "closed");
  assert.equal(linkState("superseded"), "closed");
});

test("linkPaymentUnrecorded when Razorpay reports more paid than CARE holds", () => {
  assert.equal(linkPaymentUnrecorded("created", "paid"), true);
  assert.equal(linkPaymentUnrecorded("partially_paid", "paid"), true);
  assert.equal(linkPaymentUnrecorded("created", "partially_paid"), true);
});

test("linkPaymentUnrecorded is false once CARE has caught up or closed the link", () => {
  assert.equal(linkPaymentUnrecorded("paid", "paid"), false);
  assert.equal(
    linkPaymentUnrecorded("partially_paid", "partially_paid"),
    false
  );
  assert.equal(linkPaymentUnrecorded("created", "created"), false);
  assert.equal(linkPaymentUnrecorded("created", "cancelled"), false);
  assert.equal(linkPaymentUnrecorded("created", "expired"), false);
  // a closed link is shown closed; settling its late payment is the plug's
  assert.equal(linkPaymentUnrecorded("superseded", "paid"), false);
  assert.equal(linkPaymentUnrecorded("expired", "paid"), false);
  assert.equal(linkPaymentUnrecorded("created", null), false);
  assert.equal(linkPaymentUnrecorded("created", undefined), false);
});

test("qrState: an active QR code with nothing received is waiting", () => {
  assert.equal(qrState(qr()), "active");
});

test("qrState: a fixed amount received in full is paid, open or closed", () => {
  assert.equal(qrState(qr({ payments_amount_received: 500 })), "paid");
  assert.equal(
    qrState(
      qr({
        status: "closed",
        payments_amount_received: 500,
        payments_count_received: 1,
      })
    ),
    "paid"
  );
});

test("qrState: part of a fixed amount on an open QR code is partly paid", () => {
  assert.equal(
    qrState(qr({ payments_amount_received: 200, payments_count_received: 1 })),
    "partially_paid"
  );
});

test("qrState: an any-amount QR code is paid once it closes with money", () => {
  const any = qr({ payment_amount: null, payments_amount_received: 50 });
  assert.equal(qrState(any), "partially_paid");
  assert.equal(qrState({ ...any, status: "closed" }), "paid");
});

test("qrState: closed with a payment counted but no amount is still confirming", () => {
  assert.equal(
    qrState(qr({ status: "closed", payments_count_received: 1 })),
    "confirming"
  );
});

test("qrState: closed with nothing counted is closed unpaid", () => {
  assert.equal(qrState(qr({ status: "closed" })), "closed");
});

test("createOrigin: 200 is the invoice's existing record, anything else new", () => {
  assert.equal(createOrigin(200), "reused");
  assert.equal(createOrigin(201), "created");
});

test("isExpiryTooSoon follows the server's lead plus slack for the trip", () => {
  const now = Date.UTC(2026, 0, 1, 10, 0, 0);
  const at = (ms: number) => new Date(now + ms);

  assert.equal(isExpiryTooSoon(at(-60_000), QR_CODE_MIN_LEAD_MS, now), true);
  assert.equal(
    isExpiryTooSoon(at(QR_CODE_MIN_LEAD_MS), QR_CODE_MIN_LEAD_MS, now),
    true
  );
  assert.equal(
    isExpiryTooSoon(
      at(QR_CODE_MIN_LEAD_MS + EXPIRY_SLACK_MS),
      QR_CODE_MIN_LEAD_MS,
      now
    ),
    false
  );
  assert.equal(
    isExpiryTooSoon(at(14 * 60_000), PAYMENT_LINK_MIN_LEAD_MS, now),
    true
  );
  assert.equal(
    isExpiryTooSoon(at(16 * 60_000), PAYMENT_LINK_MIN_LEAD_MS, now),
    false
  );
});

test("leadMinutes rounds up to whole minutes", () => {
  assert.equal(leadMinutes(PAYMENT_LINK_MIN_LEAD_MS), 15);
  assert.equal(leadMinutes(QR_CODE_MIN_LEAD_MS), 2);
  assert.equal(leadMinutes(90_000), 2);
});

test("defaultExpiry keeps a minute clear of the minimum lead", () => {
  const now = Date.UTC(2026, 0, 1, 10, 0, 0);
  assert.equal(
    defaultExpiry(60 * 60_000, PAYMENT_LINK_MIN_LEAD_MS, now).getTime(),
    now + 60 * 60_000
  );
  assert.equal(
    defaultExpiry(60_000, QR_CODE_MIN_LEAD_MS, now).getTime(),
    now + QR_CODE_MIN_LEAD_MS + 60_000
  );
  assert.equal(
    isExpiryTooSoon(
      defaultExpiry(0, QR_CODE_MIN_LEAD_MS, now),
      QR_CODE_MIN_LEAD_MS,
      now
    ),
    false
  );
});

test("resolveConfig falls back to the defaults", () => {
  assert.deepEqual(resolveConfig(), {
    paymentLinkExpiryMs: DEFAULT_PAYMENT_LINK_EXPIRY_MS,
    qrCodeExpiryMs: DEFAULT_QR_CODE_EXPIRY_MS,
    qrAutoRefreshMs: QR_AUTO_REFRESH_MS,
  });
  assert.deepEqual(
    resolveConfig({
      defaultPaymentLinkExpiryMs: -1,
      defaultQrCodeExpiryMs: Number.NaN,
      qrAutoRefreshMs: -5,
    }),
    resolveConfig()
  );
});

test("resolveConfig reads numbers, also as strings, and bounds the refresh", () => {
  assert.deepEqual(
    resolveConfig({
      defaultPaymentLinkExpiryMs: 7_200_000,
      defaultQrCodeExpiryMs: "600000" as unknown as number,
      qrAutoRefreshMs: 1000,
    }),
    {
      paymentLinkExpiryMs: 7_200_000,
      qrCodeExpiryMs: 600_000,
      qrAutoRefreshMs: QR_AUTO_REFRESH_MIN_MS,
    }
  );
  assert.equal(resolveConfig({ qrAutoRefreshMs: 0 }).qrAutoRefreshMs, 0);
  assert.equal(
    resolveConfig({ qrAutoRefreshMs: 30_000 }).qrAutoRefreshMs,
    30_000
  );
});
