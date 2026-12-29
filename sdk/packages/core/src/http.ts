import { TryOnError } from "./errors.js";

/**
 * Maps a failed provider HTTP response to a SDK error. The provider body is not copied into the message.
 * @param provider - Provider name for the message.
 * @param status - HTTP status the provider returned.
 * @param keyRejected - True when the provider's structured error says the key is invalid (some answer 400 for that).
 * @returns The error to throw.
 */
export function errorFromStatus(provider: string, status: number, keyRejected = false): TryOnError {
  if (keyRejected) {
    return new TryOnError("CONFIG_MISSING_KEY", `The ${provider} key was rejected. Check that the key is correct and that the account can use image models.`);
  }
  if (status === 402) {
    return new TryOnError("NO_CREDIT", `${provider} says the account has no credit for this model. Add credit (or billing) with ${provider} and try again.`);
  }
  if (status === 429) return new TryOnError("RATE_LIMITED", `${provider} says the rate limit or quota is used up. Wait a minute and try again. If it keeps happening, the account may have no quota for image models: check billing and quotas with ${provider}.`);
  if (status === 401 || status === 403) {
    return new TryOnError("CONFIG_MISSING_KEY", `The ${provider} key was rejected. Check the key and that the account can use image models.`);
  }
  if (status === 400 || status === 422) {
    return new TryOnError("PROVIDER_REFUSED", "The photo could not be used. Try a different photo.");
  }
  return new TryOnError("PROVIDER_FAILED", `The ${provider} service failed (HTTP ${status}). Please try again.`);
}

/**
 * Calls fetch with a timeout and turns network failures into SDK errors.
 * @param provider - Provider name for messages.
 * @param doFetch - The fetch function (injectable for tests).
 * @param url - Endpoint.
 * @param init - Request options.
 * @param timeoutMs - Give up after this long.
 * @param signal - Optional caller cancel signal.
 * @returns The response, only when it is OK.
 * @throws TryOnError on timeout, network failure or a non-OK status.
 */
/**
 * Short, safe description of why a network call failed, such as ENOTFOUND or UND_ERR_CONNECT_TIMEOUT.
 * @param cause - The error fetch threw.
 * @returns A code or name, never a message that could contain a URL or a key.
 */
export function describeNetworkError(cause: unknown): string {
  const inner = (cause as { cause?: { code?: unknown } } | undefined)?.cause;
  const code = inner?.code ?? (cause as { code?: unknown } | undefined)?.code;
  if (typeof code === "string" && /^[A-Z0-9_]{3,40}$/.test(code)) return code;
  const name = (cause as { name?: unknown } | undefined)?.name;
  return typeof name === "string" && /^[A-Za-z]{3,40}$/.test(name) ? name : "unknown";
}

/**
 * Pulls the vendor's own error sentence out of a JSON error body for server logs. Keys are masked.
 * @param text - The raw error body.
 * @returns A short sentence, or undefined.
 */
export function vendorDetail(text: string): string | undefined {
  try {
    const message = (JSON.parse(text) as { error?: { message?: unknown } }).error?.message;
    if (typeof message !== "string") return undefined;
    return message.replace(/(AIza|sk-|gsk_|gh[pousr]_)[A-Za-z0-9_\-]{8,}/g, "[key]").replace(/\s+/g, " ").slice(0, 400);
  } catch {
    return undefined;
  }
}

function keyWasRejected(text: string): boolean {
  try {
    const body = JSON.parse(text) as { error?: { code?: unknown; status?: unknown; details?: { reason?: unknown }[] } };
    const e = body.error;
    return (
      e?.code === "invalid_api_key" ||
      e?.status === "UNAUTHENTICATED" ||
      (e?.details ?? []).some((d) => d?.reason === "API_KEY_INVALID")
    );
  } catch {
    return false;
  }
}

const CONNECT_ERRORS = new Set(["UND_ERR_CONNECT_TIMEOUT", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);

async function fetchWithConnectRetry(doFetch: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  try {
    return await doFetch(url, init);
  } catch (cause) {
    if (init.signal?.aborted || !CONNECT_ERRORS.has(describeNetworkError(cause))) throw cause;
    return doFetch(url, init);
  }
}

export async function providerFetch(
  provider: string,
  doFetch: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Response> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetchWithConnectRetry(doFetch, url, { ...init, signal: combined });
  } catch (cause) {
    if (timeout.aborted) throw new TryOnError("PROVIDER_TIMEOUT", "The try-on took too long. Please try again.", { cause });
    if (signal?.aborted) throw new TryOnError("PROVIDER_FAILED", "The try-on was cancelled.", { cause });
    throw new TryOnError("PROVIDER_FAILED", `Could not reach ${provider} (${describeNetworkError(cause)}). Check the internet connection, VPN or firewall, then try again.`, { cause });
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const error = errorFromStatus(provider, response.status, response.status === 400 && keyWasRejected(text));
    const detail = vendorDetail(text);
    if (detail) error.detail = detail;
    throw error;
  }
  return response;
}
