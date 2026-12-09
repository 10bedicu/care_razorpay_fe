import type * as React from "react";

/**
 * Keeps key presses inside a plugin overlay away from the host menu it was
 * opened from.
 *
 * The plugin's rows render inside the host's dropdown menus, so the overlays
 * they open are React children of the menu popup. React bubbles key events
 * along that tree, through the portal, and the menu's typeahead swallows the
 * printable ones: text inputs in the overlay could not be typed into.
 *
 * Put it on the overlay's `Popup`, after `{...props}`. The caller's handler
 * runs first, and Base UI's own handlers are merged onto the same element, so
 * Escape still closes the overlay.
 */
export const stopKeyDownPropagation =
  <E extends React.KeyboardEvent>(onKeyDown?: (event: E) => void) =>
  (event: E) => {
    onKeyDown?.(event);
    event.stopPropagation();
  };
