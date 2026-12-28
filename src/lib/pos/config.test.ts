import assert from "node:assert/strict";
import { test } from "node:test";

import { APIError } from "../../apis/request.ts";
import type { PosConfig } from "../../types/pos.ts";
import { posAccess, posCollectOffered } from "./config.ts";

/** GET pos_config/{facility_id}/ as test_pos_api.py's TestConfig sees it. */
const config = (fields: Partial<PosConfig> = {}): PosConfig => ({
  facility: "fac-1",
  configured: true,
  credential_source: "deployment",
  deployment_configured: true,
  active_terminal_count: 2,
  payment_timeout_seconds: 150,
  permissions: {
    can_collect: true,
    can_manage_terminals: false,
    can_manage_credentials: false,
  },
  override: null,
  ...fields,
});

test("nothing shows before the first answer", () => {
  const access = posAccess({});
  assert.equal(access.state, "loading");
  assert.equal(access.canCollect, false);
  assert.equal(access.canManage, false);
  assert.equal(access.showsAdmin, false);
  assert.equal(access.activeTerminalCount, 0);
  assert.equal(access.paymentTimeoutSeconds, null);
  assert.equal(posAccess({ data: undefined, error: null }).state, "loading");
});

test("403 and 404 mean POS is not there for this user", () => {
  for (const status of [403, 404]) {
    const access = posAccess({
      error: new APIError("Cannot see the POS setup", { detail: "x" }, status),
    });
    assert.equal(access.state, "hidden", String(status));
    assert.equal(access.error, null);
    assert.equal(access.canCollect, false);
    assert.equal(access.canManage, false);
    assert.equal(access.showsAdmin, false, String(status));
  }
});

test("other failures are faults to retry", () => {
  for (const error of [
    new APIError("", new TypeError("Failed to fetch"), 0),
    new APIError("Server error", null, 500),
    new APIError("locked", { detail: "locked" }, 423),
    new APIError("expired", { detail: "expired" }, 401),
    new Error("boom"),
  ]) {
    const access = posAccess({ error });
    assert.equal(access.state, "error");
    assert.equal(access.error, error);
    // the POS tab stays, offering Retry
    assert.equal(access.showsAdmin, true);
  }
});

test("a cashier collects when POS is configured", () => {
  const access = posAccess({ data: config() });
  assert.equal(access.state, "ready");
  assert.equal(access.configured, true);
  assert.equal(access.canCollect, true);
  assert.equal(access.canManage, false);
  assert.equal(access.showsAdmin, false);
  assert.equal(access.activeTerminalCount, 2);
  assert.equal(access.paymentTimeoutSeconds, 150);

  const unconfigured = posAccess({
    data: config({ configured: false, credential_source: null }),
  });
  assert.equal(unconfigured.canCollect, false);
  assert.equal(unconfigured.configured, false);
});

test("managers see the POS tab, configured or not", () => {
  const admin = posAccess({
    data: config({
      configured: false,
      permissions: {
        can_collect: false,
        can_manage_terminals: true,
        can_manage_credentials: false,
      },
    }),
  });
  assert.equal(admin.canManage, true);
  assert.equal(admin.canManageTerminals, true);
  assert.equal(admin.canManageCredentials, false);
  assert.equal(admin.canCollect, false);
  assert.equal(admin.showsAdmin, true);

  const superuser = posAccess({
    data: config({
      permissions: {
        can_collect: true,
        can_manage_terminals: true,
        can_manage_credentials: true,
      },
    }),
  });
  assert.equal(superuser.canManageCredentials, true);
  assert.equal(superuser.canCollect, true);
  assert.equal(superuser.showsAdmin, true);

  const credentialsOnly = posAccess({
    data: config({
      permissions: {
        can_collect: false,
        can_manage_terminals: false,
        can_manage_credentials: true,
      },
    }),
  });
  assert.equal(credentialsOnly.showsAdmin, true);
});

test("an answer stays usable when a later refetch fails", () => {
  const access = posAccess({
    data: config(),
    error: new APIError("", null, 0),
  });
  assert.equal(access.state, "ready");
  assert.equal(access.error, null);
  assert.equal(access.canCollect, true);
  assert.equal(access.showsAdmin, false);
});

test("a menu offers POS to those who collect, and on a fault", () => {
  const offered = (state: Parameters<typeof posAccess>[0]) =>
    posCollectOffered(posAccess(state));

  assert.equal(offered({ data: config() }), true);
  assert.equal(offered({ error: new APIError("Server error", null, 500) }), true);

  // loading, not there for the user, not set up, may not collect
  assert.equal(offered({}), false);
  assert.equal(offered({ error: new APIError("Forbidden", null, 403) }), false);
  assert.equal(offered({ error: new APIError("Not found", null, 404) }), false);
  assert.equal(offered({ data: config({ configured: false }) }), false);
  assert.equal(
    offered({
      data: config({
        permissions: {
          can_collect: false,
          can_manage_terminals: true,
          can_manage_credentials: false,
        },
      }),
    }),
    false,
  );
});
