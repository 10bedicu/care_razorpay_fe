import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { QueryClient } from "@tanstack/react-query";

import { APIError } from "../apis/request.ts";
import type { HostInvoice } from "../types/invoice.ts";
import {
  applyInvoiceToCache,
  BALANCE_RETRY_DELAYS_MS,
  balanceInvoiceIfSettled,
  invoiceSettlement,
} from "./invoiceBalance.ts";

const FACILITY = "f1";
const INVOICE = "i1";
const URL = `http://care.test/api/v1/facility/${FACILITY}/invoice/${INVOICE}/`;

const browser = globalThis as unknown as Record<string, unknown>;
const realFetch = globalThis.fetch;
const realSetTimeout = globalThis.setTimeout;

const invoice = (overrides: Partial<HostInvoice> = {}): HostInvoice => ({
  id: INVOICE,
  number: "INV-1",
  status: "issued",
  is_refund: false,
  total_gross: "1000.000000",
  total_payments: "1000.000000",
  total_credit_notes: "0.000000",
  payment_terms: "net 30",
  note: null,
  account: { id: "a1", patient: { id: "p1", phone_number: "+910000000000" } },
  charge_items: [{ id: "c1" }, { id: "c2" }],
  ...overrides,
});

type Call = { method: string; url: string; body?: unknown };
type Reply = { status: number; body?: unknown } | Error;

let calls: Call[];
let delays: number[];

/** Answers each request with the next reply, in order. */
const serve = (...replies: Reply[]) => {
  globalThis.fetch = async (url, init) => {
    calls.push({
      method: init?.method ?? "GET",
      url: String(url),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const reply = replies.shift();
    if (!reply) throw new Error(`unexpected request ${String(url)}`);
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply.body ?? null), {
      status: reply.status,
      headers: { "Content-Type": "application/json" },
    });
  };
};

const ok = (body: unknown) => ({ status: 200, body });
const locked = { status: 423, body: { detail: "Resource is locked" } };

beforeEach(() => {
  calls = [];
  delays = [];
  browser.window = { __CORE_ENV__: { apiUrl: "http://care.test" } };
  browser.localStorage = { getItem: () => "token" };
  // record the retry waits without waiting
  globalThis.setTimeout = ((callback: () => void, ms?: number) => {
    delays.push(ms ?? 0);
    return realSetTimeout(callback, 0);
  }) as unknown as typeof setTimeout;
});

// React Query schedules its own timers (garbage collection), which must keep
// their real delays.
const realTimers = () => {
  globalThis.setTimeout = realSetTimeout;
};

afterEach(() => {
  globalThis.fetch = realFetch;
  globalThis.setTimeout = realSetTimeout;
  delete browser.window;
  delete browser.localStorage;
});

test("invoiceSettlement mirrors the host's auto-balance test", () => {
  assert.equal(invoiceSettlement(invoice()), "settled");
  assert.equal(
    invoiceSettlement(
      invoice({ total_payments: "1100", total_credit_notes: "100" })
    ),
    "settled"
  );
  assert.equal(
    invoiceSettlement(invoice({ status: "balanced" })),
    "already_closed"
  );
  assert.equal(
    invoiceSettlement(invoice({ status: "cancelled" })),
    "already_closed"
  );
  assert.equal(
    invoiceSettlement(invoice({ status: "draft" })),
    "already_closed"
  );
  assert.equal(invoiceSettlement(invoice({ is_refund: true })), "still_due");
  assert.equal(
    invoiceSettlement(invoice({ total_payments: "400" })),
    "still_due"
  );
  assert.equal(
    invoiceSettlement(invoice({ total_payments: "1000.01" })),
    "still_due"
  );
});

test("a fully paid issued invoice is marked balanced with the host's body", async () => {
  const balanced = invoice({ status: "balanced" });
  serve(ok(invoice()), ok(balanced));

  const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);

  assert.deepEqual(result, { outcome: "balanced_now", invoice: balanced });
  assert.deepEqual(calls, [
    { method: "GET", url: URL, body: undefined },
    {
      method: "PUT",
      url: URL,
      body: {
        status: "balanced",
        payment_terms: "net 30",
        note: null,
        account: "a1",
        charge_items: ["c1", "c2"],
      },
    },
  ]);
});

test("an invoice that is no longer issued is left alone", async () => {
  for (const status of ["balanced", "cancelled", "entered_in_error"] as const) {
    calls = [];
    const closed = invoice({ status });
    serve(ok(closed));

    const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);

    assert.deepEqual(result, { outcome: "already_closed", invoice: closed });
    assert.equal(calls.length, 1, status);
  }
});

test("a part-paid or refund invoice is still due and not touched", async () => {
  for (const due of [
    invoice({ total_payments: "999.990000" }),
    invoice({ total_payments: "1000.000000", total_credit_notes: "50.000000" }),
    invoice({ is_refund: true }),
  ]) {
    calls = [];
    serve(ok(due));

    const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);

    assert.deepEqual(result, { outcome: "still_due", invoice: due });
    assert.equal(calls.length, 1);
  }
});

test("a locked account is retried after 500, 1000 and 2000 ms", async () => {
  const balanced = invoice({ status: "balanced" });
  serve(ok(invoice()), locked, locked, ok(balanced));

  const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);

  assert.equal(result.outcome, "balanced_now");
  assert.deepEqual(result.invoice, balanced);
  assert.deepEqual(
    calls.map((call) => call.method),
    ["GET", "PUT", "PUT", "PUT"]
  );
  assert.deepEqual(delays, [500, 1000]);
  assert.deepEqual(BALANCE_RETRY_DELAYS_MS, [500, 1000, 2000]);
});

test("a lock that outlasts the retries fails once the invoice is read again", async () => {
  const issued = invoice();
  serve(ok(issued), locked, locked, locked, locked, ok(issued));

  const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);

  assert.equal(result.outcome, "failed");
  assert.deepEqual(result.invoice, issued);
  assert.ok(result.error instanceof APIError);
  assert.equal(result.error.status, 423);
  assert.deepEqual(
    calls.map((call) => call.method),
    ["GET", "PUT", "PUT", "PUT", "PUT", "GET"]
  );
  assert.deepEqual(delays, [500, 1000, 2000]);
});

test("any other refusal is not retried and keeps the server's message", async () => {
  const issued = invoice();
  serve(
    ok(issued),
    {
      status: 400,
      body: {
        errors: [
          { type: "validation_error", msg: "A scan and pay order is open" },
        ],
      },
    },
    ok(issued)
  );

  const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);

  assert.equal(result.outcome, "failed");
  assert.ok(result.error instanceof APIError);
  assert.equal(result.error.message, "A scan and pay order is open");
  assert.deepEqual(
    calls.map((call) => call.method),
    ["GET", "PUT", "GET"]
  );
  assert.deepEqual(delays, []);
});

test("an invoice someone else balanced first is already closed", async () => {
  const balanced = invoice({ status: "balanced" });
  serve(
    ok(invoice()),
    { status: 400, body: { errors: [{ msg: "Invoice is already balanced" }] } },
    ok(balanced)
  );

  const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);

  assert.deepEqual(result, { outcome: "already_closed", invoice: balanced });
});

test("a PUT whose answer was lost is read back as closed", async () => {
  const balanced = invoice({ status: "balanced" });
  serve(ok(invoice()), new TypeError("Failed to fetch"), ok(balanced));

  const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);

  assert.deepEqual(result, { outcome: "already_closed", invoice: balanced });
});

test("an invoice that stopped being fully paid meanwhile is still due", async () => {
  const due = invoice({ total_payments: "500.000000" });
  serve(ok(invoice()), { status: 500, body: null }, ok(due));

  const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);

  assert.deepEqual(result, { outcome: "still_due", invoice: due });
});

test("a failed read back keeps the PUT's error and the invoice first read", async () => {
  const issued = invoice();
  serve(
    ok(issued),
    { status: 403, body: { detail: "Cannot write invoice" } },
    new TypeError("offline")
  );

  const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);

  assert.equal(result.outcome, "failed");
  assert.deepEqual(result.invoice, issued);
  assert.ok(result.error instanceof APIError);
  assert.equal(result.error.status, 403);
  assert.equal(result.error.message, "Cannot write invoice");
});

test("an unreadable invoice fails without an invoice", async () => {
  serve(new TypeError("Failed to fetch"));
  const offline = await balanceInvoiceIfSettled(FACILITY, INVOICE);
  assert.equal(offline.outcome, "failed");
  assert.equal(offline.invoice, undefined);
  assert.ok(offline.error instanceof APIError);
  assert.equal(offline.error.status, 0);

  serve({ status: 404, body: { detail: "Not found." } });
  const missing = await balanceInvoiceIfSettled(FACILITY, INVOICE);
  assert.equal(missing.outcome, "failed");
  assert.equal(missing.invoice, undefined);
});

test("an answer of an unexpected shape fails instead of throwing", async () => {
  serve(ok(null));
  const empty = await balanceInvoiceIfSettled(FACILITY, INVOICE);
  assert.equal(empty.outcome, "failed");
  assert.ok(empty.error instanceof TypeError);

  // no charge items to send: the PUT is never made
  calls = [];
  const shapeless = { ...invoice(), charge_items: undefined };
  serve(ok(shapeless), ok(shapeless));
  const result = await balanceInvoiceIfSettled(FACILITY, INVOICE);
  assert.equal(result.outcome, "failed");
  assert.deepEqual(
    calls.map((call) => call.method),
    ["GET", "GET"]
  );
});

test("retry waits can be shortened", async () => {
  serve(ok(invoice()), locked, locked, ok(invoice()));

  const result = await balanceInvoiceIfSettled(FACILITY, INVOICE, {
    retryDelaysMs: [5],
  });

  assert.equal(result.outcome, "failed");
  assert.deepEqual(delays, [5]);
});

test("applyInvoiceToCache replaces only that invoice in the host's queries", async () => {
  realTimers();
  const client = new QueryClient();
  const other = invoice({ id: "i2", number: "INV-2" });
  const list = { count: 1, results: [invoice()] };
  client.setQueryData(["invoice", INVOICE], invoice());
  client.setQueryData(["invoice", "i2"], other);
  client.setQueryData(["invoice", "list"], list);
  client.setQueryData(["accounts", "a1"], { id: "a1" });
  client.setQueryData(["medication_dispense", "x"], []);
  client.setQueryData(["payments", INVOICE], []);

  const balanced = invoice({ status: "balanced" });
  await applyInvoiceToCache(client, balanced);

  assert.deepEqual(client.getQueryData(["invoice", INVOICE]), balanced);
  assert.equal(client.getQueryData(["invoice", "i2"]), other);
  assert.equal(client.getQueryData(["invoice", "list"]), list);
  assert.equal(client.getQueryState(["accounts", "a1"])?.isInvalidated, true);
  assert.equal(
    client.getQueryState(["medication_dispense", "x"])?.isInvalidated,
    true
  );
  assert.equal(
    client.getQueryState(["payments", INVOICE])?.isInvalidated,
    false
  );
  client.clear();
});

test("applyInvoiceToCache wins over a refetch that was already running", async () => {
  realTimers();
  const client = new QueryClient();
  client.setQueryData(["invoice", INVOICE], invoice());
  let finish: (value: HostInvoice) => void = () => {};
  const refetch = client.fetchQuery({
    queryKey: ["invoice", INVOICE],
    queryFn: () =>
      new Promise<HostInvoice>((resolve) => {
        finish = resolve;
      }),
    staleTime: 0,
  });

  const balanced = invoice({ status: "balanced" });
  await applyInvoiceToCache(client, balanced);
  finish(invoice());
  await refetch.catch(() => undefined);

  assert.deepEqual(client.getQueryData(["invoice", INVOICE]), balanced);
  client.clear();
});

test("applyInvoiceToCache never throws", async () => {
  const broken = {
    cancelQueries: async () => {
      throw new Error("boom");
    },
  } as unknown as QueryClient;
  await applyInvoiceToCache(broken, invoice());
});
