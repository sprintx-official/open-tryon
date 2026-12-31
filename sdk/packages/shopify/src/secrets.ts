import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function keyFrom(hex: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("The encryption key must be 64 hex characters (32 bytes).");
  return Buffer.from(hex, "hex");
}

/**
 * Encrypts a secret (such as a store owner's OpenAI key) for storage. AES-256-GCM, random nonce.
 * @param plain - The secret.
 * @param keyHex - 64 hex characters from your environment (TRYON_SECRET_KEY). Never store it next to the data.
 * @returns A text blob safe to put in a database.
 */
export function encryptSecret(plain: string, keyHex: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(keyHex), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/**
 * Decrypts a blob made by {@link encryptSecret}.
 * @param blob - The stored text.
 * @param keyHex - The same 64 hex characters.
 * @returns The secret.
 * @throws Error when the blob was changed or the key is wrong.
 */
export function decryptSecret(blob: string, keyHex: string): string {
  const [version, iv, tag, data] = blob.split(".");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Unknown secret format.");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(keyHex), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
