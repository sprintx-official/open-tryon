import type { ImageData } from "../src/index.js";

export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);

export const jpegImage: ImageData = { data: JPEG, mimeType: "image/jpeg" };
export const pngImage: ImageData = { data: PNG, mimeType: "image/png" };

export const photoDataUrl = (bytes: Uint8Array = JPEG, mime = "image/jpeg") =>
  `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
