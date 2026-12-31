import {
  TryOnError,
  createTryOnHandler,
  toHttpError,
  type Logger,
  type TryOnProvider,
} from "@open-tryon/core";
import { loadShopifyProduct, toProductGid } from "./catalog.js";
import { verifyAppProxyRequest } from "./proxy-signature.js";
import { decryptSecret } from "./secrets.js";
import type { ShopStore } from "./store.js";

/** A request from Shopify's app proxy, in a form every web framework can produce. */
export interface ProxyRequest {
  method: string;
  /** The RAW query string (with or without the leading `?`). The signature is checked on it. */
  rawQuery: string;
  /** The parsed JSON body: `{ productId or productIds, photo }`. */
  body: unknown;
}

/** What to send back. */
export interface ProxyResponse {
  status: number;
  body: unknown;
}

/** Settings for {@link createShopifyProxy}. */
export interface ShopifyProxyOptions {
  /** The app's client secret. Used to check Shopify's signature. */
  clientSecret: string;
  /** The previous client secret, while rotating. */
  oldClientSecret?: string;
  /** 64 hex characters (TRYON_SECRET_KEY) used to decrypt stored tokens and keys. */
  encryptionKey: string;
  store: ShopStore;
  /** Builds a provider from the store owner's own key, for example `(key) => createOpenAIProvider({ apiKey: key })`. */
  createProvider: (apiKey: string) => TryOnProvider;
  apiVersion?: string;
  /** Most try-ons running at once for one store. Default 2. */
  maxConcurrentPerShop?: number;
  /** Most items worn together. Default 5. */
  maxItems?: number;
  maxPhotoBytes?: number;
  logger?: Logger;
  /** For tests. */
  fetch?: typeof fetch;
  now?: () => number;
}

const unauthorized = { status: 401, body: { error: { code: "UNAUTHORIZED", message: "This request could not be verified." } } };

/**
 * The server side of the Shopify try-on button, as one function that any framework can call.
 * It checks Shopify's signature, finds the store's settings, asks Shopify for the real product photos by id,
 * and runs the try-on with the STORE OWNER'S OWN OpenAI key. The browser only ever sends product ids and the shopper's photo.
 * @param options - Secrets, store, provider factory and limits.
 * @returns A function from a proxy request to a status and JSON body.
 */
export function createShopifyProxy(options: ShopifyProxyOptions): (request: ProxyRequest) => Promise<ProxyResponse> {
  const maxPerShop = options.maxConcurrentPerShop ?? 2;
  const maxItems = options.maxItems ?? 5;
  const inFlight = new Map<string, number>();

  return async (request) => {
    if (request.method.toUpperCase() !== "POST") {
      return { status: 405, body: { error: { code: "METHOD_NOT_ALLOWED", message: "Use POST." } } };
    }
    const verified = verifyAppProxyRequest(request.rawQuery, {
      clientSecret: options.clientSecret,
      ...(options.oldClientSecret ? { oldClientSecret: options.oldClientSecret } : {}),
      ...(options.now ? { now: options.now() } : {}),
    });
    if (!verified.ok) {
      options.logger?.warn("shopify.proxy.rejected", { reason: verified.reason });
      return unauthorized;
    }
    const shop = verified.shop;
    let active = false;
    try {
      const record = await options.store.get(shop);
      if (!record || record.enabled === false) throw new TryOnError("INVALID_INPUT", "Try-on is not set up for this store.");
      if (!record.openaiKeyEncrypted) throw new TryOnError("CONFIG_MISSING_KEY", "The store owner has not finished setting up try-on yet.");
      const accessToken = decryptSecret(record.accessTokenEncrypted, options.encryptionKey);
      const openaiKey = decryptSecret(record.openaiKeyEncrypted, options.encryptionKey);

      const body = (typeof request.body === "object" && request.body !== null ? request.body : {}) as { productId?: unknown; productIds?: unknown; photo?: unknown };
      const raw = Array.isArray(body.productIds) ? body.productIds : body.productId !== undefined ? [body.productId] : [];
      if (raw.length === 0) throw new TryOnError("INVALID_INPUT", "Please pick at least one item.");
      if (raw.length > maxItems) throw new TryOnError("INVALID_INPUT", `Please pick up to ${maxItems} items.`);
      const ids = raw.map(toProductGid);
      if (new Set(ids).size !== ids.length) throw new TryOnError("INVALID_INPUT", "Please pick each item only once.");

      if ((inFlight.get(shop) ?? 0) >= maxPerShop) throw new TryOnError("BUSY", "We are busy right now. Please try again in a minute.");
      inFlight.set(shop, (inFlight.get(shop) ?? 0) + 1);
      active = true;

      const api = { shop, accessToken, ...(options.apiVersion ? { apiVersion: options.apiVersion } : {}), ...(options.fetch ? { fetch: options.fetch } : {}) };
      const products = await Promise.all(ids.map((id) => loadShopifyProduct(id, api)));
      const handler = createTryOnHandler({
        provider: options.createProvider(openaiKey),
        products,
        maxItems,
        maxConcurrent: maxPerShop,
        ...(options.maxPhotoBytes ? { maxPhotoBytes: options.maxPhotoBytes } : {}),
        ...(options.logger ? { logger: options.logger } : {}),
      });
      const result = await handler.tryOn({ productIds: products.map((p) => p.id), photo: body.photo });
      return { status: 200, body: result };
    } catch (error) {
      const { status, body } = toHttpError(error);
      return { status, body };
    } finally {
      if (active) inFlight.set(shop, Math.max(0, (inFlight.get(shop) ?? 1) - 1));
    }
  };
}
