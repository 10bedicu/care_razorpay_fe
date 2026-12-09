// Fails when a translation key used in src is missing from the English locale,
// or when a call builds its key at run time and is not declared below.
// Run with `npm run check-i18n`.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import ts from "typescript";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const LOCALE = join(ROOT, "public", "locale", "en.json");

// The scan reads a key only where the call spells it out: t("key"), or
// t(paid ? "key_a" : "key_b"). A call that builds its key at run time, such as
// t(`status_${status}`), is declared here with its file, its first argument as
// written, and every key it can produce, from any of:
// - `keys`: listed here;
// - `keysFrom`: an array a module exports (loaded with Node's type stripping,
//   so the module may import relative `.ts` paths only);
// - `keysIn`: every `const <name> = [...]` or `= {...}` in src, exported or
//   not, whose elements or values are string literals. A feature declares its
//   own keys there, without editing this file.
// An undeclared call fails the check, and so does an entry that no longer
// matches a call.
const DYNAMIC_CALLS = [
  {
    file: "src/components/ui/form.tsx",
    argument: "message",
    // the zod messages of the form schemas, which FormMessage translates;
    // the expiry messages are translated where the schema is made
    keys: [
      "invalid_email",
      "email_required_for_email_notification",
      "invalid_phone_number",
      "phone_required_for_sms_notification",
      "razorpay_account_id_invalid",
    ],
    // a form's own zod messages: `const FORM_MESSAGE_KEYS = {required: "x"}`
    keysIn: "FORM_MESSAGE_KEYS",
  },
  {
    file: "src/lib/pos/errors.ts",
    argument: "message.key",
    // posErrorText: every key describePosError and posPaymentErrorKey return
    keysFrom: { module: "src/lib/pos/errors.ts", name: "POS_ERROR_I18N_KEYS" },
  },
];

/** A module of src, without the notice that package.json names no module type. */
async function importSource(module) {
  const { emitWarning } = process;
  process.emitWarning = (warning, ...rest) => {
    const code = typeof rest[0] === "object" ? rest[0]?.code : rest[1];
    if (code !== "MODULE_TYPELESS_PACKAGE_JSON") {
      emitWarning.call(process, warning, ...rest);
    }
  };
  try {
    return await import(pathToFileURL(join(ROOT, module)).href);
  } finally {
    process.emitWarning = emitWarning;
  }
}

for (const call of DYNAMIC_CALLS) {
  call.keys = [...(call.keys ?? [])];
  if (!call.keysFrom) continue;
  const { module, name } = call.keysFrom;
  const keys = (await importSource(module))[name];
  if (
    !Array.isArray(keys) ||
    keys.length === 0 ||
    !keys.every((key) => typeof key === "string" && key)
  ) {
    console.error(
      `check-i18n: ${module} must export ${name} as a non-empty array of keys`
    );
    process.exit(1);
  }
  call.keys.push(...keys);
}

// i18next resolves t("key", { count }) to one of these.
const PLURAL_SUFFIXES = ["zero", "one", "two", "few", "many", "other"];

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** The expression a node takes its translation key from, if it takes one. */
function keyExpression(node) {
  // t(key), i18n.t(key)
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    const translates =
      (ts.isIdentifier(callee) && callee.text === "t") ||
      (ts.isPropertyAccessExpression(callee) && callee.name.text === "t");
    return translates ? node.arguments[0] : undefined;
  }
  // <Trans i18nKey={key} />
  if (
    ts.isJsxAttribute(node) &&
    ts.isIdentifier(node.name) &&
    node.name.text === "i18nKey" &&
    node.initializer
  ) {
    return ts.isJsxExpression(node.initializer)
      ? node.initializer.expression
      : node.initializer;
  }
  return undefined;
}

/** The keys an expression spells out; undefined when only running it tells. */
function spelledOutKeys(expression) {
  if (
    ts.isStringLiteral(expression) ||
    ts.isNoSubstitutionTemplateLiteral(expression)
  ) {
    return [expression.text];
  }
  if (
    ts.isParenthesizedExpression(expression) ||
    ts.isAsExpression(expression) ||
    ts.isSatisfiesExpression(expression) ||
    ts.isNonNullExpression(expression)
  ) {
    return spelledOutKeys(expression.expression);
  }
  if (ts.isConditionalExpression(expression)) {
    const whenTrue = spelledOutKeys(expression.whenTrue);
    const whenFalse = spelledOutKeys(expression.whenFalse);
    return whenTrue && whenFalse ? [...whenTrue, ...whenFalse] : undefined;
  }
  return undefined;
}

/** The string literals of an array or object literal; undefined if any is not one. */
function literalStrings(expression) {
  if (
    ts.isAsExpression(expression) ||
    ts.isSatisfiesExpression(expression) ||
    ts.isParenthesizedExpression(expression)
  ) {
    return literalStrings(expression.expression);
  }
  const values = ts.isArrayLiteralExpression(expression)
    ? [...expression.elements]
    : ts.isObjectLiteralExpression(expression)
      ? expression.properties.map((property) =>
          ts.isPropertyAssignment(property) ? property.initializer : property
        )
      : undefined;
  if (!values) return undefined;
  const keys = values.map((value) => spelledOutKeys(value));
  return keys.every((key) => key?.length === 1) ? keys.flat() : undefined;
}

/** key -> the first place it is used */
const used = new Map();
/** run-time keys that DYNAMIC_CALLS does not declare */
const undeclared = [];
/** the DYNAMIC_CALLS entries that matched a call */
const matched = new Set();
/** `keysIn` constants that are not literal strings only */
const unreadable = [];

for (const path of sourceFiles(SRC)) {
  const file = relative(ROOT, path).split(sep).join("/");
  const source = ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );

  const visit = (node) => {
    // const FORM_MESSAGE_KEYS = [...] and the like (see `keysIn`)
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer
    ) {
      const calls = DYNAMIC_CALLS.filter(
        (call) => call.keysIn === node.name.text
      );
      if (calls.length > 0) {
        const { line } = source.getLineAndCharacterOfPosition(
          node.getStart(source)
        );
        const where = `${file}:${line + 1}`;
        const keys = literalStrings(node.initializer);
        if (!keys) unreadable.push(`${where}  ${node.name.text}`);
        for (const key of keys ?? []) {
          if (!used.has(key)) used.set(key, where);
        }
      }
    }

    const expression = keyExpression(node);
    if (expression) {
      const { line } = source.getLineAndCharacterOfPosition(
        node.getStart(source)
      );
      const where = `${file}:${line + 1}`;
      const keys = spelledOutKeys(expression);
      if (keys) {
        for (const key of keys) {
          if (!used.has(key)) used.set(key, where);
        }
      } else {
        const argument = expression.getText(source).replace(/\s+/g, " ");
        const declared = DYNAMIC_CALLS.find(
          (call) => call.file === file && call.argument === argument
        );
        if (declared) matched.add(declared);
        else undeclared.push(`${where}  ${argument}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

for (const call of DYNAMIC_CALLS) {
  for (const key of call.keys) {
    if (!used.has(key)) used.set(key, `DYNAMIC_CALLS, ${call.file}`);
  }
}

const locale = JSON.parse(readFileSync(LOCALE, "utf8"));
const translated = (key) =>
  key in locale ||
  PLURAL_SUFFIXES.some((suffix) => `${key}_${suffix}` in locale);

const missing = [...used]
  .filter(([key]) => !translated(key))
  .sort(([a], [b]) => a.localeCompare(b));
const stale = DYNAMIC_CALLS.filter((call) => !matched.has(call));
const localeName = relative(ROOT, LOCALE);

const problems = [
  [
    `${missing.length} of ${used.size} keys are missing from ${localeName}`,
    missing.map(([key, where]) => `${key}  (${where})`),
  ],
  [
    `${undeclared.length} run-time keys are not declared in DYNAMIC_CALLS (scripts/check-i18n.mjs)`,
    undeclared,
  ],
  [
    `${stale.length} DYNAMIC_CALLS entries match no call in src`,
    stale.map((call) => `${call.file}  ${call.argument}`),
  ],
  [
    `${unreadable.length} key constants hold something other than string literals`,
    unreadable,
  ],
].filter(([, lines]) => lines.length > 0);

if (problems.length > 0) {
  for (const [summary, lines] of problems) {
    console.error(`check-i18n: ${summary}`);
    for (const line of lines) console.error(`  ${line}`);
  }
  process.exit(1);
}

console.log(`check-i18n: all ${used.size} keys are in ${localeName}`);
