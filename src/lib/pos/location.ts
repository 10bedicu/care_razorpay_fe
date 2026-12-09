/*
 * Locations as the terminal dialog shows them. The terminal API renders a
 * location as `{id, name, parent_name}`; the host's location list as its own
 * record with `parent: {}` for a root. Both go through `posLocationLabel`, so
 * a terminal's current location reads the same as the options.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */
import type { HostLocation, PosLocation } from "../../types/pos.ts";

/** A host location in the terminal API's shape. */
export function toPosLocation(
  location: Pick<HostLocation, "id" | "name" | "parent">
): PosLocation {
  const parent = location.parent?.name?.trim();
  return { id: location.id, name: location.name, parent_name: parent || null };
}

/** "Parent › Name", or the name alone for a root location. */
export function posLocationLabel(location: PosLocation): string {
  return location.parent_name
    ? `${location.parent_name} › ${location.name}`
    : location.name;
}

/**
 * The options of the location select: the listed locations, plus `current`
 * (the terminal's location) first when the list lacks it, for example when
 * the user may not list it or it is past the first page.
 */
export function withCurrentLocation(
  options: readonly PosLocation[],
  current: PosLocation | null | undefined
): PosLocation[] {
  if (!current || options.some((option) => option.id === current.id)) {
    return [...options];
  }
  return [current, ...options];
}
