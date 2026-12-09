import assert from "node:assert/strict";
import { test } from "node:test";

import {
  POS_DEVICE_SUFFIXES,
  POS_SERIAL_MAX_LENGTH,
  isValidPosSerial,
  normalisePosSerial,
} from "./serial.ts";

test("a pasted Android device id gives the serial and the type", () => {
  assert.deepEqual(normalisePosSerial("0000001234|ezetap_android"), {
    serial: "0000001234",
    terminalType: "android",
    valid: true,
  });
  assert.deepEqual(normalisePosSerial("  0000001234 | EZETAP_ANDROID \n"), {
    serial: "0000001234",
    terminalType: "android",
    valid: true,
  });
});

test("a pasted soundbox device id gives the serial and the type", () => {
  assert.deepEqual(normalisePosSerial("SB-77_a|razorpay_pos_soundbox"), {
    serial: "SB-77_a",
    terminalType: "soundbox",
    valid: true,
  });
});

test("a typed serial is only trimmed", () => {
  assert.deepEqual(normalisePosSerial("  ABC-123_x  "), {
    serial: "ABC-123_x",
    terminalType: null,
    valid: true,
  });
  assert.deepEqual(normalisePosSerial("abc123"), {
    serial: "abc123",
    terminalType: null,
    valid: true,
  });
});

test("anything else is left for validation to refuse", () => {
  // an unknown suffix keeps its bar
  assert.deepEqual(normalisePosSerial("0000001234|ezetap_ios"), {
    serial: "0000001234|ezetap_ios",
    terminalType: null,
    valid: false,
  });
  for (const input of [
    "",
    "   ",
    "|ezetap_android",
    "12 34",
    "12/34",
    "१२३४",
    "a.b",
  ]) {
    assert.equal(normalisePosSerial(input).valid, false, JSON.stringify(input));
  }
  assert.equal(normalisePosSerial("|ezetap_android").terminalType, "android");
});

test("the pattern is the backend's", () => {
  assert.equal(isValidPosSerial("A".repeat(POS_SERIAL_MAX_LENGTH)), true);
  assert.equal(isValidPosSerial("A".repeat(POS_SERIAL_MAX_LENGTH + 1)), false);
  assert.equal(isValidPosSerial("Az09_-"), true);
  assert.equal(isValidPosSerial("Az09 _-"), false);
  assert.equal(isValidPosSerial("a\n"), false);
  assert.deepEqual(POS_DEVICE_SUFFIXES, {
    android: "ezetap_android",
    soundbox: "razorpay_pos_soundbox",
  });
});
