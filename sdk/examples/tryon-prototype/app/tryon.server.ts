import { createHash } from "node:crypto";
import { createMockProvider } from "@open-tryon/core";
import { createOpenAIProvider } from "@open-tryon/openai";
import {
  createAsyncShopifyProxy,
  decryptSecret,
  encryptSecret,
  type ShopRecord,
  type ShopStore,
} from "@open-tryon/shopify";
import prisma from "./db.server";
import { apiVersion, unauthenticated } from "./shopify.server";

/**
 * Production must set TRYON_SECRET_KEY (64 hex characters, from a secret manager).
 * In development only, a key is derived from the app's own secret so the prototype runs without extra setup.
 */
function encryptionKey(): string {
  const key = process.env.TRYON_SECRET_KEY;
  if (key) return key;
  if (process.env.NODE_ENV === "production") throw new Error("TRYON_SECRET_KEY is not set (64 hex characters).");
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret) throw new Error("SHOPIFY_API_SECRET is not set.");
  return createHash("sha256").update(`tryon-dev-key:${secret}`).digest("hex");
}

/**
 * Shop settings live in our database. The Admin API token comes from Shopify's own session storage through the app
 * library, which refreshes expiring tokens for us. We re-encrypt it in memory so the SDK never sees it as plain text on disk.
 */
export const shopStore: ShopStore = {
  async get(shop: string): Promise<ShopRecord | undefined> {
    const settings = await prisma.shopSettings.findUnique({ where: { shop } });
    if (!settings) return undefined;
    let session;
    try {
      ({ session } = await unauthenticated.admin(shop));
    } catch {
      return undefined;
    }
    if (!session.accessToken) return undefined;
    return {
      shop,
      accessTokenEncrypted: encryptSecret(session.accessToken, encryptionKey()),
      ...(settings.openaiKeyEncrypted ? { openaiKeyEncrypted: settings.openaiKeyEncrypted } : {}),
      enabled: settings.enabled,
    };
  },
  async put(record: ShopRecord): Promise<void> {
    await prisma.shopSettings.upsert({
      where: { shop: record.shop },
      create: { shop: record.shop, openaiKeyEncrypted: record.openaiKeyEncrypted ?? null, enabled: record.enabled ?? true },
      update: { openaiKeyEncrypted: record.openaiKeyEncrypted ?? null, enabled: record.enabled ?? true },
    });
  },
  async delete(shop: string): Promise<void> {
    await prisma.shopSettings.deleteMany({ where: { shop } });
  },
};

export function saveOpenAiKey(shop: string, key: string, enabled: boolean) {
  return prisma.shopSettings.upsert({
    where: { shop },
    create: { shop, openaiKeyEncrypted: encryptSecret(key, encryptionKey()), enabled },
    update: { openaiKeyEncrypted: encryptSecret(key, encryptionKey()), enabled },
  });
}

export async function getSettingsSummary(shop: string) {
  const settings = await prisma.shopSettings.findUnique({ where: { shop } });
  let keyOk = false;
  if (settings?.openaiKeyEncrypted) {
    try {
      decryptSecret(settings.openaiKeyEncrypted, encryptionKey());
      keyOk = true;
    } catch {
      keyOk = false;
    }
  }
  return { hasKey: keyOk, enabled: settings?.enabled ?? true };
}

let proxy: ReturnType<typeof createAsyncShopifyProxy> | undefined;

/** The start-then-poll app proxy handler, built once (Shopify ends a proxy request after 60 seconds, a real try-on can take longer). TRYON_PROVIDER=mock returns the shopper's own photo so the flow can be tested without a key. */
export function getProxy() {
  proxy ??= createAsyncShopifyProxy({
    clientSecret: process.env.SHOPIFY_API_SECRET || "",
    encryptionKey: encryptionKey(),
    store: shopStore,
    apiVersion,
    createProvider: (key) =>
      process.env.TRYON_PROVIDER === "mock" ? createMockProvider({ delayMs: Number(process.env.TRYON_MOCK_DELAY_MS) || 2000 }) : createOpenAIProvider({ apiKey: key }),
    logger: {
      info: (message, fields) => console.log(message, fields),
      warn: (message, fields) => console.warn(message, fields),
      error: (message, fields) => console.error(message, fields),
    },
  });
  return proxy;
}
