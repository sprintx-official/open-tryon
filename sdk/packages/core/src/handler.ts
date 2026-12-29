import { TryOnError } from "./errors.js";
import { describeNetworkError } from "./http.js";
import { decodePhoto, toDataUrl } from "./image.js";
import { validateCombination } from "./combine.js";
import type { CallOptions, Category, ImageData, Logger, Product, PublicProduct, TryOnItem, TryOnProvider, TryOnResponse } from "./types.js";

/** Settings for {@link createTryOnHandler}. */
export interface HandlerOptions {
  provider: TryOnProvider;
  /** The products a shopper can pick. Ids must be unique. */
  products: Product[];
  /** Largest accepted photo. Default 8 MB. */
  maxPhotoBytes?: number;
  /** Most items worn together in one try-on. Default 5. */
  maxItems?: number;
  /** How many try-ons may run at once. More get a BUSY error. Protects your spend. Default 4. */
  maxConcurrent?: number;
  logger?: Logger;
}

/** What the page sends. Both fields are untrusted. */
export interface TryOnInput {
  /** The products to wear together: an array of product ids. */
  productIds?: unknown;
  /** A single product id. Same as `productIds: [id]`. */
  productId?: unknown;
  /** A data URL or base64 string of the shopper's photo. */
  photo: unknown;
}

/** The framework-neutral core every adapter wraps. */
export interface TryOnHandler {
  /** Products for the picker. Never includes the garment photo bytes. */
  listProducts(): PublicProduct[];
  /** Validates the input, runs the provider, returns the result image as a data URL. */
  tryOn(input: TryOnInput, options?: CallOptions): Promise<TryOnResponse>;
}

/**
 * Builds the handler that Express, Next.js and NestJS adapters use.
 * @param options - Provider, products and limits.
 * @returns The handler.
 * @throws Error when product ids repeat or the list is empty.
 */
export function createTryOnHandler(options: HandlerOptions): TryOnHandler {
  const { provider, products, logger } = options;
  const maxPhotoBytes = options.maxPhotoBytes ?? 8 * 1024 * 1024;
  const maxConcurrent = options.maxConcurrent ?? 4;
  const maxItems = options.maxItems ?? 5;
  if (products.length === 0) throw new Error("createTryOnHandler needs at least one product.");
  const byId = new Map<string, Product>();
  for (const product of products) {
    if (byId.has(product.id)) throw new Error(`Duplicate product id: ${product.id}`);
    byId.set(product.id, product);
  }
  const loaded = new Map<string, ImageData>();
  let active = 0;

  async function garmentFor(product: Product): Promise<ImageData> {
    const cached = loaded.get(product.id);
    if (cached) return cached;
    const image = typeof product.image === "function" ? await product.image() : product.image;
    loaded.set(product.id, image);
    return image;
  }

  return {
    listProducts() {
      return products.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category ?? "tops",
        ...(p.thumbnailUrl ? { thumbnailUrl: p.thumbnailUrl } : {}),
      }));
    },

    async tryOn(input, callOptions) {
      const ids = Array.isArray(input.productIds) ? input.productIds : input.productId !== undefined ? [input.productId] : [];
      if (ids.length === 0 || ids.some((id) => typeof id !== "string")) throw new TryOnError("INVALID_INPUT", "Please pick at least one item.");
      const chosen: Product[] = [];
      for (const id of ids as string[]) {
        const product = byId.get(id);
        if (!product) throw new TryOnError("UNKNOWN_PRODUCT", "We couldn't find that product.");
        chosen.push(product);
      }
      const categories: Category[] = chosen.map((p) => p.category ?? "tops");
      validateCombination(categories, maxItems);
      const person = decodePhoto(input.photo, maxPhotoBytes);
      if (active >= maxConcurrent) throw new TryOnError("BUSY", "We are busy right now. Please try again in a minute.");
      active += 1;
      const started = Date.now();
      const productIds = chosen.map((p) => p.id);
      try {
        const items: TryOnItem[] = [];
        for (const [index, product] of chosen.entries()) items.push({ image: await garmentFor(product), category: categories[index]! });
        const result = await provider.tryOn({ person, items }, callOptions);
        logger?.info("tryon.done", { provider: provider.name, productIds, elapsedMs: Date.now() - started });
        return {
          image: toDataUrl(result.image),
          mimeType: result.image.mimeType,
          provider: result.provider,
          elapsedMs: result.elapsedMs,
        };
      } catch (error) {
        logger?.error("tryon.failed", {
          provider: provider.name,
          productIds,
          code: error instanceof TryOnError ? error.code : "INTERNAL",
          ...(error instanceof TryOnError && error.cause ? { reason: describeNetworkError(error.cause) } : {}),
          ...(error instanceof TryOnError && error.detail ? { detail: error.detail } : {}),
          elapsedMs: Date.now() - started,
        });
        throw error;
      } finally {
        active -= 1;
      }
    },
  };
}
