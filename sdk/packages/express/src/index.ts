import { TryOnError, toHttpError, type TryOnHandler } from "@open-tryon/core";
import { Router, json, type ErrorRequestHandler } from "express";

/** Settings for {@link tryOnRouter}. */
export interface ExpressOptions {
  /** Largest request body. Must fit a base64 photo (about 4/3 of the file size). Default "12mb". */
  bodyLimit?: string;
}

/**
 * An Express router: `GET /` lists products, `POST /` runs a try-on with `{ productId, photo }`.
 * Mount it where you like, for example `app.use("/api/tryon", tryOnRouter(handler))`.
 * Responses are marked `no-store` because they contain the shopper's photo.
 * @param handler - From `createTryOnHandler`.
 * @param options - Body size limit.
 * @returns An Express router.
 */
export function tryOnRouter(handler: TryOnHandler, options: ExpressOptions = {}): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader("cache-control", "no-store");
    next();
  });

  router.get("/", (_req, res) => {
    res.json({ products: handler.listProducts() });
  });

  router.post("/", json({ limit: options.bodyLimit ?? "12mb" }), async (req, res) => {
    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) controller.abort();
    });
    try {
      const body = (req.body ?? {}) as { productId?: unknown; productIds?: unknown; photo?: unknown };
      res.json(await handler.tryOn({ productId: body.productId, productIds: body.productIds, photo: body.photo }, { signal: controller.signal }));
    } catch (error) {
      const { status, body } = toHttpError(error);
      res.status(status).json(body);
    }
  });

  const onBodyError: ErrorRequestHandler = (error: { type?: string }, _req, res, next) => {
    if (error?.type === "entity.too.large") {
      const { status, body } = toHttpError(new TryOnError("PHOTO_TOO_LARGE", "That photo is too big. Please use a smaller one."));
      res.status(status).json(body);
      return;
    }
    if (error?.type === "entity.parse.failed") {
      const { status, body } = toHttpError(new TryOnError("INVALID_INPUT", "The request was not valid JSON."));
      res.status(status).json(body);
      return;
    }
    next(error);
  };
  router.use(onBodyError);
  return router;
}
