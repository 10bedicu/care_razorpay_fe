/*
 * A query's last failure, kept while it is retried. React-query clears the
 * error of a query that has no data as soon as it refetches it, so an alert
 * with a Retry button would be swapped for a loading state mid-retry and the
 * focus of the button just pressed would drop to the page.
 *
 * Imports are relative `.ts` paths so `node --test` can load this module.
 */

/**
 * What to keep after this render, from what was kept, the query's current
 * error, and whether it has answered (`settled`, which clears the kept one).
 */
export function nextRetainedError(
  kept: unknown,
  error: unknown,
  settled: boolean,
): unknown {
  if (error !== null && error !== undefined) return error;
  return settled ? null : kept;
}
