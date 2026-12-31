import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createMockProvider } from "@open-tryon/core";
import { MemoryShopStore, createShopifyProxy, encryptSecret } from "../src/index.js";

const SECRET = ["client", "secret", "value"].join("-");
const KEY = "ab".repeat(32);
const NOW = 1_800_000_000;
const SHOP = "demo.myshopify.com";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const photo = "data:image/jpeg;base64," + Buffer.from(JPEG).toString("base64");

function signedQuery(shop = SHOP, secret = SECRET, timestamp = NOW): string {
  const pairs: [string, string][] = [["shop", shop], ["logged_in_customer_id", ""], ["path_prefix", "/apps/tryon"], ["timestamp", String(timestamp)]];
  const message = pairs.map(([k, v]) => `${k}=${v}`).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))).join("");
  const all: [string, string][] = [...pairs, ["signature", createHmac("sha256", secret).update(message).digest("hex")]];
  return all.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

const catalog: Record<string, { title: string; productType: string }> = {
  "1": { title: "Black Hoodie", productType: "Hoodie" },
  "2": { title: "Grey Joggers", productType: "Joggers" },
  "3": { title: "Baseball Cap", productType: "Cap" },
  "4": { title: "Gift card", productType: "" },
};

function fakeShopify(calls: string[] = []): typeof fetch {
  return (async (url: string, init?: RequestInit) => {
    calls.push(url);
    if (url.includes("graphql")) {
      const id = JSON.parse(init!.body as string).variables.id.split("/").pop() as string;
      const p = catalog[id];
      if (!p) return new Response(JSON.stringify({ data: { product: null } }));
      return new Response(JSON.stringify({ data: { product: { id: `gid://shopify/Product/${id}`, ...p, tags: [], media: { nodes: [{ status: "READY", image: { url: `https://cdn.shopify.com/s/${id}.png` } }] } } } }));
    }
    return new Response(PNG);
  }) as unknown as typeof fetch;
}

async function setup(options: { openaiKey?: boolean; enabled?: boolean } = {}) {
  const store = new MemoryShopStore();
  await store.put({
    shop: SHOP,
    accessTokenEncrypted: encryptSecret("shop-token", KEY),
    ...(options.openaiKey === false ? {} : { openaiKeyEncrypted: encryptSecret("owner-openai-key", KEY) }),
    ...(options.enabled === false ? { enabled: false } : {}),
  });
  const keysUsed: string[] = [];
  const calls: string[] = [];
  const proxy = createShopifyProxy({
    clientSecret: SECRET,
    encryptionKey: KEY,
    store,
    fetch: fakeShopify(calls),
    now: () => NOW,
    createProvider: (apiKey) => {
      keysUsed.push(apiKey);
      return createMockProvider();
    },
  });
  return { proxy, keysUsed, calls };
}

const post = (proxy: Awaited<ReturnType<typeof setup>>["proxy"], body: unknown, query = signedQuery()) => proxy({ method: "POST", rawQuery: query, body });

describe("shopify proxy", () => {
  it("runs a try-on with the store's own key and photos fetched from Shopify by id", async () => {
    const { proxy, keysUsed, calls } = await setup();
    const res = await post(proxy, { productIds: ["1", "2"], photo });
    expect(res.status).toBe(200);
    expect((res.body as { image: string }).image.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(keysUsed).toEqual(["owner-openai-key"]);
    expect(calls.filter((c) => c.includes("graphql"))).toHaveLength(2);
    expect(calls.filter((c) => c.startsWith("https://cdn.shopify.com/"))).toHaveLength(2);
  });

  it("accepts one productId too", async () => {
    const { proxy } = await setup();
    expect((await post(proxy, { productId: 3, photo })).status).toBe(200);
  });

  it("rejects unsigned, wrongly signed, stale and non-POST requests without touching Shopify or the provider", async () => {
    const { proxy, keysUsed, calls } = await setup();
    expect((await post(proxy, { productId: "1", photo }, "shop=demo.myshopify.com&timestamp=1")).status).toBe(401);
    expect((await post(proxy, { productId: "1", photo }, signedQuery(SHOP, "wrong-secret"))).status).toBe(401);
    expect((await post(proxy, { productId: "1", photo }, signedQuery(SHOP, SECRET, NOW - 500))).status).toBe(401);
    expect((await proxy({ method: "GET", rawQuery: signedQuery(), body: {} })).status).toBe(405);
    expect(keysUsed).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("only serves stores that installed the app, and respects the off switch", async () => {
    const { proxy } = await setup();
    const other = await post(proxy, { productId: "1", photo }, signedQuery("other.myshopify.com"));
    expect(other.status).toBe(400);
    const off = await setup({ enabled: false });
    expect((await post(off.proxy, { productId: "1", photo })).status).toBe(400);
  });

  it("tells shoppers when the owner has not added a key yet", async () => {
    const { proxy } = await setup({ openaiKey: false });
    const res = await post(proxy, { productId: "1", photo });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).toMatch(/not finished setting up/);
  });

  it("validates product ids and combinations before calling anything", async () => {
    const { proxy, calls } = await setup();
    expect((await post(proxy, { photo })).status).toBe(400);
    expect((await post(proxy, { productId: "../../etc", photo })).status).toBe(400);
    expect((await post(proxy, { productIds: ["1", "1"], photo })).status).toBe(400);
    expect((await post(proxy, { productIds: ["1", "2", "3", "5", "6", "7"], photo })).status).toBe(400);
    expect((await post(proxy, null)).status).toBe(400);
    expect(calls).toEqual([]);
    expect((await post(proxy, { productId: "999", photo })).status).toBe(404);
    expect((await post(proxy, { productId: "4", photo })).status).toBe(400);
  });

  it("limits how many try-ons one store runs at once", async () => {
    const store = new MemoryShopStore();
    await store.put({ shop: SHOP, accessTokenEncrypted: encryptSecret("t", KEY), openaiKeyEncrypted: encryptSecret("k", KEY) });
    const proxy = createShopifyProxy({
      clientSecret: SECRET,
      encryptionKey: KEY,
      store,
      fetch: fakeShopify(),
      now: () => NOW,
      maxConcurrentPerShop: 1,
      createProvider: () => createMockProvider({ delayMs: 60 }),
    });
    const first = post(proxy, { productId: "1", photo });
    await new Promise((r) => setTimeout(r, 15));
    expect((await post(proxy, { productId: "1", photo })).status).toBe(503);
    expect((await first).status).toBe(200);
    expect((await post(proxy, { productId: "1", photo })).status).toBe(200);
  });

  it("never returns the token or the key, even when something breaks", async () => {
    const { proxy } = await setup();
    const broken = createShopifyProxy({
      clientSecret: SECRET,
      encryptionKey: KEY,
      store: { get: async () => { throw new Error("db password=hunter2 owner-openai-key"); }, put: async () => {}, delete: async () => {} },
      now: () => NOW,
      createProvider: () => createMockProvider(),
    });
    const res = await broken({ method: "POST", rawQuery: signedQuery(), body: { productId: "1", photo } });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/hunter2|owner-openai-key|shop-token/);
    expect(JSON.stringify(await post(proxy, { productId: "1", photo }))).not.toMatch(/owner-openai-key|shop-token/);
  });
});
