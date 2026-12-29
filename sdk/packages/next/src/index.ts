import { TryOnError, toHttpError, type TryOnHandler } from "@open-tryon/core";

/** Settings for {@link createTryOnRoutes}. */
export interface NextOptions {
  /** Largest request body in characters. Default 12 million (about a 9 MB photo as base64). */
  maxBodyChars?: number;
}

const HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

/**
 * Route handlers for the Next.js App Router (or any runtime with Web Request/Response).
 * `GET` lists products, `POST` runs a try-on with `{ productId, photo }`.
 * Use it in `app/api/tryon/route.ts`: `export const { GET, POST } = createTryOnRoutes(handler);`
 * Needs the Node.js runtime (`export const runtime = "nodejs"`).
 * @param handler - From `createTryOnHandler`.
 * @param options - Body size limit.
 * @returns `GET` and `POST` functions.
 */
export function createTryOnRoutes(handler: TryOnHandler, options: NextOptions = {}) {
  const maxBodyChars = options.maxBodyChars ?? 12_000_000;
  return {
    async GET(): Promise<Response> {
      return reply(200, { products: handler.listProducts() });
    },

    async POST(request: Request): Promise<Response> {
      try {
        const length = Number(request.headers.get("content-length") ?? 0);
        if (length > maxBodyChars) throw new TryOnError("PHOTO_TOO_LARGE", "That photo is too big. Please use a smaller one.");
        const text = await request.text();
        if (text.length > maxBodyChars) throw new TryOnError("PHOTO_TOO_LARGE", "That photo is too big. Please use a smaller one.");
        let body: { productId?: unknown; productIds?: unknown; photo?: unknown };
        try {
          body = JSON.parse(text) as typeof body;
        } catch {
          throw new TryOnError("INVALID_INPUT", "The request was not valid JSON.");
        }
        if (typeof body !== "object" || body === null) throw new TryOnError("INVALID_INPUT", "The request was not valid JSON.");
        return reply(200, await handler.tryOn({ productId: body.productId, productIds: body.productIds, photo: body.photo }, { signal: request.signal }));
      } catch (error) {
        const { status, body } = toHttpError(error);
        return reply(status, body);
      }
    },
  };
}
