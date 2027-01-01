# open-tryon SDK

TypeScript SDK for virtual try-on. A shopper picks a product, uploads a photo, and gets back an image of themselves wearing it. The image comes from an AI image model you choose.

> **Status: phase 1.** Provider #1 is OpenAI (ChatGPT image models). Gemini (Nano Banana) and OpenRouter plug into the same interface, and so can any other model (for example FASHN) later. Adapters: Express, Next.js, NestJS. Not published to npm yet (see [docs/publishing.md](docs/publishing.md)).

| Package | What it is |
|---|---|
| [`@open-tryon/core`](packages/core) | Provider contract, product handler, photo validation, errors |
| [`@open-tryon/openai`](packages/openai) | **Provider #1:** OpenAI image provider |
| [`@open-tryon/gemini`](packages/gemini) | Gemini / Nano Banana provider |
| [`@open-tryon/openrouter`](packages/openrouter) | OpenRouter: many image models with one key |
| [`@open-tryon/shopify`](packages/shopify) | Shopify helpers: proxy signature check, product photos, per-store settings (prototype) |
| [`@open-tryon/express`](packages/express) | Express router |
| [`@open-tryon/next`](packages/next) | Next.js App Router route handlers |
| [`@open-tryon/nestjs`](packages/nestjs) | NestJS module |

It runs on **your** server with **your** API keys. It is not a hosted service. Providers use plain `fetch`, so there are no vendor SDKs to install.

## How it fits together

```
page  ->  adapter (express | next | nestjs)  ->  createTryOnHandler  ->  provider (gemini | openai | yours)
                  GET  /  -> products               validates the photo, picks the garment,
                  POST /  -> try-on                 limits concurrency, maps errors
```

## Quick start (Express)

```ts
import express from "express";
import { createTryOnHandler, loadImageFile } from "@open-tryon/core";
import { createOpenAIProvider } from "@open-tryon/openai"; // reads OPENAI_API_KEY
import { tryOnRouter } from "@open-tryon/express";

const handler = createTryOnHandler({
  provider: createOpenAIProvider(),
  products: [
    { id: "black-tee", name: "Black T-shirt", category: "tops", thumbnailUrl: "/products/black.jpg", image: () => loadImageFile("./products/black.jpg") },
  ],
});

const app = express();
app.use("/api/tryon", tryOnRouter(handler));
app.listen(3000);
```

The page calls `GET /api/tryon` for the products and `POST /api/tryon` with `{ productIds, photo }` (one or several products worn together; photo as a data URL). It gets back `{ image, mimeType, provider, elapsedMs }`.

Try it now. Without a key it uses a fake provider; with `OPENAI_API_KEY` set it uses OpenAI:

```
pnpm install && pnpm build
node examples/express-example/server.mjs      # http://localhost:3000
OPENAI_API_KEY=... node examples/express-example/server.mjs                 # provider #1
TRYON_PROVIDER=gemini GEMINI_API_KEY=... node examples/express-example/server.mjs
TRYON_PROVIDER=openrouter OPENROUTER_API_KEY=... OPENROUTER_MODEL=qwen/qwen-image-2.1-turbo node examples/express-example/server.mjs
```

More: [providers](docs/providers.md) · [Express, Next.js, NestJS](docs/adapters.md) · [Shopify example app](examples/tryon-prototype/README.md) · [security](docs/security.md) · [publishing](docs/publishing.md) · [decisions](docs/adr).

## Develop

Needs Node 20+ and pnpm. `pnpm check` runs the type check, tests and build. Tests never call a real API and never need a key.
