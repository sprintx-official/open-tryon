import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMockProvider, createTryOnHandler } from "@open-tryon/core";
import { tryOnRouter } from "../src/index.js";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const photo = "data:image/jpeg;base64," + Buffer.from(JPEG).toString("base64");

let server: ReturnType<ReturnType<typeof express>["listen"]>;
let base: string;

beforeAll(async () => {
  const handler = createTryOnHandler({
    provider: createMockProvider(),
    products: [
      { id: "tee", name: "Tee", image: { data: PNG, mimeType: "image/png" } },
      { id: "cap", name: "Cap", category: "headwear", image: { data: PNG, mimeType: "image/png" } },
    ],
  });
  const app = express();
  app.use("/api/tryon", tryOnRouter(handler, { bodyLimit: "10kb" }));
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/tryon`;
});
afterAll(() => server.close());

const post = (body: unknown, raw = false) =>
  fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: raw ? (body as string) : JSON.stringify(body) });

describe("express adapter", () => {
  it("lists products and sets no-store", async () => {
    const res = await fetch(base);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).products).toEqual([
      { id: "tee", name: "Tee", category: "tops" },
      { id: "cap", name: "Cap", category: "headwear" },
    ]);
  });

  it("returns the result image", async () => {
    const res = await post({ productId: "tee", photo });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.image.startsWith("data:image/jpeg;base64,")).toBe(true);
  });

  it("accepts several products at once and rejects clashing ones", async () => {
    const ok = await post({ productIds: ["tee", "cap"], photo });
    expect(ok.status).toBe(200);
    const clash = await post({ productIds: ["tee", "tee"], photo });
    expect(clash.status).toBe(400);
    expect((await clash.json()).error.message).toMatch(/only one shirt/);
  });

  it("answers errors with a code and the right status", async () => {
    expect((await post({ productId: "nope", photo })).status).toBe(404);
    const bad = await post({ productId: "tee", photo: "data:image/jpeg;base64,AAAA" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("INVALID_INPUT");
    expect((await post("{not json", true)).status).toBe(400);
  });

  it("rejects a body over the limit with 413", async () => {
    const res = await post({ productId: "tee", photo: "A".repeat(20_000) });
    expect(res.status).toBe(413);
    expect((await res.json()).error.code).toBe("PHOTO_TOO_LARGE");
  });
});
