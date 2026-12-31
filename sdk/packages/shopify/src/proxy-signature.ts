import { createHmac, timingSafeEqual } from "node:crypto";

const SHOP_DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const SHOPIFY_PARAMS = ["shop", "timestamp", "signature", "logged_in_customer_id", "path_prefix"];
const MAX_AGE_SECONDS = 90;

/** Settings for {@link verifyAppProxyRequest}. */
export interface ProxyVerifyOptions {
  /** The app's client secret (Shopify calls it the API secret key). */
  clientSecret: string;
  /** The previous secret, accepted while you rotate secrets. */
  oldClientSecret?: string;
  /** Current time in seconds since 1970. Only for tests. */
  now?: number;
}

/** The answer of {@link verifyAppProxyRequest}. */
export type ProxyVerifyResult =
  | { ok: true; shop: string; loggedInCustomerId: string }
  | { ok: false; reason: string };

function parseQuery(rawQuery: string): Map<string, string[]> | undefined {
  const params = new Map<string, string[]>();
  const query = rawQuery.startsWith("?") ? rawQuery.slice(1) : rawQuery;
  if (query === "") return params;
  for (const pair of query.split("&")) {
    const at = pair.indexOf("=");
    const rawKey = at === -1 ? pair : pair.slice(0, at);
    const rawValue = at === -1 ? "" : pair.slice(at + 1);
    let key: string;
    let value: string;
    try {
      key = decodeURIComponent(rawKey.replace(/\+/g, " "));
      value = decodeURIComponent(rawValue.replace(/\+/g, " "));
    } catch {
      return undefined;
    }
    params.set(key, [...(params.get(key) ?? []), value]);
  }
  return params;
}

function byBytes(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

function safeEqualHex(expected: string, given: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Checks that a request really came from Shopify's app proxy, using the `signature` query parameter.
 * Follows Shopify's documented algorithm: reject repeated Shopify parameters, a missing or old timestamp (over 90 seconds),
 * then HMAC-SHA256 (hex) of the other parameters as `key=value1,value2`, sorted by bytes and joined with no separator.
 * Also rejects ambiguous parameters (a `=` inside a Shopify parameter) and a shop that is not `name.myshopify.com`.
 * Pass the RAW query string of the request. Always run this before trusting `shop` or anything else in the request.
 * @param rawQuery - The raw query string, with or without the leading `?`.
 * @param options - Secret(s) and optional clock.
 * @returns ok with the verified shop, or not ok with a short reason for logs. Never put the reason in a shopper-facing message.
 */
export function verifyAppProxyRequest(rawQuery: string, options: ProxyVerifyOptions): ProxyVerifyResult {
  if (!options.clientSecret) return { ok: false, reason: "no client secret configured" };
  const params = parseQuery(rawQuery);
  if (!params) return { ok: false, reason: "bad encoding" };
  for (const name of SHOPIFY_PARAMS) {
    if ((params.get(name)?.length ?? 0) > 1) return { ok: false, reason: `repeated ${name}` };
  }
  const timestamp = params.get("timestamp")?.[0];
  if (!timestamp || !/^[0-9]+$/.test(timestamp)) return { ok: false, reason: "no timestamp" };
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(timestamp)) > MAX_AGE_SECONDS) return { ok: false, reason: "timestamp too old" };
  const signature = params.get("signature")?.[0];
  if (!signature) return { ok: false, reason: "no signature" };
  params.delete("signature");
  for (const name of SHOPIFY_PARAMS) {
    if ((params.get(name) ?? []).some((value) => value.includes("="))) return { ok: false, reason: `ambiguous ${name}` };
  }
  for (const key of params.keys()) {
    if (key === "" || key.includes("=")) return { ok: false, reason: "ambiguous parameter name" };
  }
  const message = [...params.entries()]
    .map(([key, values]) => `${key}=${values.join(",")}`)
    .sort(byBytes)
    .join("");
  const secrets = [options.clientSecret, options.oldClientSecret].filter((s): s is string => Boolean(s));
  if (!secrets.some((secret) => safeEqualHex(createHmac("sha256", secret).update(message).digest("hex"), signature))) {
    return { ok: false, reason: "signature mismatch" };
  }
  const shop = params.get("shop")?.[0];
  if (!shop || !SHOP_DOMAIN.test(shop)) return { ok: false, reason: "bad shop" };
  const customer = params.get("logged_in_customer_id")?.[0] ?? "";
  if (!/^[0-9]*$/.test(customer)) return { ok: false, reason: "bad customer id" };
  return { ok: true, shop, loggedInCustomerId: customer };
}
