/**
 * What kind of item a product is, so the prompt asks for the right change.
 * tops: shirts and t-shirts. outerwear: jackets, hoodies, coats. bottoms: trousers, joggers, shorts, skirts.
 * one-pieces: dresses and jumpsuits. headwear: caps and hats. eyewear: glasses and sunglasses.
 */
export type Category = "tops" | "outerwear" | "bottoms" | "one-pieces" | "headwear" | "eyewear";

/** Image types the SDK accepts and returns. */
export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

/** Raw image bytes plus the type they were detected as. */
export interface ImageData {
  data: Uint8Array;
  mimeType: ImageMime;
}

/** One product to put on the person. */
export interface TryOnItem {
  /** The product photo. */
  image: ImageData;
  category: Category;
}

/** What a provider needs to dress a person in one or more items. */
export interface TryOnRequest {
  /** The customer's photo. */
  person: ImageData;
  /** The products to wear together, in order. At least one. The handler guarantees they do not clash. */
  items: TryOnItem[];
}

/** A provider's answer. */
export interface TryOnResult {
  image: ImageData;
  /** Provider name, for example "gemini". */
  provider: string;
  /** The model that made the image, when the provider reports it. */
  model?: string;
  elapsedMs: number;
}

/** Options for a single call. */
export interface CallOptions {
  /** Cancels the call. The provider also applies its own timeout. */
  signal?: AbortSignal;
}

/**
 * The provider contract. A provider turns two images into one.
 * It reads and manages its own credentials. Nothing else in the SDK sees them.
 */
export interface TryOnProvider {
  readonly name: string;
  tryOn(request: TryOnRequest, options?: CallOptions): Promise<TryOnResult>;
}

/** A product the shopper can pick. */
export interface Product {
  id: string;
  name: string;
  category?: Category;
  /** Public URL of a thumbnail the page can show. Never used for generation. */
  thumbnailUrl?: string;
  /** The product photo sent to the provider. Bytes, or a function that loads them on first use. */
  image: ImageData | (() => Promise<ImageData>);
}

/** The shape of a product the page may see. */
export interface PublicProduct {
  id: string;
  name: string;
  category: Category;
  thumbnailUrl?: string;
}

/** The answer sent to the page. */
export interface TryOnResponse {
  /** The result as a data URL, ready for an img tag. */
  image: string;
  mimeType: ImageMime;
  provider: string;
  elapsedMs: number;
}

/** Minimal logger. Never receives images, keys or personal data. */
export interface Logger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}
