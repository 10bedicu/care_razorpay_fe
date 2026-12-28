import assert from "node:assert/strict";
import { test } from "node:test";

import { createElement as h, isValidElement, type ReactElement } from "react";

import { splitSubmit, type CollectSheetParts } from "./sheetTree.ts";

type Props = Record<string, unknown>;

const propsOf = (node: unknown) => (node as ReactElement).props as Props;
const childrenOf = (node: unknown) => propsOf(node).children as unknown[];

const formApi = {
  getValues: () => ({ note: "a note" }),
  trigger: async () => true,
};

// the shape of care_fe's sheet: header, then a form provider around the form
const sheetWith = (
  body: ReactElement,
  root: Props = { open: true, onOpenChange: () => {} },
) => h("sheet", root, h("content", null, h("header", null, "Collect"), body));

const footer = (...buttons: ReactElement[]) =>
  h("footer", null, h("div", { className: "row" }, ...buttons));

const cancel = h("button", { type: "button" }, "Cancel");
const submit = h("button", { type: "submit", disabled: false }, "Record");

test("the submit button is replaced where it stands", () => {
  const closes: unknown[] = [];
  const sheet = sheetWith(
    h("provider", formApi, h("form", null, h("body"), footer(cancel, submit))),
    { open: true, onOpenChange: (open: boolean) => closes.push(open) },
  );
  let parts: CollectSheetParts | undefined;

  const result = splitSubmit(sheet, (found) => {
    parts = found;
    return h("split", null, found.submit, "menu");
  });

  assert.ok(isValidElement(result));
  assert.notEqual(result, sheet);
  const [header, provider] = childrenOf(propsOf(result).children);
  const [body, foot] = childrenOf(propsOf(provider).children);
  const [first, second] = childrenOf(propsOf(foot).children);
  assert.equal(first, cancel);
  assert.equal((second as ReactElement).type, "split");
  assert.equal(childrenOf(second)[0], submit);

  // what was not on the way to the button is the element it was
  const [oldHeader, oldProvider] = childrenOf(propsOf(sheet).children);
  assert.equal(header, oldHeader);
  assert.equal(body, childrenOf(propsOf(oldProvider).children)[0]);

  assert.equal(parts?.submit, submit);
  assert.deepEqual(parts?.form.getValues(), { note: "a note" });
  parts?.close();
  assert.deepEqual(closes, [false]);
});

test("only the first submit button is replaced", () => {
  const other = h("button", { type: "submit" }, "Other");
  const sheet = sheetWith(
    h("provider", formApi, h("form", null, footer(submit, other))),
  );
  let calls = 0;
  const result = splitSubmit(sheet, () => {
    calls += 1;
    return h("split");
  });
  assert.equal(calls, 1);
  const provider = childrenOf(propsOf(result).children)[1];
  const row = propsOf(propsOf(propsOf(provider).children).children).children;
  assert.equal(childrenOf(row)[1], other);
});

test("a tree of another shape comes back as it was", () => {
  const never = () => assert.fail("nothing to replace");

  // the sheet's success view: no form, no submit button
  const success = sheetWith(h("success", null, h("button", null, "Done")));
  assert.equal(splitSubmit(success, never), success);

  // a submit button with no form provider above it
  const bare = sheetWith(h("form", null, footer(cancel, submit)));
  assert.equal(splitSubmit(bare, never), bare);

  // a root that cannot be closed
  const fixed = sheetWith(
    h("provider", formApi, h("form", null, footer(cancel, submit))),
    { open: true },
  );
  assert.equal(splitSubmit(fixed, never), fixed);

  for (const node of [null, undefined, "text", 5, false]) {
    assert.equal(splitSubmit(node, never), node);
  }
});

test("render props and keyed lists are left alone", () => {
  const items = ["a", "b"].map((key) => h("item", { key }, key));
  const field = h("field", { children: () => submit });
  const sheet = sheetWith(
    h(
      "provider",
      formApi,
      h("form", null, h("list", null, items), field, footer(cancel, submit)),
    ),
  );
  const result = splitSubmit(sheet, () => h("split"));
  const provider = childrenOf(propsOf(result).children)[1];
  const [list, sameField, foot] = childrenOf(propsOf(provider).children);
  assert.equal(propsOf(list).children, items);
  assert.equal(sameField, field);
  assert.equal(
    (childrenOf(propsOf(foot).children)[1] as ReactElement).type,
    "split",
  );
});
