import type { RecordAs, RecordAsDetails } from "./record_as.ts";

export type QRCodeStatus = "active" | "closed";

/** Razorpay's QR code as the plug passes it on; amounts in rupees. */
export type QRCode = {
  id: string;
  image_url: string;
  close_by?: string | null;
  created_at: string;
  /** `null` when the payer chooses the amount. */
  payment_amount: number | null;
  payments_amount_received: number;
  payments_count_received: number;
  status: QRCodeStatus;
};

/** What CARE knows about a QR code, independent of the gateway. */
export type QRCodeRecord = {
  id: string;
  invoice_id: string;
  qr_id: string;
  image_url: string;
  amount: string | null;
  usage: string;
  close_by: string | null;
  status: QRCodeStatus;
  amount_received: string;
  payments_count: number;
  needs_review: boolean;
  review_reason: string;
  created_date: string;
  modified_date: string;
  /** How CARE records what is paid, when that was asked for (RecordAsDetails). */
  record_as?: RecordAsDetails | null;
};

export type RefreshQRCodeResponse = {
  qr_code: QRCodeRecord;
  gateway: QRCode | null;
  gateway_checked: boolean;
};

/** One shape for the sheet, whether the data came from CARE or Razorpay. */
export type QRCodeView = {
  /** Razorpay's id of the QR code. */
  id: string;
  image_url: string;
  close_by?: string | null;
  /** `null` when the payer chooses the amount. */
  payment_amount: number | null;
  payments_amount_received: number;
  payments_count_received: number;
  status: QRCodeStatus;
  needs_review?: boolean;
  review_reason?: string;
};

export const qrCodeViewFromGateway = (
  qrCode: QRCode,
  record?: QRCodeRecord
): QRCodeView => ({
  id: qrCode.id,
  image_url: qrCode.image_url,
  close_by: qrCode.close_by,
  payment_amount: qrCode.payment_amount ?? null,
  payments_amount_received: qrCode.payments_amount_received ?? 0,
  payments_count_received: qrCode.payments_count_received ?? 0,
  status: qrCode.status,
  needs_review: record?.needs_review,
  review_reason: record?.review_reason,
});

export const qrCodeViewFromRecord = (record: QRCodeRecord): QRCodeView => ({
  id: record.qr_id,
  image_url: record.image_url,
  close_by: record.close_by,
  payment_amount: record.amount === null ? null : Number(record.amount),
  payments_amount_received: Number(record.amount_received),
  payments_count_received: record.payments_count,
  status: record.status,
  needs_review: record.needs_review,
  review_reason: record.review_reason,
});

/** Razorpay's answer when it gave one, with CARE's review flags. */
export const qrCodeViewFromRefresh = ({
  qr_code,
  gateway,
}: RefreshQRCodeResponse): QRCodeView =>
  gateway
    ? qrCodeViewFromGateway(gateway, qr_code)
    : qrCodeViewFromRecord(qr_code);

export const QR_CODE_USAGE = ["single_use", "multiple_use"] as const;

export type QRCodeUsage = (typeof QR_CODE_USAGE)[number];

export type CreateQRCodeBody = {
  invoice_id: string;
  usage: QRCodeUsage;
  is_amount_fixed: boolean;
  closes_at?: string | null;
  /** How CARE records the payment; a QR code returned again takes the new one. */
  record_as?: RecordAs;
};

/**
 * The QR code the plugin makes: one payment of the invoice's whole amount due
 * (single use, fixed amount), closing at `closesAt` if given, and recorded
 * as `recordAs` says when the host's Collect payment form was filled for it.
 */
export const qrCodeBody = (
  invoiceId: string,
  closesAt?: Date,
  recordAs?: RecordAs
): CreateQRCodeBody => ({
  invoice_id: invoiceId,
  usage: "single_use",
  is_amount_fixed: true,
  closes_at: closesAt?.toISOString(),
  ...(recordAs ? { record_as: recordAs } : {}),
});
