/** Why a try-on failed. Each code maps to one HTTP status. */
export type TryOnErrorCode =
  | "INVALID_INPUT"
  | "UNKNOWN_PRODUCT"
  | "PHOTO_TOO_LARGE"
  | "CONFIG_MISSING_KEY"
  | "RATE_LIMITED"
  | "NO_CREDIT"
  | "BUSY"
  | "PROVIDER_REFUSED"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_FAILED";

const STATUS: Record<TryOnErrorCode, number> = {
  INVALID_INPUT: 400,
  UNKNOWN_PRODUCT: 404,
  PHOTO_TOO_LARGE: 413,
  CONFIG_MISSING_KEY: 500,
  RATE_LIMITED: 429,
  NO_CREDIT: 402,
  BUSY: 503,
  PROVIDER_REFUSED: 422,
  PROVIDER_TIMEOUT: 504,
  PROVIDER_FAILED: 502,
};

/** The only error type the SDK throws on purpose. The message is safe to show to a shopper. */
export class TryOnError extends Error {
  readonly code: TryOnErrorCode;
  readonly status: number;
  /** Technical detail from the provider for server logs. Never sent to the shopper. */
  detail?: string;

  /**
   * @param code - What went wrong.
   * @param message - Plain words for the shopper. Must not contain keys, URLs with keys, or raw provider bodies.
   * @param options - The underlying cause, kept for logs only.
   */
  constructor(code: TryOnErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "TryOnError";
    this.code = code;
    this.status = STATUS[code];
  }
}

/** The JSON body for an error. */
export interface ErrorBody {
  error: { code: TryOnErrorCode | "INTERNAL"; message: string };
}

/**
 * Turns any thrown value into an HTTP status and body. Unknown errors become a generic 500 so internals never leak.
 * @param error - Whatever was thrown.
 * @returns The status and JSON body to send.
 */
export function toHttpError(error: unknown): { status: number; body: ErrorBody } {
  if (error instanceof TryOnError) {
    return { status: error.status, body: { error: { code: error.code, message: error.message } } };
  }
  return { status: 500, body: { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } } };
}
