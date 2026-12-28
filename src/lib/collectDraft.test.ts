import assert from "node:assert/strict";
import { test } from "node:test";

import { collectDraftFromForm, RECORD_NOTE_MAX } from "./collectDraft.ts";

test("the host form's choices are carried as record_as", () => {
  assert.deepEqual(
    collectDraftFromForm({
      reconciliation_type: "advance",
      issuer_type: "insurer",
      location: " 7b1e0c1e-0000-4000-8000-000000000001 ",
      note: "  Paid by the patient's brother.  ",
      amount: "250.5",
      method: "cash",
      reference_number: "ignored",
    }),
    {
      recordAs: {
        reconciliation_type: "advance",
        issuer_type: "insurer",
        location: "7b1e0c1e-0000-4000-8000-000000000001",
        note: "Paid by the patient's brother.",
      },
      amount: "250.50",
    },
  );
});

test("what the backend would refuse is left out", () => {
  assert.deepEqual(
    collectDraftFromForm({
      reconciliation_type: "adjustment",
      issuer_type: "employer",
      location: "   ",
      note: "   ",
      amount: "0",
    }),
    { recordAs: {} },
  );
  assert.deepEqual(
    collectDraftFromForm({ location: undefined, note: null, amount: "." }),
    { recordAs: {} },
  );
});

test("values that are not a form's give an empty draft", () => {
  for (const values of [undefined, null, "text", 5]) {
    assert.deepEqual(collectDraftFromForm(values), { recordAs: {} });
  }
});

test("a note is cut to what the backend takes", () => {
  const { recordAs } = collectDraftFromForm({
    note: `${"a".repeat(RECORD_NOTE_MAX - 1)} tail`,
  });
  assert.equal(recordAs.note, "a".repeat(RECORD_NOTE_MAX - 1));
});

test("an amount is carried only when it is above zero", () => {
  assert.equal(collectDraftFromForm({ amount: "1180.000000" }).amount, "1180.00");
  assert.equal(collectDraftFromForm({ amount: 12 }).amount, "12.00");
  assert.equal(collectDraftFromForm({ amount: "-5" }).amount, undefined);
  assert.equal(collectDraftFromForm({ amount: "" }).amount, undefined);
});
