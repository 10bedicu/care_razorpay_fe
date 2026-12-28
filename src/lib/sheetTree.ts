/*
 * Finds the Record payment button in the element tree of the host's Collect
 * payment sheet (care_fe PaymentReconciliationSheet), so a menu button can be
 * put beside it. The host has no slot there. Its sheet is one component whose
 * footer is written in its own JSX, so the elements it returns hold that
 * button, the form API it gives its form provider, and its own close.
 *
 * A tree of any other shape comes back as it was: the host's sheet then shows
 * without the menu.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";

/** The part of react-hook-form's API the host's sheet gives its form provider. */
export type HostForm = {
  getValues: () => unknown;
  /** Runs the form's own checks on the named fields and shows what they find. */
  trigger: (names?: string[]) => Promise<boolean>;
};

export type CollectSheetParts = {
  /** The Record payment button, as the sheet rendered it. */
  submit: ReactElement;
  form: HostForm;
  /** The sheet's own close: it clears its form, then tells the page. */
  close: () => void;
};

type Props = Record<string, unknown>;

const propsOf = (element: ReactElement) => element.props as Props;

const isHostForm = (props: Props): props is Props & HostForm =>
  typeof props.getValues === "function" && typeof props.trigger === "function";

/**
 * `sheet` with its first submit button replaced by what `render` returns for
 * it. The button must sit under the form provider, and the sheet's root must
 * take `onOpenChange`; otherwise `sheet` itself is returned.
 */
export function splitSubmit(
  sheet: ReactNode,
  render: (parts: CollectSheetParts) => ReactNode,
): ReactNode {
  if (!isValidElement(sheet)) return sheet;
  const { onOpenChange } = propsOf(sheet);
  if (typeof onOpenChange !== "function") return sheet;
  const close = () => void onOpenChange(false);

  let found = false;

  const visit = (node: ReactNode, form: HostForm | null): ReactNode => {
    if (found) return node;
    if (Array.isArray(node)) {
      let changed = false;
      const next = node.map((child: ReactNode) => {
        const visited = visit(child, form);
        if (visited !== child) changed = true;
        return visited;
      });
      return changed ? next : node;
    }
    if (!isValidElement(node)) return node;

    const props = propsOf(node);
    if (form && props.type === "submit") {
      found = true;
      return render({ submit: node, form, close });
    }

    const { children } = props;
    if (children === undefined || children === null) return node;
    // a render prop's elements do not exist yet
    if (typeof children === "function") return node;

    const visited = visit(
      children as ReactNode,
      isHostForm(props) ? props : form,
    );
    if (visited === children) return node;
    // as arguments, so children that had no keys still need none
    return Array.isArray(visited)
      ? cloneElement(node, undefined, ...(visited as ReactNode[]))
      : cloneElement(node, undefined, visited);
  };

  return visit(sheet, null);
}
