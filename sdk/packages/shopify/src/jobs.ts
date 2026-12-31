import { randomBytes } from "node:crypto";
import { createShopifyProxy, type ProxyRequest, type ProxyResponse, type ShopifyProxyOptions } from "./proxy.js";
import { verifyAppProxyRequest } from "./proxy-signature.js";

/** Settings for {@link createAsyncShopifyProxy}. */
export interface AsyncProxyOptions extends ShopifyProxyOptions {
  /** How long a finished or abandoned job is kept. Default 10 minutes. */
  jobTtlMs?: number;
  /** Most unfinished plus undelivered jobs one store may have. Default 10. */
  maxJobsPerShop?: number;
  /** Time in milliseconds. Only for tests. */
  nowMs?: () => number;
}

/** A poll request: the proxy request plus the job id from the URL path. */
export interface StatusRequest extends ProxyRequest {
  jobId: string;
}

interface Job {
  shop: string;
  created: number;
  response?: ProxyResponse;
}

const JOB_ID = /^[a-f0-9]{32}$/;
const json = (status: number, body: unknown): ProxyResponse => ({ status, body });
const unauthorized = json(401, { error: { code: "UNAUTHORIZED", message: "This request could not be verified." } });

/**
 * Start-then-poll version of the proxy, for providers that take longer than Shopify's app proxy allows (it ends a request after 60 seconds).
 * `start` checks the signature, begins the try-on in the background and answers at once with a job id (HTTP 202).
 * `status` returns `{ state: "running" }`, then `{ state: "done", result }` or `{ state: "failed", error }` once, and forgets the job.
 * A job can only be read by the store that started it. Jobs live in memory: use a shared store if you run more than one server.
 * @param options - Same as {@link createShopifyProxy}, plus job limits.
 * @returns `start` for POST requests and `status` for GET requests.
 */
export function createAsyncShopifyProxy(options: AsyncProxyOptions) {
  const run = createShopifyProxy(options);
  const jobs = new Map<string, Job>();
  const ttl = options.jobTtlMs ?? 10 * 60_000;
  const maxPerShop = options.maxJobsPerShop ?? 10;
  const nowMs = options.nowMs ?? Date.now;
  const verifyOptions = () => ({
    clientSecret: options.clientSecret,
    ...(options.oldClientSecret ? { oldClientSecret: options.oldClientSecret } : {}),
    ...(options.now ? { now: options.now() } : {}),
  });

  function purge(): void {
    const cutoff = nowMs() - ttl;
    for (const [id, job] of jobs) if (job.created < cutoff) jobs.delete(id);
  }

  return {
    async start(request: ProxyRequest): Promise<ProxyResponse> {
      if (request.method.toUpperCase() !== "POST") return json(405, { error: { code: "METHOD_NOT_ALLOWED", message: "Use POST." } });
      const verified = verifyAppProxyRequest(request.rawQuery, verifyOptions());
      if (!verified.ok) {
        options.logger?.warn("shopify.proxy.rejected", { reason: verified.reason });
        return unauthorized;
      }
      purge();
      const mine = [...jobs.values()].filter((job) => job.shop === verified.shop).length;
      if (mine >= maxPerShop) return json(503, { error: { code: "BUSY", message: "We are busy right now. Please try again in a minute." } });
      const jobId = randomBytes(16).toString("hex");
      const job: Job = { shop: verified.shop, created: nowMs() };
      jobs.set(jobId, job);
      run(request).then(
        (response) => {
          job.response = response;
        },
        () => {
          job.response = json(500, { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } });
        },
      );
      return json(202, { jobId });
    },

    async status(request: StatusRequest): Promise<ProxyResponse> {
      if (request.method.toUpperCase() !== "GET") return json(405, { error: { code: "METHOD_NOT_ALLOWED", message: "Use GET." } });
      const verified = verifyAppProxyRequest(request.rawQuery, verifyOptions());
      if (!verified.ok) return unauthorized;
      purge();
      const job = JOB_ID.test(request.jobId) ? jobs.get(request.jobId) : undefined;
      if (!job || job.shop !== verified.shop) return json(404, { error: { code: "EXPIRED", message: "That try-on has expired. Please try again." } });
      if (!job.response) return json(200, { state: "running" });
      jobs.delete(request.jobId);
      return job.response.status === 200
        ? json(200, { state: "done", result: job.response.body })
        : json(200, { state: "failed", status: job.response.status, error: (job.response.body as { error?: unknown }).error });
    },
  };
}
