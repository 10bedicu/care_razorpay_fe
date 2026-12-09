/**
 * Focuses `target` when focus has fallen out of every control: onto the
 * page body, or onto the sheet's popup itself, which is where it lands when
 * the focused control is removed (a row gone after a late success or a
 * re-read list). Focus anywhere else, such as another dialog or a field, is
 * the user's and stays where it is.
 */
export function refocusIfLost(target: HTMLElement | null | undefined) {
  if (!target?.isConnected) return;
  const active = document.activeElement;
  const lost =
    !active ||
    active === document.body ||
    (active instanceof HTMLElement &&
      active.getAttribute("data-slot") === "sheet-content");
  if (lost) target.focus();
}
