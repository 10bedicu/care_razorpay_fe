// Adds translation keys to the English locale without rewriting it.
//
//   node scripts/add-i18n-keys.mjs <new-keys.json> [locale.json]
//
// <new-keys.json> is a JSON object of key -> English text. The locale
// (default public/locale/en.json) keeps every existing line as it is; the new
// keys are appended at the end, in the order given. A key already present
// with the same text is skipped, so a second run changes nothing. A key
// already present with different text is refused: the script exits 1 and
// writes nothing.
//
// Several of these may run at once (agents adding keys in parallel), so the
// locale is changed under a lock file next to it, and written to a temporary
// file in the same directory that is then renamed over it: a reader never
// sees half a file, and no run loses another's keys.
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_LOCALE = join(ROOT, "public", "locale", "en.json");

// a lock older than this was left by a run that died
const STALE_LOCK_MS = 30_000;
const LOCK_WAIT_MS = 20_000;

/** A refusal: reported, nothing written, exit 1. */
class Refusal extends Error {}

const sleep = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function readAdditions(inputPath) {
  let additions;
  try {
    additions = JSON.parse(readFileSync(resolve(inputPath), "utf8"));
  } catch (error) {
    throw new Refusal(`cannot read ${inputPath}: ${error.message}`);
  }
  if (!additions || typeof additions !== "object" || Array.isArray(additions)) {
    throw new Refusal(`${inputPath} must hold a JSON object of key -> text`);
  }
  const invalid = Object.entries(additions).filter(
    ([key, value]) => !key.trim() || typeof value !== "string" || !value.trim()
  );
  if (invalid.length > 0) {
    throw new Refusal(
      `every key needs non-empty text: ${invalid
        .map(([key]) => JSON.stringify(key))
        .join(", ")}`
    );
  }
  return additions;
}

function acquireLock(lockPath) {
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      closeSync(openSync(lockPath, "wx"));
      return;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    try {
      if (Date.now() - statSync(lockPath).mtimeMs > STALE_LOCK_MS) {
        unlinkSync(lockPath);
        continue;
      }
    } catch {
      // released meanwhile
      continue;
    }
    if (Date.now() > deadline) {
      throw new Refusal(`${lockPath} is held by another run; try again`);
    }
    sleep(50);
  }
}

/** The locale's text with the new keys appended, and what was added. */
function merge(text, additions, localePath) {
  let locale;
  try {
    locale = JSON.parse(text);
  } catch (error) {
    throw new Refusal(`${localePath} is not valid JSON: ${error.message}`);
  }
  if (!locale || typeof locale !== "object" || Array.isArray(locale)) {
    throw new Refusal(`${localePath} must hold a JSON object`);
  }

  const conflicts = [];
  const added = [];
  const unchanged = [];
  for (const [key, value] of Object.entries(additions)) {
    if (!Object.prototype.hasOwnProperty.call(locale, key)) added.push(key);
    else if (locale[key] === value) unchanged.push(key);
    else conflicts.push(key);
  }
  if (conflicts.length > 0) {
    throw new Refusal(
      [
        `${conflicts.length} key(s) already exist with different text; nothing was written:`,
        ...conflicts.map(
          (key) =>
            `  ${key}\n    has:   ${JSON.stringify(locale[key])}\n    given: ${JSON.stringify(additions[key])}`
        ),
      ].join("\n")
    );
  }
  if (added.length === 0) return { text, added, unchanged };

  // append before the closing brace, leaving every existing byte in place
  const body = text.slice(0, text.lastIndexOf("}")).replace(/\s*$/, "");
  const lines = added.map(
    (key) => `  ${JSON.stringify(key)}: ${JSON.stringify(additions[key])}`
  );
  const separator = body.endsWith("{") ? "" : ",";
  const merged = `${body}${separator}\n${lines.join(",\n")}\n}\n`;

  // the result must parse to the old locale plus the new keys
  const check = JSON.parse(merged);
  const keys = Object.keys(check);
  if (keys.length !== Object.keys(locale).length + added.length) {
    throw new Refusal("merging would not add exactly the new keys");
  }
  for (const key of Object.keys(locale)) {
    if (check[key] !== locale[key])
      throw new Refusal(`merging would change ${key}`);
  }
  for (const key of added) {
    if (check[key] !== additions[key])
      throw new Refusal(`merging would lose ${key}`);
  }
  return { text: merged, added, unchanged };
}

function run([inputPath, localeArgument]) {
  if (!inputPath) {
    throw new Refusal(
      "usage: node scripts/add-i18n-keys.mjs <new-keys.json> [locale.json]"
    );
  }
  const localePath = resolve(localeArgument ?? DEFAULT_LOCALE);
  const additions = readAdditions(inputPath);
  if (!existsSync(localePath))
    throw new Refusal(`${localePath} does not exist`);

  const directory = dirname(localePath);
  const lockPath = join(directory, `.${basename(localePath)}.lock`);
  const temp = join(
    directory,
    `.${basename(localePath)}.${process.pid}.${Date.now()}.tmp`
  );

  acquireLock(lockPath);
  try {
    const before = readFileSync(localePath, "utf8");
    const result = merge(before, additions, localePath);
    if (result.added.length > 0) {
      writeFileSync(temp, result.text, "utf8");
      // something that does not take the lock (an editor) changed it meanwhile
      if (readFileSync(localePath, "utf8") !== before) {
        throw new Refusal(
          `${localePath} changed while keys were added; run again`
        );
      }
      renameSync(temp, localePath);
    }
    const name = relative(ROOT, localePath);
    console.log(
      `add-i18n-keys: ${result.added.length} added, ${result.unchanged.length} already present in ${name}`
    );
    for (const key of result.added) console.log(`  + ${key}`);
  } finally {
    try {
      if (existsSync(temp)) unlinkSync(temp);
    } catch {
      // renamed meanwhile
    }
    try {
      unlinkSync(lockPath);
    } catch {
      // already gone
    }
  }
}

try {
  run(process.argv.slice(2));
} catch (error) {
  console.error(
    `add-i18n-keys: ${error instanceof Refusal ? error.message : error.stack}`
  );
  process.exitCode = 1;
}
