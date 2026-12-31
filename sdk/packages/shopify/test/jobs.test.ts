import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createMockProvider } from "@open-tryon/core";
import { MemoryShopStore, createAsyncShopifyProxy, encryptSecret } from "../src/index.js";

const SECRET = ["client", "secret", "value"].join("-");
const KEY = "ab".repeat(32);
const NOW = 1_800_000_000;
const SHOP = "demo.myshopify.com";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const photo = "data:image/jpeg;base64," + Buffer.from(JPEG).toString("base64");

function query(shop = SHOP, secret = SECRET): string {
  const pairs: [string, string][] = [["shop", shop], ["logged_in_customer_id", ""], ["path_prefix", "/apps/tryon"], ["timestamp", String(NOW)]];
  const message = pairs.map(([k, v]) => `${k}=${v}`).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))).join("");
  const all: [string, string][] = [...pairs, ["signature", createHmac("sha256", secret).update(message).digest("hex")]];
  return all.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

const shopifyFetch = (async (url: string, init?: RequestInit) => {
  if (url.includes("graphql")) {
    const id = JSON.parse(init!.body as string).variables.id.split("/").pop() as string;
    if (id !== "1") return new Response(JSON.stringify({ data: { product: null } }));
    return new Response(JSON.stringify({ data: { product: { id: "gid://shopify/Product/1", title: "Black Hoodie", productType: "Hoodie", tags: [], media: { nodes: [{ status: "READY", image: { url: "https://cdn.shopify.com/s/1.png" } }] } } } }));
  }
  return new Response(PNG);
}) as unknown as typeof fetch;

async function setup(extra: { delayMs?: number; jobTtlMs?: number; maxJobsPerShop?: number; nowMs?: () => number } = {}) {
  const store = new MemoryShopStore();
  for (const shop of [SHOP, "other.myshopify.com"]) {
    await store.put({ shop, accessTokenEncrypted: encryptSecret("t", KEY), openaiKeyEncrypted: encryptSecret("k", KEY) });
  }
  return createAsyncShopifyProxy({
    clientSecret: SECRET,
    encryptionKey: KEY,
    store,
    fetch: shopifyFetch,
    now: () => NOW,
    createProvider: () => createMockProvider({ delayMs: extra.delayMs ?? 0 }),
    ...(extra.jobTtlMs ? { jobTtlMs: extra.jobTtlMs } : {}),
    ...(extra.maxJobsPerShop ? { maxJobsPerShop: extra.maxJobsPerShop } : {}),
    ...(extra.nowMs ? { nowMs: extra.nowMs } : {}),
  });
}

const start = (p: Awaited<ReturnType<typeof setup>>, body: unknown, q = query()) => p.start({ method: "POST", rawQuery: q, body });
const poll = (p: Awaited<ReturnType<typeof setup>>, jobId: string, q = query()) => p.status({ method: "GET", rawQuery: q, body: null, jobId });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("async proxy", () => {
  it("answers at once with a job id, then the result once, then forgets it", async () => {
    const p = await setup({ delayMs: 400 });
    const t = Date.now();
    const started = await start(p, { productId: "1", photo });
    expect(Date.now() - t).toBeLessThan(250);
    expect(started.status).toBe(202);
    const { jobId } = started.body as { jobId: string };
    expect(jobId).toMatch(/^[a-f0-9]{32}$/);
    expect((await poll(p, jobId)).body).toEqual({ state: "running" });
    await wait(700);
    const done = await poll(p, jobId);
    expect(done.status).toBe(200);
    expect((done.body as { state: string; result: { image: string } }).state).toBe("done");
    expect((done.body as { result: { image: string } }).result.image.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect((await poll(p, jobId)).status).toBe(404);
  });

  it("reports a failure as a failed job with the plain message", async () => {
    const p = await setup();
    const { jobId } = (await start(p, { productId: "999", photo })).body as { jobId: string };
    await wait(50);
    const res = await poll(p, jobId);
    expect(res.body).toMatchObject({ state: "failed", status: 404, error: { code: "UNKNOWN_PRODUCT" } });
  });

  it("rejects unsigned requests and wrong methods", async () => {
    const p = await setup();
    expect((await start(p, { productId: "1", photo }, query(SHOP, "wrong"))).status).toBe(401);
    expect((await p.start({ method: "GET", rawQuery: query(), body: null })).status).toBe(405);
    const { jobId } = (await start(p, { productId: "1", photo })).body as { jobId: string };
    expect((await poll(p, jobId, query(SHOP, "wrong"))).status).toBe(401);
    expect((await p.status({ method: "POST", rawQuery: query(), body: null, jobId })).status).toBe(405);
  });

  it("lets only the store that started a job read it, and ignores malformed ids", async () => {
    const p = await setup({ delayMs: 20 });
    const { jobId } = (await start(p, { productId: "1", photo })).body as { jobId: string };
    await wait(80);
    expect((await poll(p, jobId, query("other.myshopify.com"))).status).toBe(404);
    expect((await poll(p, "../../etc/passwd")).status).toBe(404);
    expect((await poll(p, "A".repeat(32))).status).toBe(404);
    expect((await poll(p, jobId)).status).toBe(200);
  });

  it("limits jobs per store and drops old jobs", async () => {
    let clock = 1_000_000;
    const p = await setup({ delayMs: 200, maxJobsPerShop: 2, jobTtlMs: 5_000, nowMs: () => clock });
    const a = (await start(p, { productId: "1", photo })).body as { jobId: string };
    await start(p, { productId: "1", photo });
    expect((await start(p, { productId: "1", photo })).status).toBe(503);
    clock += 6_000;
    expect((await poll(p, a.jobId)).status).toBe(404);
    expect((await start(p, { productId: "1", photo })).status).toBe(202);
  });
});
