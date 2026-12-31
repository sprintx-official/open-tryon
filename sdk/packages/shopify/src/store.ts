/** What we keep for each store that installed the app. Secrets are stored already encrypted. */
export interface ShopRecord {
  /** `name.myshopify.com`. */
  shop: string;
  /** The Admin API access token, encrypted with `encryptSecret`. */
  accessTokenEncrypted: string;
  /** The store owner's OpenAI key, encrypted with `encryptSecret`. Missing until the owner adds it. */
  openaiKeyEncrypted?: string;
  /** Set by the owner to switch try-on off for the whole store. */
  enabled?: boolean;
}

/** Where store records live. Use a database in production; {@link MemoryShopStore} is for tests and the prototype. */
export interface ShopStore {
  get(shop: string): Promise<ShopRecord | undefined>;
  put(record: ShopRecord): Promise<void>;
  delete(shop: string): Promise<void>;
}

/** A store in memory. Everything is lost on restart. Not for production. */
export class MemoryShopStore implements ShopStore {
  private readonly records = new Map<string, ShopRecord>();

  async get(shop: string): Promise<ShopRecord | undefined> {
    return this.records.get(shop);
  }

  async put(record: ShopRecord): Promise<void> {
    this.records.set(record.shop, record);
  }

  async delete(shop: string): Promise<void> {
    this.records.delete(shop);
  }
}
