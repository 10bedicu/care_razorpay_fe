import { clsx, type ClassValue } from "clsx";
import { format, formatDistanceToNow, isValid } from "date-fns";
import { toast as _toast, type ExternalToast } from "sonner";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/*
 * sonner is shared with the host (vite.config.mts), so these toasts are shown
 * by the host's <Toaster>, at its position and in its style.
 */
export const toast = {
  error: (message: string, options?: ExternalToast) =>
    _toast.error(message, options),
  warning: (message: string, options?: ExternalToast) =>
    _toast.warning(message, options),
  success: (message: string, options?: ExternalToast) =>
    _toast.success(message, options),
  info: (message: string, options?: ExternalToast) =>
    _toast.info(message, options),
  loading: (message: string, options?: ExternalToast) =>
    _toast.loading(message, options),
  dismiss: (id?: string | number) => _toast.dismiss(id),
};

export const formatDate = (date?: string | Date, relative?: boolean) => {
  if (!date) {
    return "NA";
  }

  const parsed = new Date(date);
  if (!isValid(parsed)) {
    return "NA";
  }

  if (relative) {
    return formatDistanceToNow(parsed, { addSuffix: true });
  }

  return format(parsed, "dd MMM yyyy hh:mm a");
};

/**
 * A phone number as it was typed, in the E.164 form the API takes. Spaces,
 * hyphens and brackets are dropped, and a ten-digit Indian mobile number, with
 * or without the leading 0, gets +91: Razorpay collects in India. Anything
 * else is left for validation to judge.
 */
export const normalisePhoneNumber = (value: string) => {
  const compact = value.replace(/[\s()-]/g, "");
  const national = /^0?([6-9]\d{9})$/.exec(compact);
  return national ? `+91${national[1]}` : compact;
};
