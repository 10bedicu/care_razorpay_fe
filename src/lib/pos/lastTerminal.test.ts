import assert from "node:assert/strict";
import { test } from "node:test";

import {
  type KeyValueStorage,
  forgetLastTerminal,
  lastTerminalStorageKey,
  pickDefaultTerminal,
  readLastTerminal,
  rememberLastTerminal,
} from "./lastTerminal.ts";

const TERMINAL = "6f1c2a8e-3b7d-4f0e-9a51-2d4c8b7e1f03";
const OTHER = "0b9e8d7c-6a5f-4e3d-8c2b-1a0f9e8d7c6b";

const memory = () => {
  const items = new Map<string, string>();
  const storage: KeyValueStorage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
  return { items, storage };
};

const throwing: KeyValueStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

test("a terminal is remembered per facility", () => {
  const { items, storage } = memory();
  rememberLastTerminal("fac-1", TERMINAL, storage);
  rememberLastTerminal("fac-2", OTHER, storage);

  assert.equal(readLastTerminal("fac-1", storage), TERMINAL);
  assert.equal(readLastTerminal("fac-2", storage), OTHER);
  assert.equal(readLastTerminal("fac-3", storage), null);
  assert.equal(items.get("care_razorpay:pos_terminal:fac-1"), TERMINAL);
  assert.equal(
    lastTerminalStorageKey("fac-1"),
    "care_razorpay:pos_terminal:fac-1"
  );

  forgetLastTerminal("fac-1", storage);
  assert.equal(readLastTerminal("fac-1", storage), null);
  assert.equal(readLastTerminal("fac-2", storage), OTHER);
});

test("storage that refuses or is missing is ignored", () => {
  assert.doesNotThrow(() => rememberLastTerminal("fac-1", TERMINAL, throwing));
  assert.equal(readLastTerminal("fac-1", throwing), null);
  assert.doesNotThrow(() => forgetLastTerminal("fac-1", throwing));

  assert.equal(readLastTerminal("fac-1", null), null);
  assert.doesNotThrow(() => rememberLastTerminal("fac-1", TERMINAL, null));
  // the default storage, whatever this runtime has
  assert.doesNotThrow(() => readLastTerminal("fac-1"));
});

test("a browser that refuses localStorage itself is ignored", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("SecurityError: access is denied");
    },
  });
  try {
    assert.equal(readLastTerminal("fac-1"), null);
    assert.doesNotThrow(() => rememberLastTerminal("fac-1", TERMINAL));
    assert.doesNotThrow(() => forgetLastTerminal("fac-1"));
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test("only an id is stored or read back", () => {
  const { items, storage } = memory();
  rememberLastTerminal("fac-1", "", storage);
  rememberLastTerminal("fac-1", "<script>", storage);
  rememberLastTerminal("", TERMINAL, storage);
  assert.equal(items.size, 0);

  items.set(lastTerminalStorageKey("fac-1"), '{"id":"x"}');
  assert.equal(readLastTerminal("fac-1", storage), null);
});

test("the form starts on the remembered terminal when it is free", () => {
  const terminals = [
    { id: "a", is_active: true, busy: true },
    { id: "b", is_active: true, busy: false },
    { id: "c", is_active: true, busy: false },
    { id: "d", is_active: false, busy: false },
  ];
  assert.equal(pickDefaultTerminal(terminals, "c"), "c");
  // busy, inactive, removed or never chosen: the first free one
  assert.equal(pickDefaultTerminal(terminals, "a"), "b");
  assert.equal(pickDefaultTerminal(terminals, "d"), "b");
  assert.equal(pickDefaultTerminal(terminals, "gone"), "b");
  assert.equal(pickDefaultTerminal(terminals, null), "b");
  // none free
  assert.equal(
    pickDefaultTerminal([{ id: "a", is_active: true, busy: true }], "a"),
    null
  );
  assert.equal(pickDefaultTerminal([], null), null);
});
