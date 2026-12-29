/*
 * This plug's override of a host component next to another plug's override of
 * the same one (care_fe lib/override).
 *
 * A host that chains overrides renders them one inside the other, the highest
 * priority outermost: the `__base` it gives an override is then a link that
 * renders the next plug's override, and only the last one gets the host's own
 * component. An older host renders one override alone, the first of the
 * highest priority, and gives it the host's own component.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import type { ComponentType } from "react";

/** What the host puts on `window.__careOverrides` (care_fe lib/override/bridge). */
export type HostOverrides = { chaining?: boolean };

type Host = { __careOverrides?: HostOverrides } | null | undefined;

/**
 * The priority for an override that adds to the host's component, where
 * another plug may replace that component at the default priority (0).
 *
 * Above it on a host that chains overrides: the other plug's component is
 * then rendered under this one. On a host that does not, a higher priority
 * would leave the other plug's component unrendered, so there it stays at
 * the default and the host renders whichever was registered first.
 */
export const overridePriority = (host: Host) =>
  host?.__careOverrides?.chaining === true ? 10 : 0;

/** What the host marks a link in its chain with (care_fe lib/override/register). */
type ChainLink<P> = {
  __override_component__?: ComponentType<P>;
  __base_component__?: ComponentType<P>;
};

export type Below<P> = {
  /** The component that renders what is under this plug's override. */
  component: ComponentType<P>;
  /** The `__base` to give it: set when it is another plug's override. */
  base?: ComponentType<P>;
};

/**
 * What a `__base` renders. The host's own component is that component; a link
 * in the host's chain is the other plug's override with a `__base` of its
 * own. Rendering `component` with `base` is the same as rendering `Base`.
 */
export function below<P>(Base: ComponentType<P>): Below<P> {
  const { __override_component__: component, __base_component__: base } =
    Base as ChainLink<P>;
  if (!component || !base) return { component: Base };
  return { component, base };
}

const keys = new WeakMap<object, number>();
let lastKey = 0;

/**
 * A React key for a component, the same each time it is asked for. For a
 * component called as a function inside another: its hooks are that other
 * component's, and a different one must not inherit them.
 */
export function componentKey(component: object): number {
  let key = keys.get(component);
  if (key === undefined) {
    key = ++lastKey;
    keys.set(component, key);
  }
  return key;
}
