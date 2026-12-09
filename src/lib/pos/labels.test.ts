import assert from "node:assert/strict";
import { test } from "node:test";

import type { useTranslation } from "react-i18next";

import type { Translate } from "./errors.ts";
import { posTerminalTypeLabel } from "./labels.ts";

// react-i18next's `t` is what components pass as a Translate (checked by tsc)
type HostT = ReturnType<typeof useTranslation<"care_razorpay_fe">>["t"];
const accepts = (t: HostT): Translate => t;
void accepts;

test("terminal types have one label each", () => {
  const t: Translate = (key: string) => `<${key}>`;
  assert.equal(
    posTerminalTypeLabel(t, "android"),
    "<pos__terminal_type_android>"
  );
  assert.equal(
    posTerminalTypeLabel(t, "soundbox"),
    "<pos__terminal_type_soundbox>"
  );
});
