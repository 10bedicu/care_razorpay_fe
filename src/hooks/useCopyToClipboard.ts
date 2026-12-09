import { useCallback, useEffect, useRef, useState } from "react";

export type CopyState = "idle" | "copied" | "failed";

/**
 * Copies text and reports the outcome for inline feedback ("Copied" next to
 * the button). It never toasts: a toast click closes the host menu that the
 * plugin sheets live in. "copied" returns to "idle" after `resetAfterMs`;
 * "failed" stays until the next attempt.
 *
 * Copying needs a secure context (https or localhost); where the browser
 * refuses, the state is "failed" and the caller should let the user select
 * the text instead.
 */
export function useCopyToClipboard(resetAfterMs = 2000) {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = useCallback(
    async (text: string) => {
      clearTimeout(timer.current);
      let copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        // no clipboard API, or permission refused
      }
      setState(copied ? "copied" : "failed");
      if (copied) {
        timer.current = setTimeout(() => setState("idle"), resetAfterMs);
      }
      return copied;
    },
    [resetAfterMs]
  );

  return {
    copy,
    state,
    copied: state === "copied",
    failed: state === "failed",
  };
}
