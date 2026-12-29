import {
  TryOnError,
  buildPrompt,
  providerFetch,
  sniffMime,
  toDataUrl,
  type CallOptions,
  type TryOnProvider,
  type TryOnRequest,
  type TryOnResult,
} from "@open-tryon/core";

/** Settings for {@link createOpenRouterProvider}. */
export interface OpenRouterOptions {
  /** Your OpenRouter key. Defaults to the OPENROUTER_API_KEY environment variable. Only this provider reads it. */
  apiKey?: string;
  /**
   * Any image model that accepts reference images, for example "google/gemini-2.5-flash-image",
   * "bytedance-seed/seedream-5-0-flash" or "qwen/qwen-image-2.1-turbo". Default "google/gemini-2.5-flash-image".
   * Model ids change: list them with GET https://openrouter.ai/api/v1/images/models.
   */
  model?: string;
  /** Give up after this long. Default 180 seconds. */
  timeoutMs?: number;
  /** For tests or proxies. */
  fetch?: typeof fetch;
  baseUrl?: string;
}

interface ImagesResponse {
  data?: { b64_json?: string; url?: string }[];
}

/**
 * Any OpenRouter image model as a try-on provider, over the Images API (`POST /images`, reference photos in `input_references`).
 * One key, many models. OpenRouter charges per image; none of its image models is free.
 * @param options - Key and model.
 * @returns A provider named "openrouter".
 * @throws TryOnError CONFIG_MISSING_KEY when no key is set.
 */
export function createOpenRouterProvider(options: OpenRouterOptions = {}): TryOnProvider {
  const apiKey = options.apiKey ?? process.env["OPENROUTER_API_KEY"];
  if (!apiKey) throw new TryOnError("CONFIG_MISSING_KEY", "OPENROUTER_API_KEY is not set. Pass apiKey or set the environment variable.");
  const model = options.model ?? "google/gemini-2.5-flash-image";
  const timeoutMs = options.timeoutMs ?? 180_000;
  const doFetch = options.fetch ?? fetch;
  const baseUrl = options.baseUrl ?? "https://openrouter.ai/api/v1";

  return {
    name: "openrouter",
    async tryOn(request: TryOnRequest, call?: CallOptions): Promise<TryOnResult> {
      const started = Date.now();
      const reference = (image: TryOnRequest["person"]) => ({ type: "image_url", image_url: { url: toDataUrl(image) } });
      const response = await providerFetch(
        "OpenRouter",
        doFetch,
        `${baseUrl}/images`,
        {
          method: "POST",
          headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
          body: JSON.stringify({
            model,
            prompt: buildPrompt(request.items.map((item) => item.category)),
            input_references: [reference(request.person), ...request.items.map((item) => reference(item.image))],
            response_format: "b64_json",
          }),
        },
        timeoutMs,
        call?.signal,
      );
      let json: ImagesResponse;
      try {
        json = (await response.json()) as ImagesResponse;
      } catch (cause) {
        throw new TryOnError("PROVIDER_FAILED", "OpenRouter returned an answer we could not read.", { cause });
      }
      const first = json.data?.[0];
      let bytes: Uint8Array | undefined;
      if (first?.b64_json) {
        bytes = new Uint8Array(Buffer.from(first.b64_json, "base64"));
      } else if (first?.url && /^https:\/\//.test(first.url)) {
        const download = await providerFetch("OpenRouter", doFetch, first.url, { method: "GET" }, timeoutMs, call?.signal);
        bytes = new Uint8Array(await download.arrayBuffer());
      }
      if (!bytes) throw new TryOnError("PROVIDER_REFUSED", "OpenRouter did not return an image for this photo. Try a different photo or model.");
      const mimeType = sniffMime(bytes);
      if (!mimeType) throw new TryOnError("PROVIDER_FAILED", "OpenRouter returned a file that is not an image.");
      return { image: { data: bytes, mimeType }, provider: "openrouter", model, elapsedMs: Date.now() - started };
    },
  };
}
