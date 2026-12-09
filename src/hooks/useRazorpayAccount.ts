import { useQuery } from "@tanstack/react-query";

import { apis } from "@/apis";
import { APIError } from "@/apis/request";
import { RazorpayAccount } from "@/types/razorpay_account";

export const razorpayAccountQueryKey = (facilityId: string) => [
  "razorpayAccount",
  facilityId,
];

/**
 * The facility's Razorpay account; `null` when none is linked, which the
 * backend reports as a 404.
 */
export function useRazorpayAccount(
  facilityId: string,
  { enabled = true }: { enabled?: boolean } = {}
) {
  return useQuery<RazorpayAccount | null, APIError>({
    queryKey: razorpayAccountQueryKey(facilityId),
    queryFn: async () => {
      try {
        return await apis.razorpay_accounts.get(facilityId);
      } catch (error) {
        if (error instanceof APIError && error.status === 404) {
          return null;
        }
        throw error;
      }
    },
    enabled: enabled && !!facilityId,
    retry: false,
  });
}
