import assert from "node:assert/strict";
import { test } from "node:test";

import { formatDate, normalisePhoneNumber } from "./utils.ts";

test("formatDate renders day, month, year and 12-hour time", () => {
  assert.equal(formatDate(new Date(2026, 0, 5, 14, 7)), "05 Jan 2026 02:07 PM");
  assert.equal(
    formatDate(new Date(2026, 11, 25, 0, 30)),
    "25 Dec 2026 12:30 AM"
  );
});

test("formatDate reads ISO strings in local time", () => {
  assert.equal(formatDate("2026-03-09T09:05:00"), "09 Mar 2026 09:05 AM");
});

test("formatDate is relative to now when asked", () => {
  const minute = 60 * 1000;
  assert.equal(
    formatDate(new Date(Date.now() + 5 * minute + 1000), true),
    "in 5 minutes"
  );
  assert.equal(
    formatDate(new Date(Date.now() - 3 * minute - 1000), true),
    "3 minutes ago"
  );
});

test("formatDate falls back for a missing or unreadable date", () => {
  assert.equal(formatDate(undefined), "NA");
  assert.equal(formatDate(""), "NA");
  assert.equal(formatDate("not a date"), "NA");
  assert.equal(formatDate("not a date", true), "NA");
});

test("normalisePhoneNumber gives a ten-digit Indian mobile number +91", () => {
  assert.equal(normalisePhoneNumber("9876543210"), "+919876543210");
  assert.equal(normalisePhoneNumber("09876543210"), "+919876543210");
  assert.equal(normalisePhoneNumber(" 98765 43210 "), "+919876543210");
  assert.equal(normalisePhoneNumber("98765-43210"), "+919876543210");
});

test("normalisePhoneNumber keeps a number that has its country code", () => {
  assert.equal(normalisePhoneNumber("+919876543210"), "+919876543210");
  assert.equal(normalisePhoneNumber("+91 98765 43210"), "+919876543210");
  assert.equal(normalisePhoneNumber("+1 (415) 555-2671"), "+14155552671");
});

test("normalisePhoneNumber leaves other input for validation", () => {
  assert.equal(normalisePhoneNumber(""), "");
  assert.equal(normalisePhoneNumber("   "), "");
  // not a mobile number: ten digits that do not start with 6 to 9
  assert.equal(normalisePhoneNumber("1234567890"), "1234567890");
  assert.equal(normalisePhoneNumber("98765"), "98765");
  assert.equal(normalisePhoneNumber("919876543210"), "919876543210");
  assert.equal(normalisePhoneNumber("98765x43210"), "98765x43210");
});
