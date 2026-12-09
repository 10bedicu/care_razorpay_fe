import { useQuery } from "@tanstack/react-query";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { posQueryKeys } from "@/lib/queryKeys";
import { PosConfig } from "@/types/pos";

/** The config's query key; it holds the facility id only. */
export const posConfigQueryKey = (facilityId: string) =>
  posQueryKeys.config(facilityId);

/**
 * The facility's POS setup and what the user may do with it. Fails with 403
 * without billing or facility rights, and with 404 when the backend plug
 * predates POS; it is not retried. Read it with `posAccess(query)`
 * (lib/pos/config.ts), which hides POS for those two and offers Retry for
 * any other failure.
 */
export function usePosConfig(
  facilityId: string,
  { enabled = true }: { enabled?: boolean } = {}
) {
  return useQuery<PosConfig, APIError>({
    queryKey: posConfigQueryKey(facilityId),
    // no abort signal: react-query would cancel and refetch on StrictMode's
    // simulated unmount, sending the request twice
    queryFn: () => apis.pos.config.get(facilityId),
    enabled: enabled && !!facilityId,
    retry: false,
  });
}
