import assert from "node:assert/strict";
import { test } from "node:test";

import { nextRetainedError } from "./retainedError.ts";

test("a failure is kept while its retry has no answer", () => {
  const failure = new Error("Server error");
  // the query fails
  let kept = nextRetainedError(null, failure, false);
  assert.equal(kept, failure);
  // Retry: react-query clears the error while it refetches
  kept = nextRetainedError(kept, null, false);
  assert.equal(kept, failure);
  kept = nextRetainedError(kept, undefined, false);
  assert.equal(kept, failure);
});

test("a newer failure replaces the kept one", () => {
  const first = new Error("first");
  const second = new Error("second");
  assert.equal(nextRetainedError(first, second, false), second);
});

test("an answer clears it", () => {
  const failure = new Error("Server error");
  assert.equal(nextRetainedError(failure, null, true), null);
  assert.equal(nextRetainedError(null, null, true), null);
});

test("nothing is kept before the first failure", () => {
  assert.equal(nextRetainedError(null, null, false), null);
});
