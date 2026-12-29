import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMockProvider, createTryOnHandler } from "@open-tryon/core";
import { TRYON_BODY_LIMIT, TryOnModule } from "../src/index.js";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const photo = "data:image/jpeg;base64," + Buffer.from(JPEG).toString("base64");

let app: NestExpressApplication;
let base: string;

beforeAll(async () => {
  const handler = createTryOnHandler({
    provider: createMockProvider(),
    products: [{ id: "tee", name: "Tee", image: { data: PNG, mimeType: "image/png" } }],
  });
  const moduleRef = await Test.createTestingModule({ imports: [TryOnModule.register({ handler })] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
  app.useBodyParser("json", { limit: TRYON_BODY_LIMIT });
  await app.listen(0);
  base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/tryon`;
});
afterAll(() => app.close());

const post = (body: unknown) => fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("nestjs adapter", () => {
  it("GET lists products", async () => {
    const res = await fetch(base);
    expect(res.status).toBe(200);
    expect((await res.json()).products[0].id).toBe("tee");
  });

  it("POST returns the result with status 200", async () => {
    const res = await post({ productId: "tee", photo });
    expect(res.status).toBe(200);
    expect((await res.json()).image.startsWith("data:image/jpeg;base64,")).toBe(true);
  });

  it("POST accepts productIds", async () => {
    expect((await post({ productIds: ["tee"], photo })).status).toBe(200);
    expect((await post({ productIds: ["tee", "tee"], photo })).status).toBe(400);
  });

  it("returns the SDK error body and status", async () => {
    const res = await post({ productId: "nope", photo });
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("UNKNOWN_PRODUCT");
  });
});
