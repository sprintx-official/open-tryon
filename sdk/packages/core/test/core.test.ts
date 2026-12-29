import { describe, expect, it, vi } from "vitest";
import {
  TryOnError,
  buildPrompt,
  createMockProvider,
  createTryOnHandler,
  decodePhoto,
  providerFetch,
  sniffMime,
  toHttpError,
  type TryOnProvider,
} from "../src/index.js";
import { jpegImage, pngImage, photoDataUrl, JPEG } from "./helpers.js";

const products = [
  { id: "black-tee", name: "Black T-shirt", image: pngImage },
  { id: "lazy", name: "Lazy", category: "bottoms" as const, image: async () => pngImage },
];

describe("images", () => {
  it("detects the real type from the bytes", () => {
    expect(sniffMime(JPEG)).toBe("image/jpeg");
    expect(sniffMime(pngImage.data)).toBe("image/png");
    expect(sniffMime(new Uint8Array([1, 2, 3]))).toBeUndefined();
  });

  it("ignores the claimed type and rejects non-images", () => {
    expect(decodePhoto(photoDataUrl(JPEG, "image/png"), 1000).mimeType).toBe("image/jpeg");
    expect(() => decodePhoto(photoDataUrl(new Uint8Array([1, 2, 3, 4])), 1000)).toThrowError(/JPG, PNG or WebP/);
    expect(() => decodePhoto("not base64 !!", 1000)).toThrowError(TryOnError);
    expect(() => decodePhoto(undefined, 1000)).toThrowError(/upload a photo/);
  });

  it("rejects photos over the limit", () => {
    const big = new Uint8Array(5000);
    big.set(JPEG);
    try {
      decodePhoto(photoDataUrl(big), 1000);
      expect.unreachable();
    } catch (e) {
      expect((e as TryOnError).code).toBe("PHOTO_TOO_LARGE");
    }
  });
});

describe("handler", () => {
  it("lists products without garment bytes", () => {
    const handler = createTryOnHandler({ provider: createMockProvider(), products });
    expect(handler.listProducts()).toEqual([
      { id: "black-tee", name: "Black T-shirt", category: "tops" },
      { id: "lazy", name: "Lazy", category: "bottoms" },
    ]);
  });

  it("runs the provider and returns a data URL", async () => {
    const handler = createTryOnHandler({ provider: createMockProvider(), products });
    const out = await handler.tryOn({ productId: "black-tee", photo: photoDataUrl() });
    expect(out.image.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(out.provider).toBe("mock");
  });

  it("passes person, garment and category to the provider", async () => {
    const seen = vi.fn();
    const provider: TryOnProvider = {
      name: "spy",
      async tryOn(request) {
        seen(request);
        return { image: jpegImage, provider: "spy", elapsedMs: 1 };
      },
    };
    const handler = createTryOnHandler({ provider, products });
    await handler.tryOn({ productId: "lazy", photo: photoDataUrl() });
    const request = seen.mock.calls[0]![0];
    expect(request.items).toEqual([{ image: pngImage, category: "bottoms" }]);
    expect(request.person.mimeType).toBe("image/jpeg");
  });

  it("runs several items together in the order picked, and still accepts one productId", async () => {
    const seen = vi.fn();
    const provider: TryOnProvider = {
      name: "spy",
      async tryOn(request) {
        seen(request);
        return { image: jpegImage, provider: "spy", elapsedMs: 1 };
      },
    };
    const handler = createTryOnHandler({
      provider,
      products: [
        ...products,
        { id: "cap", name: "Cap", category: "headwear" as const, image: pngImage },
        { id: "hoodie", name: "Hoodie", category: "outerwear" as const, image: pngImage },
      ],
    });
    await handler.tryOn({ productIds: ["hoodie", "lazy", "cap"], photo: photoDataUrl() });
    expect(seen.mock.calls[0]![0].items.map((i: { category: string }) => i.category)).toEqual(["outerwear", "bottoms", "headwear"]);
    await handler.tryOn({ productId: "cap", photo: photoDataUrl() });
    expect(seen.mock.calls[1]![0].items).toHaveLength(1);
  });

  it("rejects clashing, repeated, empty and too many items before calling the provider", async () => {
    const tryOn = vi.fn();
    const handler = createTryOnHandler({
      provider: { name: "x", tryOn },
      maxItems: 2,
      products: [
        { id: "a", name: "A", category: "tops" as const, image: pngImage },
        { id: "b", name: "B", category: "tops" as const, image: pngImage },
        { id: "dress", name: "Dress", category: "one-pieces" as const, image: pngImage },
        { id: "pants", name: "Pants", category: "bottoms" as const, image: pngImage },
        { id: "cap", name: "Cap", category: "headwear" as const, image: pngImage },
      ],
    });
    const photo = photoDataUrl();
    await expect(handler.tryOn({ productIds: ["a", "b"], photo })).rejects.toThrow(/only one shirt/);
    await expect(handler.tryOn({ productIds: ["a", "a"], photo })).rejects.toThrow(/only one shirt/);
    await expect(handler.tryOn({ productIds: ["dress", "pants"], photo })).rejects.toThrow(/dress/);
    await expect(handler.tryOn({ productIds: ["a", "pants", "cap"], photo })).rejects.toThrow(/up to 2/);
    await expect(handler.tryOn({ productIds: [], photo })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(handler.tryOn({ productIds: ["a", 7], photo })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(handler.tryOn({ productIds: ["a", "nope"], photo })).rejects.toMatchObject({ code: "UNKNOWN_PRODUCT" });
    expect(tryOn).not.toHaveBeenCalled();
  });

  it("rejects unknown and missing products before calling the provider", async () => {
    const tryOn = vi.fn();
    const handler = createTryOnHandler({ provider: { name: "x", tryOn }, products });
    await expect(handler.tryOn({ productId: "nope", photo: photoDataUrl() })).rejects.toMatchObject({ code: "UNKNOWN_PRODUCT" });
    await expect(handler.tryOn({ productId: 5, photo: photoDataUrl() })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(tryOn).not.toHaveBeenCalled();
  });

  it("limits how many run at once", async () => {
    const handler = createTryOnHandler({ provider: createMockProvider({ delayMs: 50 }), products, maxConcurrent: 1 });
    const first = handler.tryOn({ productId: "black-tee", photo: photoDataUrl() });
    await expect(handler.tryOn({ productId: "black-tee", photo: photoDataUrl() })).rejects.toMatchObject({ code: "BUSY" });
    await first;
    await expect(handler.tryOn({ productId: "black-tee", photo: photoDataUrl() })).resolves.toBeDefined();
  });

  it("logs without the photo or the result", async () => {
    const info = vi.fn();
    const handler = createTryOnHandler({ provider: createMockProvider(), products, logger: { info, warn: vi.fn(), error: vi.fn() } });
    await handler.tryOn({ productId: "black-tee", photo: photoDataUrl() });
    expect(JSON.stringify(info.mock.calls)).not.toContain("base64");
  });

  it("refuses an empty or duplicate catalog", () => {
    expect(() => createTryOnHandler({ provider: createMockProvider(), products: [] })).toThrow();
    expect(() => createTryOnHandler({ provider: createMockProvider(), products: [products[0]!, products[0]!] })).toThrow(/Duplicate/);
  });
});

describe("errors", () => {
  it("maps codes to statuses and hides unknown errors", () => {
    expect(toHttpError(new TryOnError("UNKNOWN_PRODUCT", "x")).status).toBe(404);
    expect(toHttpError(new TryOnError("RATE_LIMITED", "x")).status).toBe(429);
    const hidden = toHttpError(new Error("secret internals sk-123"));
    expect(hidden.status).toBe(500);
    expect(JSON.stringify(hidden.body)).not.toContain("sk-123");
  });

  it("providerFetch maps statuses and timeouts, and never copies the provider body", async () => {
    const f = (status: number, body = "KEY-LEAK") => (async () => new Response(body, { status })) as unknown as typeof fetch;
    await expect(providerFetch("p", f(429), "http://x", {}, 1000)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(providerFetch("p", f(402), "http://x", {}, 1000)).rejects.toMatchObject({ code: "NO_CREDIT", status: 402 });
    await expect(providerFetch("p", f(403), "http://x", {}, 1000)).rejects.toMatchObject({ code: "CONFIG_MISSING_KEY" });
    await expect(providerFetch("p", f(500), "http://x", {}, 1000)).rejects.toMatchObject({ code: "PROVIDER_FAILED" });
    const err = await providerFetch("p", f(400), "http://x", {}, 1000).catch((e) => e);
    expect(err.message).not.toContain("KEY-LEAK");
    const slow = ((_: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))))) as unknown as typeof fetch;
    await expect(providerFetch("p", slow, "http://x", {}, 20)).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
  });

  it("prompt asks for the right change per category", () => {
    expect(buildPrompt("bottoms")).toContain("trousers");
    expect(buildPrompt()).toContain("shirt");
    expect(buildPrompt("outerwear")).toContain("hoodie");
    expect(buildPrompt("headwear")).toContain("on their head");
    expect(buildPrompt("eyewear")).toContain("glasses");
    const outfit = buildPrompt(["outerwear", "bottoms", "headwear"]);
    expect(outfit).toContain("Image 2 is a jacket");
    expect(outfit).toContain("Image 3 is trousers");
    expect(outfit).toContain("Image 4 is a cap");
    expect(outfit).toContain("together");
    for (const c of ["tops", "outerwear", "bottoms", "one-pieces", "headwear", "eyewear"] as const) {
      expect(buildPrompt(c)).toContain("exactly the same");
    }
  });
});

describe("diagnostics", () => {
  it("names the network failure without leaking anything", async () => {
    const down = (async () => {
      throw Object.assign(new TypeError("fetch failed https://x/?key=SECRET"), { cause: Object.assign(new Error("boom"), { code: "ENOTFOUND" }) });
    }) as unknown as typeof fetch;
    const err = (await providerFetch("Gemini", down, "http://x", {}, 1000).catch((e: unknown) => e)) as TryOnError;
    expect(err.message).toContain("ENOTFOUND");
    expect(err.message).not.toContain("SECRET");
  });

  it("treats a 400 about an invalid key as a rejected key, not a bad photo", async () => {
    const body = JSON.stringify({ error: { code: 400, status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } });
    const f = (async () => new Response(body, { status: 400 })) as unknown as typeof fetch;
    await expect(providerFetch("Gemini", f, "http://x", {}, 1000)).rejects.toMatchObject({ code: "CONFIG_MISSING_KEY" });
    const other = (async () => new Response('{"error":{"status":"INVALID_ARGUMENT"}}', { status: 400 })) as unknown as typeof fetch;
    await expect(providerFetch("Gemini", other, "http://x", {}, 1000)).rejects.toMatchObject({ code: "PROVIDER_REFUSED" });
  });

  it("retries once when the connection could not even be opened, and not for other failures", async () => {
    let calls = 0;
    const flaky = (async () => {
      calls += 1;
      if (calls === 1) throw Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("t"), { code: "UND_ERR_CONNECT_TIMEOUT" }) });
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;
    expect((await providerFetch("p", flaky, "http://x", {}, 1000)).status).toBe(200);
    expect(calls).toBe(2);

    let other = 0;
    const reset = (async () => {
      other += 1;
      throw Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("r"), { code: "ECONNRESET" }) });
    }) as unknown as typeof fetch;
    await expect(providerFetch("p", reset, "http://x", {}, 1000)).rejects.toMatchObject({ code: "PROVIDER_FAILED" });
    expect(other).toBe(1);
  });

  it("keeps the vendor's reason for logs, masks keys, and keeps it out of the message", async () => {
    const body = JSON.stringify({ error: { code: 429, message: "You exceeded your current quota, limit: 0, model: x. key AIza" + "B".repeat(30), status: "RESOURCE_EXHAUSTED" } });
    const f = (async () => new Response(body, { status: 429 })) as unknown as typeof fetch;
    const err = (await providerFetch("Gemini", f, "http://x", {}, 1000).catch((e: unknown) => e)) as TryOnError;
    expect(err.code).toBe("RATE_LIMITED");
    expect(err.detail).toContain("limit: 0");
    expect(err.detail).not.toContain("AIza");
    expect(err.message).not.toContain("limit: 0");
  });
});
