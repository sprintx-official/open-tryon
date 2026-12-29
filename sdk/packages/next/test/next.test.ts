import { describe, expect, it } from "vitest";
import { createMockProvider, createTryOnHandler } from "@open-tryon/core";
import { createTryOnRoutes } from "../src/index.js";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const photo = "data:image/jpeg;base64," + Buffer.from(JPEG).toString("base64");

const handler = createTryOnHandler({
  provider: createMockProvider(),
  products: [{ id: "tee", name: "Tee", image: { data: PNG, mimeType: "image/png" } }],
});
const { GET, POST } = createTryOnRoutes(handler, { maxBodyChars: 1000 });
const req = (body: string) => new Request("http://localhost/api/tryon", { method: "POST", body });

describe("next adapter", () => {
  it("GET lists products", async () => {
    const res = await GET();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).products[0].id).toBe("tee");
  });

  it("POST returns the result", async () => {
    const res = await POST(req(JSON.stringify({ productId: "tee", photo })));
    expect(res.status).toBe(200);
    expect((await res.json()).provider).toBe("mock");
  });

  it("POST accepts productIds", async () => {
    const res = await POST(req(JSON.stringify({ productIds: ["tee"], photo })));
    expect(res.status).toBe(200);
    expect((await POST(req(JSON.stringify({ productIds: ["tee", "tee"], photo })))).status).toBe(400);
  });

  it("maps errors to statuses", async () => {
    expect((await POST(req(JSON.stringify({ productId: "x", photo })))).status).toBe(404);
    expect((await POST(req("{oops"))).status).toBe(400);
    expect((await POST(req("null"))).status).toBe(400);
    const big = await POST(req(JSON.stringify({ productId: "tee", photo: "A".repeat(2000) })));
    expect(big.status).toBe(413);
  });
});
