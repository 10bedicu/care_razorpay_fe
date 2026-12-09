export type HostInvoiceStatus =
  | "draft"
  | "issued"
  | "balanced"
  | "cancelled"
  | "entered_in_error";

/**
 * The part of the host's invoice (care_fe `InvoiceRead`) this plugin reads.
 * Money is a decimal string, as CARE serialises it.
 */
export type HostInvoice = {
  id: string;
  /** Null or "" when the facility sets no invoice numbering. */
  number: string | null;
  status: HostInvoiceStatus;
  is_refund: boolean;
  total_gross: string;
  total_payments: string;
  total_credit_notes: string;
  payment_terms?: string | null;
  note?: string | null;
  account: {
    id: string;
    patient: {
      id: string;
      phone_number: string;
    };
  };
  charge_items: { id: string }[];
  payments?: { id: string }[];
};
