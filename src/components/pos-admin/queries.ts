import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { posQueryKeys } from "@/lib/queryKeys";
import { HostLocationList, PosTerminalList } from "@/types/pos";

/**
 * The facility's terminals: all of them, with serials and account labels,
 * for those who manage terminals. Not retried: the section offers Retry. No
 * abort signal, so StrictMode's simulated unmount does not send it twice.
 */
export function usePosTerminals(facilityId: string) {
  return useQuery<PosTerminalList, APIError>({
    queryKey: posQueryKeys.terminals(facilityId),
    queryFn: () => apis.pos.terminals.list(facilityId),
    networkMode: "always",
    retry: false,
  });
}

/**
 * The host's locations the user may list, by name when searching. Only a
 * search passes the abort signal: a stale search is worth cancelling, the
 * first page is not worth sending twice.
 */
export function usePosLocations(facilityId: string, name: string) {
  const params = name ? { name } : {};
  return useQuery<HostLocationList, APIError>({
    queryKey: posQueryKeys.locations(facilityId, params),
    // reading `signal` tells react-query it may abort, so read it only for a search
    queryFn: (context) =>
      apis.locations.list(
        facilityId,
        params,
        name ? { signal: context.signal } : {}
      ),
    networkMode: "always",
    retry: false,
    staleTime: 60_000,
  });
}

/**
 * Re-reads what a terminal change affects: the list, and the config's count
 * of active terminals (which the invoice's collect row reads).
 */
export function useRefreshPosAdmin(facilityId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: posQueryKeys.terminals(facilityId),
        }),
        queryClient.invalidateQueries({
          queryKey: posQueryKeys.config(facilityId),
        }),
      ]),
    [queryClient, facilityId]
  );
}

/**
 * A Retry the user started: `retrying` is true from the click until the
 * refetch settles, so its button spins for that and for nothing else.
 */
export function useUserRetry(refetch: () => Promise<unknown>) {
  const [retrying, setRetrying] = useState(false);
  const retry = useCallback(() => {
    setRetrying(true);
    void refetch().finally(() => setRetrying(false));
  }, [refetch]);
  return { retrying, retry };
}

/** `value`, once it has stopped changing for `delayMs`. */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}
