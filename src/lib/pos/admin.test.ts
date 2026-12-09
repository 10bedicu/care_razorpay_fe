import assert from "node:assert/strict";
import { test } from "node:test";

import type { PosConfig, PosTerminal, PosTerminalList } from "../../types/pos.ts";
import {
  credentialState,
  credentialsBody,
  credentialsFormDefaults,
  credentialsKeyRequired,
  posSetupIssue,
  serialFieldChange,
  terminalCreateBody,
  terminalFormDefaults,
  terminalRemoveBlock,
  terminalSerial,
  terminalUpdateBody,
  withoutTerminal,
  withTerminal,
  withTerminalActive,
} from "./admin.ts";

const terminal = (overrides: Partial<PosTerminal> = {}): PosTerminal => ({
  id: "term-1",
  name: "Counter 1",
  terminal_type: "android",
  serial_last4: "1234",
  location: { id: "loc-1", name: "OPD billing", parent_name: "Ground floor" },
  is_active: true,
  busy: false,
  modes: ["ALL", "CARD", "UPI", "BHARATQR"],
  serial_number: "0000001234",
  account_label: "",
  ...overrides,
});

const SUPER = { canSetAccountLabel: true };
const MANAGER = { canSetAccountLabel: false };

test("a new terminal starts blank, as an Android POS, with no location", () => {
  assert.deepEqual(terminalFormDefaults(null), {
    name: "",
    terminal_type: "android",
    serial_number: "",
    account_label: "",
    location: "",
  });
});

test("an existing terminal starts from its own values", () => {
  assert.deepEqual(
    terminalFormDefaults(terminal({ account_label: "TID-A", terminal_type: "soundbox" })),
    {
      name: "Counter 1",
      terminal_type: "soundbox",
      serial_number: "0000001234",
      account_label: "TID-A",
      location: "loc-1",
    }
  );
  assert.equal(terminalFormDefaults(terminal({ location: null })).location, "");
  // a collector's copy has neither key
  const bare = terminal();
  delete bare.serial_number;
  delete bare.account_label;
  assert.equal(terminalFormDefaults(bare).serial_number, "");
  assert.equal(terminalFormDefaults(bare).account_label, "");
});

test("a pasted device id becomes the serial and sets the type", () => {
  assert.deepEqual(serialFieldChange("1029384756|ezetap_android"), {
    value: "1029384756",
    terminalType: "android",
  });
  assert.deepEqual(serialFieldChange(" SB-1 | razorpay_pos_soundbox "), {
    value: "SB-1",
    terminalType: "soundbox",
  });
});

test("anything else typed into the serial is kept as typed", () => {
  for (const raw of ["", "10293", "1029384756|ezetap_andr", "X|other", " ABC "]) {
    assert.deepEqual(serialFieldChange(raw), { value: raw, terminalType: null });
  }
});

test("a create body holds the accepted keys only, trimmed", () => {
  const values = {
    name: "  Counter 1 ",
    terminal_type: "android" as const,
    serial_number: " 0000001234|ezetap_android ",
    account_label: " TID-A ",
    location: "loc-1",
  };
  assert.deepEqual(terminalCreateBody("fac-1", values, SUPER), {
    facility: "fac-1",
    name: "Counter 1",
    terminal_type: "android",
    serial_number: "0000001234",
    account_label: "TID-A",
    location: "loc-1",
  });
});

test("a create body leaves out the label for managers and when blank, and an unset location", () => {
  const values = {
    name: "Counter 2",
    terminal_type: "soundbox" as const,
    serial_number: "SB-1",
    account_label: "TID-A",
    location: "",
  };
  const expected = {
    facility: "fac-1",
    name: "Counter 2",
    terminal_type: "soundbox",
    serial_number: "SB-1",
  };
  assert.deepEqual(terminalCreateBody("fac-1", values, MANAGER), expected);
  assert.deepEqual(
    terminalCreateBody("fac-1", { ...values, account_label: "  " }, SUPER),
    expected
  );
});

test("an update body is empty when nothing changed", () => {
  const current = terminal({ account_label: "TID-A" });
  const values = { ...terminalFormDefaults(current), name: " Counter 1 " };
  assert.deepEqual(terminalUpdateBody(current, values, SUPER), {});
  assert.deepEqual(terminalUpdateBody(current, values, MANAGER), {});
});

test("an update body holds only what changed", () => {
  const current = terminal();
  const defaults = terminalFormDefaults(current);
  assert.deepEqual(
    terminalUpdateBody(current, { ...defaults, name: "Renamed " }, SUPER),
    { name: "Renamed" }
  );
  assert.deepEqual(
    terminalUpdateBody(current, { ...defaults, location: "" }, SUPER),
    { location: null }
  );
  assert.deepEqual(
    terminalUpdateBody(current, { ...defaults, location: "loc-2" }, SUPER),
    { location: "loc-2" }
  );
  assert.deepEqual(
    terminalUpdateBody(terminal({ location: null }), { ...defaults, location: "loc-2" }, SUPER),
    { location: "loc-2" }
  );
  assert.deepEqual(
    terminalUpdateBody(current, { ...defaults, account_label: " TID-B" }, SUPER),
    { account_label: "TID-B" }
  );
});

test("an update body never carries the type or serial, nor a manager's label", () => {
  const current = terminal({ account_label: "TID-A" });
  const changed = {
    ...terminalFormDefaults(current),
    terminal_type: "soundbox" as const,
    serial_number: "CHANGED",
    account_label: "",
  };
  assert.deepEqual(terminalUpdateBody(current, changed, MANAGER), {});
  // clearing a label is a change for a superuser
  assert.deepEqual(terminalUpdateBody(current, changed, SUPER), { account_label: "" });
});

test("the active switch changes one terminal in the list", () => {
  const list: PosTerminalList = {
    count: 2,
    results: [terminal(), terminal({ id: "term-2", name: "Counter 2" })],
  };
  const next = withTerminalActive(list, "term-2", false)!;
  assert.deepEqual(
    next.results.map((t) => [t.id, t.is_active]),
    [
      ["term-1", true],
      ["term-2", false],
    ]
  );
  assert.equal(list.results[1].is_active, true, "the cached list is not mutated");
  assert.equal(withTerminalActive(undefined, "term-1", false), undefined);
  assert.deepEqual(withTerminalActive(list, "gone", false)!.results, list.results);
});

test("the server's copy of a terminal replaces the cached one", () => {
  const list: PosTerminalList = { count: 1, results: [terminal()] };
  const saved = terminal({ name: "Renamed", is_active: false });
  assert.deepEqual(withTerminal(list, saved)!.results, [saved]);
  assert.equal(withTerminal(undefined, saved), undefined);
});

test("the serial is shown in full to managers, else masked", () => {
  assert.deepEqual(terminalSerial(terminal()), { full: true, text: "0000001234" });
  assert.deepEqual(terminalSerial({ serial_last4: "1234" }), {
    full: false,
    text: "•••• 1234",
  });
  assert.deepEqual(terminalSerial({ serial_last4: "1234", serial_number: "" }), {
    full: false,
    text: "•••• 1234",
  });
});

const override = {
  username: "facility-user",
  org_code: "ORG",
  has_api_key: true,
  modified_date: "2026-12-08T10:00:00Z",
};

test("the credential badge follows where the credentials come from", () => {
  assert.equal(credentialState({ credential_source: "facility", override }), "facility");
  assert.equal(credentialState({ credential_source: "deployment", override: null }), "deployment");
  assert.equal(credentialState({ credential_source: null, override: null }), "none");
});

test("saved facility credentials are not called missing when POS is off for the deployment", () => {
  // no POS server address: the server answers credential_source null, override saved
  assert.equal(credentialState({ credential_source: null, override }), "facility");
  // an override without a key is not usable
  assert.equal(
    credentialState({ credential_source: null, override: { ...override, has_api_key: false } }),
    "none"
  );
  assert.equal(
    credentialState({ credential_source: null, override: { ...override, username: "" } }),
    "none"
  );
});

test("the setup issue names the missing server address only when the config proves it", () => {
  assert.equal(posSetupIssue({ configured: true, override: null }), null);
  assert.equal(posSetupIssue({ configured: true, override }), null);
  assert.equal(posSetupIssue({ configured: false, override }), "vendor_address");
  // a manager never sees the override; a superuser without one: either could be missing
  assert.equal(posSetupIssue({ configured: false, override: null }), "not_set_up");
  assert.equal(
    posSetupIssue({ configured: false, override: { ...override, has_api_key: false } }),
    "not_set_up"
  );
});

test("a removed terminal leaves the list; an unknown id changes nothing", () => {
  const list: PosTerminalList = {
    count: 2,
    results: [terminal(), terminal({ id: "term-2", name: "Counter 2" })],
  };
  const next = withoutTerminal(list, "term-1")!;
  assert.deepEqual(next.results.map((t) => t.id), ["term-2"]);
  assert.equal(next.count, 1);
  assert.equal(list.results.length, 2, "the cached list is not mutated");
  assert.equal(withoutTerminal(list, "gone"), list);
  assert.equal(withoutTerminal(undefined, "term-1"), undefined);
});

test("a terminal cannot be removed while busy, nor by a manager when it has a label", () => {
  assert.equal(terminalRemoveBlock(terminal(), SUPER), null);
  assert.equal(terminalRemoveBlock(terminal(), MANAGER), null);
  assert.equal(terminalRemoveBlock(terminal({ busy: true }), SUPER), "busy");
  // the lasting reason first, in the server's order (403 before 409)
  assert.equal(terminalRemoveBlock(terminal({ busy: true, account_label: "TID-A" }), MANAGER), "account_label");
  assert.equal(terminalRemoveBlock(terminal({ busy: true, account_label: "TID-A" }), SUPER), "busy");
  assert.equal(terminalRemoveBlock(terminal({ account_label: "TID-A" }), MANAGER), "account_label");
  assert.equal(terminalRemoveBlock(terminal({ account_label: "TID-A" }), SUPER), null);
  // a collector's copy has no label key at all
  const bare = terminal();
  delete bare.account_label;
  assert.equal(terminalRemoveBlock(bare, MANAGER), null);
});

test("the credentials form starts from the override, never with a key", () => {
  assert.deepEqual(credentialsFormDefaults({ override }), {
    username: "facility-user",
    api_key: "",
    org_code: "ORG",
  });
  assert.deepEqual(credentialsFormDefaults({ override: null }), {
    username: "",
    api_key: "",
    org_code: "",
  });
});

test("the key is required only when none is saved", () => {
  assert.equal(credentialsKeyRequired({ override }), false);
  assert.equal(credentialsKeyRequired({ override: { ...override, has_api_key: false } }), true);
  assert.equal(credentialsKeyRequired({ override: null } as Pick<PosConfig, "override">), true);
});

test("the credentials body always has org_code and a key only when typed", () => {
  assert.deepEqual(
    credentialsBody({ username: " user ", api_key: "", org_code: "" }),
    { username: "user", org_code: "" }
  );
  assert.deepEqual(
    credentialsBody({ username: "user", api_key: "   ", org_code: " ORG " }),
    { username: "user", org_code: "ORG" }
  );
  assert.deepEqual(
    credentialsBody({ username: "user", api_key: "fake-key-1", org_code: "ORG" }),
    { username: "user", org_code: "ORG", api_key: "fake-key-1" }
  );
});
