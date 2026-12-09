// Tests src/apis/request.ts from here because `npm test` only runs src/lib.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import {
  APIError,
  errorCode,
  errorMessage,
  fieldErrors,
  request,
  requestRaw,
} from "../apis/request.ts";

const browser = globalThis as unknown as Record<string, unknown>;
const realFetch = globalThis.fetch;

const respondWith = (body: BodyInit | null, init: ResponseInit) => {
  globalThis.fetch = async () => new Response(body, init);
};

const json = (data: unknown, status: number) =>
  respondWith(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const failure = async (run: Promise<unknown>) => {
  const error = await run.then(
    () => assert.fail("the request should have failed"),
    (thrown: unknown) => thrown
  );
  assert.ok(error instanceof APIError);
  return error;
};

beforeEach(() => {
  browser.window = { __CORE_ENV__: { apiUrl: "http://care.test" } };
  browser.localStorage = { getItem: () => "token" };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete browser.window;
  delete browser.localStorage;
});

test("request sends the token to the host's API and returns the body", async () => {
  let called: { url: string; init?: RequestInit } | undefined;
  globalThis.fetch = async (url, init) => {
    called = { url: String(url), init };
    return new Response(JSON.stringify({ id: "1" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  assert.deepEqual(await request("/api/x/", { method: "POST" }), { id: "1" });
  assert.equal(called?.url, "http://care.test/api/x/");
  assert.equal(called?.init?.method, "POST");
  assert.deepEqual(called?.init?.headers, {
    Authorization: "Bearer token",
    "Content-Type": "application/json",
  });
});

test("request answers an empty object for 204", async () => {
  respondWith(null, { status: 204 });
  assert.deepEqual(await request("/api/x/"), {});
});

test("request turns a network failure into an APIError with status 0", async () => {
  globalThis.fetch = async () => {
    throw new TypeError("Failed to fetch");
  };

  const error = await failure(request("/api/x/"));
  assert.equal(error.status, 0);
  assert.equal(error.name, "AbortError");
  assert.equal(errorCode(error), "network");
});

test("request reads the server's message from CARE and DRF bodies", async () => {
  json({ errors: [{ type: "validation_error", msg: "Amount is too high" }] }, 400);
  assert.equal((await failure(request("/x/"))).message, "Amount is too high");

  json({ code: "terminal_busy", detail: "This terminal is in use." }, 409);
  const busy = await failure(request("/x/"));
  assert.equal(busy.message, "This terminal is in use.");
  assert.equal(busy.status, 409);
  assert.equal(errorCode(busy), "terminal_busy");

  json(["invoice is required"], 400);
  assert.equal((await failure(request("/x/"))).message, "invoice is required");

  json({ account_id: ["This field is required."] }, 400);
  assert.equal(
    (await failure(request("/x/"))).message,
    "account_id: This field is required."
  );
});

test("request survives an error page that is not JSON", async () => {
  respondWith("<html>Bad gateway</html>", {
    status: 502,
    headers: { "Content-Type": "text/html" },
  });

  const error = await failure(request("/x/"));
  assert.equal(error.status, 502);
  assert.equal(error.data, null);
  assert.equal(errorMessage(error, "Try again"), "Try again");
  assert.equal(errorCode(error), "generic");
});

test("errorCode prefers the plug's code, then CARE's first error type", () => {
  assert.equal(
    errorCode(new APIError("", { code: "terminal_busy", detail: "x" }, 409)),
    "terminal_busy"
  );
  assert.equal(
    errorCode(
      new APIError("", { errors: [{ type: "object_not_found", msg: "x" }] }, 404)
    ),
    "object_not_found"
  );
  assert.equal(
    errorCode(
      new APIError("", { code: "locked_by_plug", errors: [{ type: "y" }] }, 423)
    ),
    "locked_by_plug"
  );
});

test("errorCode falls back to the status", () => {
  assert.equal(errorCode(new APIError("", { detail: "x" }, 423)), "locked");
  assert.equal(errorCode(new APIError("", null, 403)), "forbidden");
  assert.equal(errorCode(new APIError("", ["x"], 400)), "generic");
  assert.equal(errorCode(new APIError("", { errors: [] }, 500)), "generic");
  assert.equal(errorCode(new APIError("", { code: 20 }, 400)), "generic");
});

test("errorCode names a network failure whatever fetch threw", () => {
  const thrown = Object.assign(new TypeError("fetch failed"), {
    code: "ECONNREFUSED",
  });
  assert.equal(errorCode(new APIError("", thrown, 0)), "network");
});

test("errorCode is generic for anything but an APIError", () => {
  assert.equal(errorCode(new Error("boom")), "generic");
  assert.equal(errorCode(undefined), "generic");
});

test("errorMessage uses the server's message when there is one", () => {
  assert.equal(errorMessage(new APIError("Too late", {}, 400), "x"), "Too late");
  assert.equal(errorMessage(new APIError("", {}, 400), "Fallback"), "Fallback");
  assert.equal(errorMessage(new Error("boom"), "Fallback"), "Fallback");
});

test("requestRaw returns the status beside the body", async () => {
  json({ id: "plink_1" }, 200);
  assert.deepEqual(await requestRaw("/x/", { method: "POST" }), {
    data: { id: "plink_1" },
    status: 200,
  });

  json({ id: "plink_2" }, 201);
  assert.equal((await requestRaw("/x/", { method: "POST" })).status, 201);
});

test("request drops pydantic's prefix from a validator's message", async () => {
  json(
    {
      errors: [
        {
          type: "value_error",
          loc: ["expires_at"],
          msg: "Value error, Expiration date must be at least 15 minutes in the future",
        },
      ],
    },
    400
  );
  assert.equal(
    (await failure(request("/x/"))).message,
    "Expiration date must be at least 15 minutes in the future"
  );
});

test("fieldErrors names the refused fields and leaves body-wide errors out", () => {
  const error = new APIError(
    "",
    {
      errors: [
        {
          type: "value_error",
          loc: ["closes_at"],
          msg: "Value error, Too soon",
        },
        { type: "value_error", loc: [], msg: "Value error, Whole body" },
        { type: "validation_error", msg: "Invoice has an active payment link" },
        { type: "missing", loc: ["usage"], msg: "Field required" },
      ],
    },
    400
  );
  assert.deepEqual(fieldErrors(error), [
    { field: "closes_at", message: "Too soon" },
    { field: "usage", message: "Field required" },
  ]);
  assert.deepEqual(fieldErrors(new APIError("", { errors: [] }, 409)), []);
  assert.deepEqual(fieldErrors(new APIError("", null, 400)), []);
  assert.deepEqual(fieldErrors(new Error("boom")), []);
});
