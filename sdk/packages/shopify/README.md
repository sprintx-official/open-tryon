# @open-tryon/shopify

Server helpers for a Shopify app that adds a "Try it on" button. Framework-neutral, no runtime dependencies besides `@open-tryon/core`.

```ts
import { MemoryShopStore, createShopifyProxy } from "@open-tryon/shopify";
import { createOpenAIProvider } from "@open-tryon/openai";

const proxy = createShopifyProxy({
  clientSecret: process.env.SHOPIFY_API_SECRET!,
  encryptionKey: process.env.TRYON_SECRET_KEY!, // 64 hex characters
  store: new MemoryShopStore(),                  // use a database in production
  createProvider: (storeOwnersKey) => createOpenAIProvider({ apiKey: storeOwnersKey }),
});

// in your app proxy route:
// const { status, body } = await proxy({ method: req.method, rawQuery: rawQueryString, body: await req.json() });
```

It checks Shopify's app proxy signature, gets product photos from the Admin API by id (only `cdn.shopify.com` images), and runs the try-on with the store owner's own key. **Shopify ends an app proxy request after 60 seconds**, and a real try-on can take longer. Use `createAsyncShopifyProxy` (`start` answers at once with a job id, `status` is polled by the page) instead of `createShopifyProxy` for real providers. Status: prototype. A full example app is in `sdk/examples/tryon-prototype`.
