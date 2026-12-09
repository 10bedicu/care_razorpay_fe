// Tests scripts/add-i18n-keys.mjs from here because `npm test` only runs src/lib.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const SCRIPT = fileURLToPath(
  new URL("../../scripts/add-i18n-keys.mjs", import.meta.url)
);
const directory = mkdtempSync(join(tmpdir(), "add-i18n-keys-"));
after(() => rmSync(directory, { recursive: true, force: true }));

let files = 0;
const write = (content: string) => {
  const path = join(directory, `file-${files++}.json`);
  writeFileSync(path, content);
  return path;
};
const pretty = (data: object) => `${JSON.stringify(data, null, 2)}\n`;

/** Runs the script; returns its exit code and output. */
const run = (keys: object, locale: string) => {
  try {
    const stdout = execFileSync(
      process.execPath,
      [SCRIPT, write(JSON.stringify(keys)), locale],
      { encoding: "utf8", stdio: "pipe" }
    );
    return { code: 0, output: stdout };
  } catch (error) {
    const failure = error as { status: number; stderr: string };
    return { code: failure.status, output: failure.stderr };
  }
};

const leftovers = () =>
  readdirSync(directory).filter((name) => name.startsWith("."));

test("new keys are appended in order and nothing else changes", () => {
  // written out: a parse and rewrite would move "404" first
  const before =
    '{\n  "b_first": "One",\n  "404": "Not found",\n  "a_last": "₹ {{amount}}"\n}\n';
  const locale = write(before);

  const result = run({ z_new: "Zed", m_new: 'Em "quoted" ›' }, locale);

  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /2 added, 0 already present/);
  const after = readFileSync(locale, "utf8");
  assert.equal(
    after,
    `${before.slice(0, -3)},\n  "z_new": "Zed",\n  "m_new": "Em \\"quoted\\" ›"\n}\n`
  );
  assert.deepEqual(JSON.parse(after), {
    ...JSON.parse(before),
    z_new: "Zed",
    m_new: 'Em "quoted" ›',
  });
  assert.deepEqual(leftovers(), []);
});

test("a second run with the same keys changes nothing", () => {
  const locale = write(pretty({ a: "A" }));
  assert.equal(run({ b: "B" }, locale).code, 0);
  const once = readFileSync(locale, "utf8");

  const again = run({ a: "A", b: "B" }, locale);

  assert.equal(again.code, 0, again.output);
  assert.match(again.output, /0 added, 2 already present/);
  assert.equal(readFileSync(locale, "utf8"), once);
});

test("a key with different text is refused and nothing is written", () => {
  const before = pretty({ a: "A", b: "B" });
  const locale = write(before);

  const result = run({ c: "C", a: "Another A" }, locale);

  assert.equal(result.code, 1);
  assert.match(result.output, /a\n {4}has: {3}"A"\n {4}given: "Another A"/);
  assert.equal(readFileSync(locale, "utf8"), before);
  assert.deepEqual(leftovers(), []);
});

test("bad input is refused", () => {
  const locale = write(pretty({ a: "A" }));
  for (const keys of [["a"], { a: 1 }, { b: "" }, { " ": "x" }]) {
    const result = run(keys, locale);
    assert.equal(result.code, 1, JSON.stringify(keys));
  }
  assert.equal(readFileSync(locale, "utf8"), pretty({ a: "A" }));
  assert.equal(run({ a: "A" }, join(directory, "missing.json")).code, 1);
  assert.throws(
    () => execFileSync(process.execPath, [SCRIPT], { stdio: "pipe" }),
    (error: { status: number; stderr: Buffer }) =>
      error.status === 1 && /usage/.test(error.stderr.toString())
  );
});

test("an empty locale takes its first keys", () => {
  const locale = write("{}\n");
  assert.equal(run({ a: "A" }, locale).code, 0);
  assert.equal(readFileSync(locale, "utf8"), pretty({ a: "A" }));
});

test("runs at the same time all land", async () => {
  const locale = write(pretty({ start: "Start" }));
  const runFile = promisify(execFile);
  await Promise.all(
    Array.from({ length: 8 }, (_, index) =>
      runFile(process.execPath, [
        SCRIPT,
        write(
          JSON.stringify({
            [`k${index}a`]: `A${index}`,
            [`k${index}b`]: `B${index}`,
          })
        ),
        locale,
      ])
    )
  );
  const merged = JSON.parse(readFileSync(locale, "utf8"));
  assert.equal(Object.keys(merged).length, 17);
  for (let index = 0; index < 8; index++) {
    assert.equal(merged[`k${index}a`], `A${index}`);
    assert.equal(merged[`k${index}b`], `B${index}`);
  }
  assert.deepEqual(leftovers(), []);
});

test("a lock left by a run that died is taken over", () => {
  const locale = write(pretty({ a: "A" }));
  const lock = join(directory, `.${locale.split("/").pop()}.lock`);
  writeFileSync(lock, "");
  const old = new Date(Date.now() - 60_000);
  utimesSync(lock, old, old);

  const result = run({ b: "B" }, locale);

  assert.equal(result.code, 0, result.output);
  assert.equal(JSON.parse(readFileSync(locale, "utf8")).b, "B");
  assert.deepEqual(leftovers(), []);
});
