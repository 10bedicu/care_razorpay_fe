const CARE_ACCESS_TOKEN_LOCAL_STORAGE_KEY = "care_access_token";

export class APIError extends Error {
  message: string;
  data: unknown;
  status: number;

  constructor(message: string, data: unknown, status: number) {
    super(message);
    this.name = "AbortError"; // this is required to skip error toasts by the core app, all the necessary errors are handled by the plug
    this.message = message;
    this.data = data;
    this.status = status;
  }
}

// pydantic prefixes what a validator raises: "Value error, Amount is too high"
const withoutValidatorPrefix = (message: unknown) =>
  typeof message === "string" ? message.replace(/^Value error, /, "") : message;

// CARE answers with { errors: [{ type, msg }] }; DRF with { detail }, a list
// of messages, or { field: [messages] }
const readableMessage = (data: unknown): string => {
  if (typeof data === "string") {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map(readableMessage).filter(Boolean).join(" ");
  }

  if (!data || typeof data !== "object") {
    return "";
  }

  const { detail, message, msg, errors, non_field_errors, ...fields } =
    data as Record<string, unknown>;

  return (
    readableMessage(detail) ||
    readableMessage(message) ||
    readableMessage(withoutValidatorPrefix(msg)) ||
    readableMessage(errors) ||
    readableMessage(non_field_errors) ||
    Object.entries(fields)
      .map(([field, value]) => {
        const fieldMessage = readableMessage(value);
        return fieldMessage && `${field}: ${fieldMessage}`;
      })
      .filter(Boolean)
      .join(" ")
  );
};

/** The server's message for a failed request, else ``fallback``. */
export const errorMessage = (error: unknown, fallback: string) =>
  error instanceof APIError && error.message ? error.message : fallback;

/**
 * A code to branch on for a failed request: the plug's own ``code``, else the
 * ``type`` of the first error CARE reports, else one named after the status.
 */
export const errorCode = (error: unknown): string => {
  if (!(error instanceof APIError)) {
    return "generic";
  }

  // a network failure carries what fetch threw, not a response body
  if (error.status !== 0 && error.data && typeof error.data === "object") {
    const { code, errors } = error.data as {
      code?: unknown;
      errors?: unknown;
    };
    const type = Array.isArray(errors) ? errors[0]?.type : undefined;
    const named = code ?? type;
    if (typeof named === "string" && named) {
      return named;
    }
  }

  switch (error.status) {
    case 423:
      return "locked";
    case 403:
      return "forbidden";
    case 0:
      return "network";
    default:
      return "generic";
  }
};

export type FieldError = { field: string; message: string };

/**
 * The fields CARE refused in a request body, from the `loc` of each error it
 * reports (pydantic validation). Errors about the body as a whole have no
 * field and are left to `error.message`.
 */
export const fieldErrors = (error: unknown): FieldError[] => {
  if (!(error instanceof APIError) || error.status !== 400) {
    return [];
  }
  const { errors } = (error.data ?? {}) as { errors?: unknown };
  if (!Array.isArray(errors)) {
    return [];
  }
  return errors.flatMap((entry) => {
    const { loc, msg } = (entry ?? {}) as { loc?: unknown; msg?: unknown };
    const field = Array.isArray(loc) ? loc[0] : undefined;
    const message = withoutValidatorPrefix(msg);
    return typeof field === "string" && typeof message === "string" && message
      ? [{ field, message }]
      : [];
  });
};

/** `request`, with the response status: some creates answer 200 when they reuse a record. */
export async function requestRaw<Response>(
  path: string,
  options?: RequestInit
): Promise<{ data: Response; status: number }> {
  const url = `${window.__CORE_ENV__?.apiUrl || ""}${path}`;

  const defaultHeaders = {
    Authorization: `Bearer ${localStorage.getItem(
      CARE_ACCESS_TOKEN_LOCAL_STORAGE_KEY
    )}`,
    "Content-Type": "application/json",
  };

  const requestInit = {
    ...(options ?? {}),
    headers: {
      ...defaultHeaders,
      ...(options?.headers ?? {}),
    },
  };

  // the host toasts every error but an APIError, so a network failure is one too
  const response = await fetch(url, requestInit).catch((error) => {
    throw new APIError("", error, 0);
  });

  if (response.status === 204) {
    return { data: {} as Response, status: 204 };
  }

  let data = null;
  const contentType = response.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/json")) {
    data = await response.json().catch(() => null);
  } else if (contentType.includes("image/png")) {
    data = await response.blob();
  }

  if (!response.ok) {
    if (response.status === 401) {
      // TODO: implement refresh token logic
    }

    throw new APIError(readableMessage(data), data, response.status);
  }

  return { data: data as Response, status: response.status };
}

export async function request<Response>(
  path: string,
  options?: RequestInit
): Promise<Response> {
  return (await requestRaw<Response>(path, options)).data;
}

export const queryString = (
  params?: Record<string, string | number | boolean>
) => {
  if (!params) {
    return "";
  }

  const paramString = Object.keys(params)
    .map((key) => `${key}=${params[key]}`)
    .join("&");

  return paramString ? `?${paramString}` : "";
};
