import assert from "node:assert/strict";
import { test } from "node:test";

import Decimal from "decimal.js";

import {
  amountDue,
  amountOverpaid,
  amountPaid,
  fixed2,
  formatINR,
  isAmountInput,
  isFullyPaid,
  isPositive,
  parseAmount,
  sanitizeAmountPaste,
  toDecimal,
} from "./money.ts";

const totals = (
  total_gross: string,
  total_payments: string,
  total_credit_notes = "0.000000"
) => ({ total_gross, total_payments, total_credit_notes });

test("toDecimal reads numbers, decimal strings and Decimals", () => {
  assert.equal(toDecimal("1180.000000")?.toString(), "1180");
  assert.equal(toDecimal("12.")?.toString(), "12");
  assert.equal(toDecimal(".5")?.toString(), "0.5");
  assert.equal(toDecimal(42)?.toString(), "42");
  assert.equal(toDecimal(new Decimal("7.25"))?.toString(), "7.25");
});

test("toDecimal is null for anything that is not a finite number", () => {
  for (const value of [
    "",
    ".",
    "-",
    "abc",
    "1,000",
    "₹10",
    NaN,
    Infinity,
    null,
    undefined,
    {},
  ]) {
    assert.equal(toDecimal(value), null, String(value));
  }
});

test("fixed2 rounds half up to two decimals", () => {
  assert.equal(fixed2("1180.000000"), "1180.00");
  assert.equal(fixed2("2.345"), "2.35");
  assert.equal(fixed2("2.344999"), "2.34");
  assert.equal(fixed2("0.005"), "0.01");
  assert.equal(fixed2(12), "12.00");
  assert.equal(fixed2("12."), "12.00");
  assert.equal(fixed2(".5"), "0.50");
  assert.equal(fixed2("-12.5"), "-12.50");
});

test("fixed2 never answers negative zero and is empty for non-numbers", () => {
  assert.equal(fixed2("-0.001"), "0.00");
  assert.equal(fixed2("-0"), "0.00");
  assert.equal(fixed2(""), "");
  assert.equal(fixed2("."), "");
  assert.equal(fixed2(undefined), "");
});

test("formatINR formats rupees with Indian digit grouping", () => {
  assert.equal(formatINR("123456.5"), "₹1,23,456.50");
  assert.equal(formatINR("1180.000000"), "₹1,180.00");
  assert.equal(formatINR("0"), "₹0.00");
  assert.equal(formatINR(new Decimal("99.999")), "₹100.00");
});

test("formatINR falls back for a missing or unreadable amount", () => {
  assert.equal(formatINR(null), "-");
  assert.equal(formatINR("abc"), "-");
  assert.equal(formatINR("", "NA"), "NA");
});

test("amountDue is the total less payments plus credit notes", () => {
  assert.equal(amountDue(totals("1000.000000", "400.000000")), "600.00");
  assert.equal(
    amountDue(totals("1000.000000", "1000.000000", "100.000000")),
    "100.00"
  );
  assert.equal(amountDue(totals("1000.000000", "1000.000000")), "0.00");
  assert.equal(amountDue(totals("1000", "1100")), "-100.00");
  assert.equal(amountDue(totals("1000", "")), "");
});

test("amountOverpaid is what payments less credit notes exceed the total by", () => {
  assert.equal(amountOverpaid(totals("500.000000", "1000.000000")), "500.00");
  assert.equal(
    amountOverpaid(totals("500.000000", "1000.000000", "300.000000")),
    "200.00"
  );
  assert.equal(amountOverpaid(totals("500.000000", "499.995000")), "");
});

test("amountOverpaid is empty when paid exactly, still due, or unreadable", () => {
  assert.equal(amountOverpaid(totals("500.000000", "500.000000")), "");
  assert.equal(amountOverpaid(totals("500.000000", "200.000000")), "");
  assert.equal(
    amountOverpaid(totals("500.000000", "600.000000", "100.000000")),
    ""
  );
  assert.equal(amountOverpaid(totals("500.000000", "")), "");
});

test("isFullyPaid when payments less credit notes equal the total", () => {
  assert.equal(isFullyPaid(totals("1000.000000", "1000.000000")), true);
  assert.equal(isFullyPaid(totals("1000.000000", "1000.00")), true);
  assert.equal(
    isFullyPaid(totals("1000.000000", "1200.000000", "200.000000")),
    true
  );
});

test("isFullyPaid is false when short, over, or unreadable", () => {
  assert.equal(isFullyPaid(totals("1000.000000", "999.990000")), false);
  // over-collection is for review, not for balancing
  assert.equal(isFullyPaid(totals("1000.000000", "1000.010000")), false);
  assert.equal(
    isFullyPaid(totals("1000.000000", "1000.000000", "0.010000")),
    false
  );
  assert.equal(isFullyPaid(totals("1000.000000", "")), false);
  assert.equal(
    isFullyPaid({
      total_gross: "1000",
      total_payments: "1000",
      total_credit_notes: undefined as unknown as string,
    }),
    false
  );
});

test("isAmountInput lets through what can still become an amount", () => {
  for (const value of ["", "0", "12", "12.", "12.3", "12.34", ".", ".5"]) {
    assert.equal(isAmountInput(value), true, value);
  }
});

test("isAmountInput refuses signs, separators, exponents and a third decimal", () => {
  for (const value of [
    "12.345",
    "-1",
    "+1",
    "1e5",
    "1,000",
    "₹1",
    " 1",
    "1.2.3",
  ]) {
    assert.equal(isAmountInput(value), false, value);
  }
});

test("parseAmount reads a typed amount, and nothing while it is partial", () => {
  assert.equal(parseAmount("12.")?.toString(), "12");
  assert.equal(parseAmount("0.50")?.toString(), "0.5");
  assert.equal(parseAmount(""), null);
  assert.equal(parseAmount("."), null);
  assert.equal(parseAmount("1e5"), null);
  assert.equal(parseAmount("12.345"), null);
});

test("sanitizeAmountPaste drops the rupee sign, separators and spaces", () => {
  assert.equal(sanitizeAmountPaste("₹1,23,456.50"), "123456.50");
  assert.equal(sanitizeAmountPaste(" 1 180 "), "1180");
  assert.equal(sanitizeAmountPaste("₹ 1,180"), "1180");
  assert.equal(sanitizeAmountPaste("1 180.5\n"), "1180.5");
  assert.equal(sanitizeAmountPaste("Rs. 500"), "500");
  assert.equal(sanitizeAmountPaste("rs500"), "500");
  assert.equal(sanitizeAmountPaste("INR 1,180.00"), "1180.00");
});

test("sanitizeAmountPaste drops zeros past the second decimal only", () => {
  assert.equal(sanitizeAmountPaste("1180.000000"), "1180.00");
  assert.equal(sanitizeAmountPaste("1180.500"), "1180.50");
  // a real third decimal is left for the input to refuse, never rounded
  assert.equal(sanitizeAmountPaste("1180.505"), "1180.505");
  assert.equal(sanitizeAmountPaste("12a"), "12a");
  assert.equal(sanitizeAmountPaste(""), "");
});

test("an amount the plugin shows pastes back as the same amount", () => {
  const shown = formatINR("98765.4");
  assert.equal(sanitizeAmountPaste(shown), "98765.40");
  assert.equal(isAmountInput(sanitizeAmountPaste(shown)), true);
});

test("amountPaid is payments less credit notes, as 2 decimals", () => {
  assert.equal(
    amountPaid({ total_payments: "400.000000", total_credit_notes: "50.5" }),
    "349.50"
  );
  assert.equal(
    amountPaid({ total_payments: "x", total_credit_notes: "0" }),
    ""
  );
});

test("isPositive is true only for a readable amount above zero", () => {
  assert.equal(isPositive("0.01"), true);
  assert.equal(isPositive("0.00"), false);
  assert.equal(isPositive("-1"), false);
  assert.equal(isPositive(""), false);
  assert.equal(isPositive(undefined), false);
});
