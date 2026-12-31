import { TryOnError, sniffMime, type ImageData, type Product } from "@open-tryon/core";
import { categoryFromProduct } from "./category.js";

const SHOP_DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

const QUERY = `query TryOnProduct($id: ID!) {
  product(id: $id) {
    id
    title
    productType
    tags
    media(first: 20) {
      nodes {
        ... on MediaImage {
          status
          image { url }
        }
      }
    }
  }
}`;

/** Settings for {@link loadShopifyProduct}. */
export interface ShopifyApiOptions {
  /** The store, for example `demo-store.myshopify.com`. Must come from a verified proxy request. */
  shop: string;
  /** The store's Admin API access token (needs the `read_products` scope). */
  accessToken: string;
  /** Admin API version. Default "2026-10". Shopify retires old versions, so keep it current. */
  apiVersion?: string;
  /** For tests. */
  fetch?: typeof fetch;
}

interface ProductResponse {
  data?: {
    product?: {
      id: string;
      title: string;
      productType?: string;
      tags?: string[];
      media?: { nodes?: { status?: string; image?: { url?: string } | null }[] };
    } | null;
  };
  errors?: unknown;
}

/**
 * Turns a numeric id or a `gid://shopify/Product/123` into a Shopify product id.
 * @param value - What the page sent.
 * @returns The global id.
 * @throws TryOnError INVALID_INPUT when it is not a product id.
 */
export function toProductGid(value: unknown): string {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text === "string" && /^[0-9]{1,20}$/.test(text)) return `gid://shopify/Product/${text}`;
  if (typeof text === "string" && /^gid:\/\/shopify\/Product\/[0-9]{1,20}$/.test(text)) return text;
  throw new TryOnError("INVALID_INPUT", "Please pick a product.");
}

/**
 * Downloads a product photo. Only https links on Shopify's own image server are allowed, so a changed link can never make our server fetch other addresses.
 * @param url - The image URL from the Admin API.
 * @param doFetch - The fetch function.
 * @returns The image bytes with the detected type.
 * @throws TryOnError PROVIDER_FAILED when the host is not allowed, the download fails or the file is not an image.
 */
export async function downloadShopifyImage(url: string, doFetch: typeof fetch = fetch): Promise<ImageData> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new TryOnError("PROVIDER_FAILED", "The product photo link is not valid.");
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "cdn.shopify.com" || parsed.username || parsed.password) {
    throw new TryOnError("PROVIDER_FAILED", "The product photo is not hosted by Shopify.");
  }
  let response: Response;
  try {
    response = await doFetch(parsed.toString(), { redirect: "error", signal: AbortSignal.timeout(30_000) });
  } catch (cause) {
    throw new TryOnError("PROVIDER_FAILED", "Could not download the product photo.", { cause });
  }
  if (!response.ok) throw new TryOnError("PROVIDER_FAILED", "Could not download the product photo.");
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_IMAGE_BYTES) throw new TryOnError("PROVIDER_FAILED", "The product photo is too big.");
  const data = new Uint8Array(await response.arrayBuffer());
  if (data.length > MAX_IMAGE_BYTES) throw new TryOnError("PROVIDER_FAILED", "The product photo is too big.");
  const mimeType = sniffMime(data);
  if (!mimeType) throw new TryOnError("PROVIDER_FAILED", "The product photo is not a JPEG, PNG or WebP image.");
  return { data, mimeType };
}

/**
 * Asks Shopify for one product and returns it as a try-on {@link Product}. The photo is downloaded only when a try-on runs.
 * Picks the first READY image in the product's media order. The item type comes from {@link categoryFromProduct}.
 * @param productId - Numeric id or product gid, from the page. Treated as untrusted.
 * @param options - Store, token and API version.
 * @returns A product the core handler can use.
 * @throws TryOnError UNKNOWN_PRODUCT when the store has no such product, INVALID_INPUT when try-on is off or unsupported for it, PROVIDER_FAILED when Shopify cannot be reached, CONFIG_MISSING_KEY when the token is rejected.
 */
export async function loadShopifyProduct(productId: unknown, options: ShopifyApiOptions): Promise<Product> {
  const gid = toProductGid(productId);
  if (!SHOP_DOMAIN.test(options.shop)) throw new TryOnError("INVALID_INPUT", "Unknown store.");
  const doFetch = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await doFetch(`https://${options.shop}/admin/api/${options.apiVersion ?? "2026-10"}/graphql.json`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-shopify-access-token": options.accessToken },
      body: JSON.stringify({ query: QUERY, variables: { id: gid } }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (cause) {
    throw new TryOnError("PROVIDER_FAILED", "Could not reach Shopify. Please try again.", { cause });
  }
  if (response.status === 401 || response.status === 403) {
    throw new TryOnError("CONFIG_MISSING_KEY", "Shopify rejected the app's access. The store owner may need to reinstall the app.");
  }
  if (!response.ok) throw new TryOnError("PROVIDER_FAILED", `Shopify failed (HTTP ${response.status}). Please try again.`);
  const json = (await response.json()) as ProductResponse;
  const product = json.data?.product;
  if (json.errors || !product) throw new TryOnError("UNKNOWN_PRODUCT", "We couldn't find that product.");
  const category = categoryFromProduct({ title: product.title, productType: product.productType, tags: product.tags });
  if (!category) throw new TryOnError("INVALID_INPUT", "Try-on is not available for this product.");
  const url = (product.media?.nodes ?? []).find((node) => node.status === "READY" && node.image?.url)?.image?.url;
  if (!url) throw new TryOnError("INVALID_INPUT", "This product has no photo we can use.");
  return { id: product.id, name: product.title, category, image: () => downloadShopifyImage(url, doFetch) };
}
