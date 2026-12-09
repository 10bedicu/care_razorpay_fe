import { useEffect, useRef, useState } from "react";

import { refocusIfLost } from "@/lib/focus";
import { nextRetainedError } from "@/lib/retainedError";

/**
 * A query's failure, kept while it is retried (see `nextRetainedError`), so
 * an alert and its Retry button stay mounted, and focused, until the query
 * answers or fails again. `settled`: the query has answered.
 */
export function useRetainedError(error: unknown, settled: boolean): unknown {
  const [kept, setKept] = useState<unknown>(null);
  const next = nextRetainedError(kept, error, settled);
  if (next !== kept) setKept(next);
  return next;
}

/**
 * Once a kept failure clears, its alert and Retry button give way to what
 * loaded: focus that fell to the page with them moves to the element this
 * ref is on (give it `tabIndex={-1}`). Focus anywhere else stays.
 */
export function useFocusAfterRecovery<T extends HTMLElement>(fault: unknown) {
  const ref = useRef<T>(null);
  const failed = useRef(false);
  useEffect(() => {
    if (fault !== null) {
      failed.current = true;
    } else if (failed.current) {
      failed.current = false;
      refocusIfLost(ref.current);
    }
  }, [fault]);
  return ref;
}
