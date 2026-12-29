import { TryOnError } from "./errors.js";
import type { ImageData, ImageMime } from "./types.js";

/**
 * Finds the real image type from the first bytes. The type the client claims is never trusted.
 * @param bytes - The file content.
 * @returns The image type, or undefined when it is not a JPEG, PNG or WebP.
 */
export function sniffMime(bytes: Uint8Array): ImageMime | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return undefined;
}

/**
 * Reads a photo sent by the page, as a data URL or plain base64, and checks it.
 * @param value - `data:image/...;base64,...` or bare base64.
 * @param maxBytes - Largest allowed photo.
 * @returns The photo bytes with the detected type.
 * @throws TryOnError INVALID_INPUT when it is not a JPEG, PNG or WebP, PHOTO_TOO_LARGE when it is over the limit.
 */
export function decodePhoto(value: unknown, maxBytes: number): ImageData {
  if (typeof value !== "string" || value.length === 0) {
    throw new TryOnError("INVALID_INPUT", "Please upload a photo.");
  }
  const base64 = value.startsWith("data:") ? value.slice(value.indexOf(",") + 1) : value;
  if (base64.length > Math.ceil((maxBytes * 4) / 3) + 8) {
    throw new TryOnError("PHOTO_TOO_LARGE", "That photo is too big. Use one under " + Math.round(maxBytes / 1048576) + " MB.");
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new TryOnError("INVALID_INPUT", "We couldn't read that file. Please upload a JPG, PNG or WebP photo.");
  }
  const data = new Uint8Array(Buffer.from(base64, "base64"));
  if (data.length > maxBytes) {
    throw new TryOnError("PHOTO_TOO_LARGE", "That photo is too big. Use one under " + Math.round(maxBytes / 1048576) + " MB.");
  }
  const mimeType = sniffMime(data);
  if (!mimeType) {
    throw new TryOnError("INVALID_INPUT", "We couldn't read that file. Please upload a JPG, PNG or WebP photo.");
  }
  return { data, mimeType };
}

/**
 * Turns image bytes into a data URL for an img tag.
 * @param image - The image.
 * @returns A `data:` URL.
 */
export function toDataUrl(image: ImageData): string {
  return `data:${image.mimeType};base64,${Buffer.from(image.data).toString("base64")}`;
}

/**
 * Reads an image file from disk, for example to build a product catalog.
 * @param path - File path.
 * @returns The image bytes with the detected type.
 * @throws TryOnError INVALID_INPUT when the file is not a JPEG, PNG or WebP.
 */
export async function loadImageFile(path: string): Promise<ImageData> {
  const { readFile } = await import("node:fs/promises");
  const data = new Uint8Array(await readFile(path));
  const mimeType = sniffMime(data);
  if (!mimeType) throw new TryOnError("INVALID_INPUT", `${path} is not a JPEG, PNG or WebP image.`);
  return { data, mimeType };
}
