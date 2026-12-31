import { describe, expect, it, vi } from "vitest";
import {
  categoryFromProduct,
  decryptSecret,
  downloadShopifyImage,
  encryptSecret,
  loadShopifyProduct,
  toProductGid,
} from "../src/index.js";

const KEY = "ab".repeat(32);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("secrets", () => {
  it("round-trips and detects changes", () => {
    const secret = ["zz", "not", "a", "real", "value"].join("-");
    const blob = encryptSecret(secret, KEY);
    expect(blob).not.toContain(secret);
    expect(decryptSecret(blob, KEY)).toBe(secret);
    expect(encryptSecret(secret, KEY)).not.toBe(blob);
    expect(() => decryptSecret(blob.slice(0, -2) + "AA", KEY)).toThrow();
    expect(() => decryptSecret(blob, "cd".repeat(32))).toThrow();
    expect(() => encryptSecret("x", "short")).toThrow(/64 hex/);
  });
});

describe("categories", () => {
  it("guesses from type, title and tags", () => {
    expect(categoryFromProduct({ productType: "Hoodies" })).toBe("outerwear");
    expect(categoryFromProduct({ title: "Slim Fit Chinos" })).toBe("bottoms");
    expect(categoryFromProduct({ title: "Classic White T-Shirt" })).toBe("tops");
    expect(categoryFromProduct({ title: "Baseball Cap" })).toBe("headwear");
    expect(categoryFromProduct({ title: "Round Sunglasses" })).toBe("eyewear");
    expect(categoryFromProduct({ title: "Summer Dress" })).toBe("one-pieces");
    expect(categoryFromProduct({ title: "Gift card" })).toBeUndefined();
  });

  it("lets a tag override the guess or switch try-on off", () => {
    expect(categoryFromProduct({ title: "Cap Sleeve Shirt", tags: ["tryon:tops"] })).toBe("tops");
    expect(categoryFromProduct({ title: "Black Hoodie", tags: ["tryon:off"] })).toBeUndefined();
    expect(categoryFromProduct({ title: "Black Hoodie", tags: ["tryon:nonsense"] })).toBe("outerwear");
  });
});

describe("product ids", () => {
  it("accepts numeric ids and product gids only", () => {
    expect(toProductGid("123")).toBe("gid://shopify/Product/123");
    expect(toProductGid(123)).toBe("gid://shopify/Product/123");
    expect(toProductGid("gid://shopify/Product/9")).toBe("gid://shopify/Product/9");
    for (const bad of ["abc", "1; drop", "gid://shopify/Order/1", "", undefined, {}, "1".repeat(30)]) {
      expect(() => toProductGid(bad)).toThrow(/pick a product/);
    }
  });
});

const productJson = (nodes: unknown[], extra: object = {}) =>
  new Response(JSON.stringify({ data: { product: { id: "gid://shopify/Product/1", title: "Black Hoodie", productType: "Hoodie", tags: [], media: { nodes }, ...extra } } }));

describe("loading a product from Shopify", () => {
  const api = (f: unknown) => ({ shop: "demo.myshopify.com", accessToken: "token-value", fetch: f as typeof fetch });

  it("asks the right store with the token, and picks the first READY image", async () => {
    const f = vi.fn(async (url: string) =>
      url.includes("graphql")
        ? productJson([{ status: "PROCESSING", image: null }, { status: "READY", image: { url: "https://cdn.shopify.com/s/a.png" } }, { status: "READY", image: { url: "https://cdn.shopify.com/s/b.png" } }])
        : new Response(PNG),
    );
    const product = await loadShopifyProduct("1", api(f));
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://demo.myshopify.com/admin/api/2026-10/graphql.json");
    expect((init.headers as Record<string, string>)["x-shopify-access-token"]).toBe("token-value");
    expect(JSON.parse(init.body as string).variables.id).toBe("gid://shopify/Product/1");
    expect(product).toMatchObject({ name: "Black Hoodie", category: "outerwear" });
    const image = await (product.image as () => Promise<{ mimeType: string }>)();
    expect(image.mimeType).toBe("image/png");
    expect(f.mock.calls[1]![0]).toBe("https://cdn.shopify.com/s/a.png");
  });

  it("refuses unknown stores before any network call", async () => {
    const f = vi.fn();
    await expect(loadShopifyProduct("1", { ...api(f), shop: "evil.com/x#" })).rejects.toThrow(/Unknown store/);
    expect(f).not.toHaveBeenCalled();
  });

  it("maps missing product, rejected token, no photo and unsupported items", async () => {
    const nothing = async () => new Response(JSON.stringify({ data: { product: null } }));
    await expect(loadShopifyProduct("1", api(nothing))).rejects.toMatchObject({ code: "UNKNOWN_PRODUCT" });
    const denied = async () => new Response("{}", { status: 401 });
    await expect(loadShopifyProduct("1", api(denied))).rejects.toMatchObject({ code: "CONFIG_MISSING_KEY" });
    const noPhoto = async () => productJson([{ status: "PROCESSING", image: null }]);
    await expect(loadShopifyProduct("1", api(noPhoto))).rejects.toThrow(/no photo/);
    const giftCard = async () => productJson([{ status: "READY", image: { url: "https://cdn.shopify.com/a.png" } }], { title: "Gift card", productType: "" });
    await expect(loadShopifyProduct("1", api(giftCard))).rejects.toThrow(/not available/);
    const down = async () => {
      throw new Error("offline");
    };
    await expect(loadShopifyProduct("1", api(down))).rejects.toMatchObject({ code: "PROVIDER_FAILED" });
  });
});

describe("downloading a product photo", () => {
  it("only fetches https images from cdn.shopify.com", async () => {
    const f = vi.fn(async () => new Response(PNG));
    for (const bad of ["http://cdn.shopify.com/a.png", "https://evil.com/a.png", "https://cdn.shopify.com.evil.com/a.png", "https://user:pw@cdn.shopify.com/a.png", "https://169.254.169.254/latest", "not a url"]) {
      await expect(downloadShopifyImage(bad, f as unknown as typeof fetch)).rejects.toMatchObject({ code: "PROVIDER_FAILED" });
    }
    expect(f).not.toHaveBeenCalled();
    expect((await downloadShopifyImage("https://cdn.shopify.com/a.png", f as unknown as typeof fetch)).mimeType).toBe("image/png");
  });

  it("rejects non-images, errors and huge files", async () => {
    const text = (async () => new Response("<html>")) as unknown as typeof fetch;
    await expect(downloadShopifyImage("https://cdn.shopify.com/a", text)).rejects.toThrow(/not a JPEG/);
    const notFound = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    await expect(downloadShopifyImage("https://cdn.shopify.com/a", notFound)).rejects.toThrow(/Could not download/);
    const huge = (async () => new Response(PNG, { headers: { "content-length": String(50 * 1024 * 1024) } })) as unknown as typeof fetch;
    await expect(downloadShopifyImage("https://cdn.shopify.com/a", huge)).rejects.toThrow(/too big/);
  });
});
