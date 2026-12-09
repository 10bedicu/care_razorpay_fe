import assert from "node:assert/strict";
import { test } from "node:test";

import {
  posLocationLabel,
  toPosLocation,
  withCurrentLocation,
} from "./location.ts";

test("a host location takes the terminal API's shape", () => {
  assert.deepEqual(
    toPosLocation({
      id: "loc-1",
      name: "OPD billing",
      parent: { id: "loc-0", name: "Ground floor" },
    }),
    { id: "loc-1", name: "OPD billing", parent_name: "Ground floor" }
  );
  // the host sends {} for a root location
  assert.deepEqual(
    toPosLocation({ id: "loc-0", name: "Ground floor", parent: {} }),
    {
      id: "loc-0",
      name: "Ground floor",
      parent_name: null,
    }
  );
});

test("a location reads parent › name", () => {
  assert.equal(
    posLocationLabel({
      id: "1",
      name: "OPD billing",
      parent_name: "Ground floor",
    }),
    "Ground floor › OPD billing"
  );
  assert.equal(
    posLocationLabel({ id: "0", name: "Ground floor", parent_name: null }),
    "Ground floor"
  );
});

test("the terminal's location is offered even when the list lacks it", () => {
  const listed = [
    { id: "1", name: "OPD billing", parent_name: null },
    { id: "2", name: "Pharmacy", parent_name: null },
  ];
  const hidden = { id: "9", name: "Ward 4 desk", parent_name: "Block B" };

  assert.deepEqual(withCurrentLocation(listed, hidden), [hidden, ...listed]);
  assert.deepEqual(withCurrentLocation(listed, listed[1]), listed);
  assert.deepEqual(withCurrentLocation(listed, null), listed);
  assert.notEqual(withCurrentLocation(listed, null), listed);
});
