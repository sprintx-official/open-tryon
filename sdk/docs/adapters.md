# Adapters

All three expose the same API: `GET` lists products, `POST` runs a try-on with `{ productIds: ["hoodie", "joggers", "cap"], photo }`. `productId: "hoodie"` (one item) also works.

Responses carry `cache-control: no-store`. Errors look like `{ "error": { "code": "UNKNOWN_PRODUCT", "message": "..." } }` with a matching status (400, 404, 413, 422, 429, 502, 503, 504).

## Express

```ts
import { tryOnRouter } from "@open-tryon/express";
app.use("/api/tryon", tryOnRouter(handler, { bodyLimit: "12mb" }));
```

Needs Express 4 or 5. The router parses JSON itself, so mount it before any global body parser with a smaller limit, or leave other routes alone.

## Next.js (App Router)

```ts
// app/api/tryon/route.ts
import { createTryOnRoutes } from "@open-tryon/next";
import { handler } from "@/lib/tryon";

export const runtime = "nodejs";
export const { GET, POST } = createTryOnRoutes(handler);
```

Uses standard `Request` and `Response`, so it also works on other Web-standard runtimes that provide Node's `Buffer`. Vercel functions have a request body limit (about 4.5 MB): large photos need resizing in the browser first, as the example page does.

## NestJS

```ts
import { TryOnModule, TRYON_BODY_LIMIT } from "@open-tryon/nestjs";

@Module({ imports: [TryOnModule.register({ handler })] })
export class AppModule {}

// main.ts
const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
app.useBodyParser("json", { limit: TRYON_BODY_LIMIT });
```

Routes are `GET /tryon` and `POST /tryon`. Use Nest's `RouterModule` to move them. Nest's default JSON limit is 100 kb, which is too small for a photo, so set the limit as above. `TryOnService` is exported if you want to run try-ons from your own code.

## Product types

Each product has a `category`: `tops`, `outerwear` (jackets, hoodies), `bottoms` (trousers, joggers), `one-pieces`, `headwear` (caps) or `eyewear` (glasses). The category picks the instruction sent to the model (for example "put the cap on the head" or "replace the trousers"). Set it on each product; the default is `tops`.

## Several items at once

A shopper can pick several items and get **one** image wearing them all. The handler sends every item to the provider in a single request, so the outfit looks cohesive and costs one call. Rules (checked before any provider call, with plain error messages): one item per type, a dress can't go with a top or trousers, and at most 5 items (`maxItems`).

## The page

`examples/express-example/public/index.html` is a complete page (pick a product, upload, "Preparing your preview", result with Download). It resizes the photo in the browser before sending.
