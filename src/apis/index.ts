import {
  CreatePaymentLinkBody,
  PaymentLink,
  PaymentRecord,
  RefreshPaymentLinkResponse,
} from "@/types/payment_link";
import {
  CreateQRCodeBody,
  QRCode,
  QRCodeRecord,
  RefreshQRCodeResponse,
} from "@/types/qr-code";
import {
  CreateRazorpayAccountBody,
  RazorpayAccount,
  UpdateRazorpayAccountBody,
} from "@/types/razorpay_account";
import {
  HostLocation,
  HostLocationList,
  HostLocationListParams,
  PosConfig,
  PosConfigUpdate,
  PosPayment,
  PosPaymentCreate,
  PosPaymentList,
  PosTerminal,
  PosTerminalCreate,
  PosTerminalList,
  PosTerminalUpdate,
} from "@/types/pos";

import { request, requestRaw } from "@/apis/request";

/**
 * What a read accepts from react-query's `queryFn` context. Passing `signal`
 * lets react-query abort the request when nothing observes the query any
 * more, which includes StrictMode's simulated unmount (a second request in
 * development); worth it for searches, not for one-off reads.
 */
type ReadOptions = { signal?: AbortSignal };

const POS_TERMINALS_PATH = "/api/care_razorpay/pos_terminal/";
const POS_PAYMENTS_PATH = "/api/care_razorpay/pos_payment/";
const posConfigPath = (facilityId: string) =>
  `/api/care_razorpay/pos_config/${facilityId}/`;

/** The keys of `data` that are listed and not `undefined`; `null` is kept. */
const pick = <T extends object, K extends keyof T>(data: T, keys: K[]) =>
  Object.fromEntries(
    keys.filter((key) => data[key] !== undefined).map((key) => [key, data[key]])
  ) as Pick<T, K>;

export const apis = {
  /*
   * Razorpay POS. A refusal throws an APIError whose `data` is the
   * `{code, detail, field?, payment?}` body: read it with `describePosError`
   * (lib/pos/errors.ts); `errorCode` gives the code. Bodies are built from the
   * keys the server accepts only, since it refuses any other key.
   */
  pos: {
    config: {
      /** Whether POS is set up at the facility, and what the user may do with it. */
      get: async (facilityId: string, options: ReadOptions = {}) => {
        return await request<PosConfig>(posConfigPath(facilityId), options);
      },
      /**
       * Sets the facility's own credentials (superusers). A blank `api_key`
       * is left out, which keeps the stored key; `org_code` is always sent,
       * since leaving it out clears it. 409 `pos_payments_in_flight` while a
       * payment is in progress.
       */
      put: async (facilityId: string, data: PosConfigUpdate) => {
        const body: PosConfigUpdate = {
          username: data.username,
          org_code: data.org_code ?? "",
        };
        if (data.api_key?.trim()) body.api_key = data.api_key;
        return await request<PosConfig>(posConfigPath(facilityId), {
          method: "PUT",
          body: JSON.stringify(body),
        });
      },
      /** Removes the facility's own credentials (superusers); 204 even when there are none. */
      delete: async (facilityId: string) => {
        await request<unknown>(posConfigPath(facilityId), {
          method: "DELETE",
        });
      },
    },
    terminals: {
      /** Active terminals for those who collect; all, with serials, for those who manage. */
      list: async (facilityId: string, options: ReadOptions = {}) => {
        const query = new URLSearchParams({ facility: facilityId });
        return await request<PosTerminalList>(
          `${POS_TERMINALS_PATH}?${query.toString()}`,
          options
        );
      },
      create: async (data: PosTerminalCreate) => {
        return await request<PosTerminal>(POS_TERMINALS_PATH, {
          method: "POST",
          body: JSON.stringify(
            pick(data, [
              "facility",
              "name",
              "terminal_type",
              "serial_number",
              "account_label",
              "location",
              "is_active",
            ])
          ),
        });
      },
      /** Changes only the keys given; `location: null` clears it. */
      update: async (terminalId: string, data: PosTerminalUpdate) => {
        return await request<PosTerminal>(
          `${POS_TERMINALS_PATH}${terminalId}/`,
          {
            method: "PATCH",
            body: JSON.stringify(
              pick(data, ["name", "account_label", "location", "is_active"])
            ),
          }
        );
      },
      /** A soft delete; 409 `terminal_busy` while a payment holds it. */
      remove: async (terminalId: string) => {
        await request<unknown>(`${POS_TERMINALS_PATH}${terminalId}/`, {
          method: "DELETE",
        });
      },
    },
    payments: {
      /**
       * Pushes the amount to the terminal: 201 with the record (`pushed`, or
       * `unknown` when the push may have landed). A refusal may carry the
       * blocking or failed payment.
       */
      create: async (data: PosPaymentCreate) => {
        return await request<PosPayment>(POS_PAYMENTS_PATH, {
          method: "POST",
          body: JSON.stringify(
            pick(data, ["invoice", "terminal", "amount", "mode", "record_as"])
          ),
        });
      },
      /**
       * The invoice's latest payments (newest first, `limit` 1-50, default
       * 5), what a new one would ask for, the one in progress and why none
       * can start.
       */
      list: async (
        invoiceId: string,
        limit?: number,
        options: ReadOptions = {}
      ) => {
        const query = new URLSearchParams({ invoice: invoiceId });
        if (limit !== undefined) query.set("limit", String(limit));
        return await request<PosPaymentList>(
          `${POS_PAYMENTS_PATH}?${query.toString()}`,
          options
        );
      },
      /** The payment as CARE last knew it; never asks the vendor. Poll `refresh` instead. */
      retrieve: async (paymentId: string, options: ReadOptions = {}) => {
        return await request<PosPayment>(
          `${POS_PAYMENTS_PATH}${paymentId}/`,
          options
        );
      },
      /**
       * Brings the payment up to date: asks the vendor when a check is due
       * (at most every 5 s), records a payment that was made, cancels one
       * that waited too long. The polling call.
       */
      refresh: async (paymentId: string) => {
        return await request<PosPayment>(
          `${POS_PAYMENTS_PATH}${paymentId}/refresh/`,
          { method: "POST" }
        );
      },
      /**
       * Asks for the request to be withdrawn from the terminal; idempotent.
       * Only a later refresh closes it, so a customer who already paid ends
       * as `paid`. 409 `push_in_progress` while it is still being sent.
       */
      cancel: async (paymentId: string) => {
        return await request<PosPayment>(
          `${POS_PAYMENTS_PATH}${paymentId}/cancel/`,
          { method: "POST" }
        );
      },
    },
  },
  /** The host's own API. */
  locations: {
    /**
     * The facility's locations the user may list (all for superusers), by
     * `sort_index`. Active ones by default; at most 200 a page, so compare
     * `count` with `results.length` and search by `name` past that.
     */
    list: async (
      facilityId: string,
      params: HostLocationListParams = {},
      options: ReadOptions = {}
    ) => {
      const query = new URLSearchParams({
        status: params.status ?? "active",
        ordering: "sort_index",
        limit: String(params.limit ?? 200),
      });
      if (params.name?.trim()) query.set("name", params.name.trim());
      if (params.mode) query.set("mode", params.mode);
      if (params.offset) query.set("offset", String(params.offset));
      return await request<HostLocationList>(
        `/api/v1/facility/${facilityId}/location/?${query.toString()}`,
        options
      );
    },
    /** One location, for its name. */
    get: async (facilityId: string, locationId: string) => {
      return await request<HostLocation>(
        `/api/v1/facility/${facilityId}/location/${locationId}/`
      );
    },
  },
  razorpay_accounts: {
    get: async (facilityId: string) => {
      return await request<RazorpayAccount>(
        `/api/care_razorpay/razorpay_account/${facilityId}/`
      );
    },
    create: async (data: CreateRazorpayAccountBody) => {
      return await request<RazorpayAccount>(
        "/api/care_razorpay/razorpay_account/",
        {
          method: "POST",
          body: JSON.stringify(data),
        }
      );
    },
    update: async (facilityId: string, data: UpdateRazorpayAccountBody) => {
      return await request<RazorpayAccount>(
        `/api/care_razorpay/razorpay_account/${facilityId}/`,
        {
          method: "PATCH",
          body: JSON.stringify(data),
        }
      );
    },
  },
  payment_links: {
    get: async (id: string) => {
      return await request<PaymentLink>(
        `/api/care_razorpay/payment_link/${id}/`
      );
    },
    /** Links CARE created for the invoice, newest first, as CARE last knew them. */
    list: async (invoiceId: string, status?: string) => {
      const query = new URLSearchParams({ invoice: invoiceId });
      if (status) query.set("status", status);
      return await request<{ count: number; results: PaymentRecord[] }>(
        `/api/care_razorpay/payment_link/?${query.toString()}`
      );
    },
    /** 201 for a new link; 200 when the invoice's unpaid link for the same amount is returned. */
    create: async (data: CreatePaymentLinkBody) => {
      return await requestRaw<PaymentLink>("/api/care_razorpay/payment_link/", {
        method: "POST",
        body: JSON.stringify(data),
      });
    },
    /** Asks Razorpay for the link's state and settles it in CARE if paid. */
    refresh: async (id: string) => {
      return await request<RefreshPaymentLinkResponse>(
        `/api/care_razorpay/payment_link/${id}/refresh/`,
        { method: "POST" }
      );
    },
  },
  qr_codes: {
    get: async (id: string) => {
      return await request<QRCode>(`/api/care_razorpay/qr_code/${id}/`);
    },
    list: async (invoiceId: string, status?: string) => {
      const query = new URLSearchParams({ invoice: invoiceId });
      if (status) query.set("status", status);
      return await request<{ count: number; results: QRCodeRecord[] }>(
        `/api/care_razorpay/qr_code/?${query.toString()}`
      );
    },
    /**
     * 201 for a new QR code; 200 for the invoice's QR code of the same amount,
     * which may be closed with a payment the request just recorded.
     */
    create: async (data: CreateQRCodeBody) => {
      return await requestRaw<QRCode>("/api/care_razorpay/qr_code/", {
        method: "POST",
        body: JSON.stringify(data),
      });
    },
    /** Asks Razorpay for the QR code's payments and records any CARE missed. */
    refresh: async (id: string) => {
      return await request<RefreshQRCodeResponse>(
        `/api/care_razorpay/qr_code/${id}/refresh/`,
        { method: "POST" }
      );
    },
  },
};
