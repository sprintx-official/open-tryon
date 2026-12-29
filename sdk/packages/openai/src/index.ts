import {
  TryOnError,
  buildPrompt,
  providerFetch,
  sniffMime,
  type CallOptions,
  type TryOnProvider,
  type TryOnRequest,
  type TryOnResult,
} from "@open-tryon/core";

/** Settings for {@link createOpenAIProvider}. */
export interface OpenAIOptions {
  /** Your OpenAI API key. Defaults to the OPENAI_API_KEY environment variable. Only this provider reads it. */
  apiKey?: string;
  /** Image model. Default "gpt-image-2.6-sunburst". Model names change and some are retired: check OpenAI's docs. */
  model?: string;
  /** Output size such as "1024x1536", or "auto". Default "auto". */
  size?: string;
  /** "low", "medium", "high" or "auto". Default "auto". */
  quality?: string;
  /** Give up after this long. Default 180 seconds. */
  timeoutMs?: number;
  /** For tests or proxies. */
  fetch?: typeof fetch;
  baseUrl?: string;
}

interface ImagesResponse {
  data?: { b64_json?: string }[];
}

const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

/**
 * An OpenAI image model (ChatGPT images) as a try-on provider, over the Images edits REST API. No SDK needed.
 * @param options - Key, model, size and quality.
 * @returns A provider named "openai".
 * @throws TryOnError CONFIG_MISSING_KEY when no key is set.
 */
export function createOpenAIProvider(options: OpenAIOptions = {}): TryOnProvider {
  const apiKey = options.apiKey ?? process.env["OPENAI_API_KEY"];
  if (!apiKey) throw new TryOnError("CONFIG_MISSING_KEY", "OPENAI_API_KEY is not set. Pass apiKey or set the environment variable.");
  const model = options.model ?? "gpt-image-2.6-sunburst";
  const timeoutMs = options.timeoutMs ?? 180_000;
  const doFetch = options.fetch ?? fetch;
  const baseUrl = options.baseUrl ?? "https://api.openai.com/v1";

  return {
    name: "openai",
    async tryOn(request: TryOnRequest, call?: CallOptions): Promise<TryOnResult> {
      const started = Date.now();
      const form = new FormData();
      form.append("model", model);
      form.append("prompt", buildPrompt(request.items.map((item) => item.category)));
      if (options.size) form.append("size", options.size);
      if (options.quality) form.append("quality", options.quality);
      const files = [{ label: "person", image: request.person }, ...request.items.map((item, i) => ({ label: `item-${i + 1}`, image: item.image }))];
      for (const { label, image } of files) {
        form.append("image[]", new Blob([image.data as BlobPart], { type: image.mimeType }), `${label}.${EXT[image.mimeType]}`);
      }
      const response = await providerFetch(
        "OpenAI",
        doFetch,
        `${baseUrl}/images/edits`,
        { method: "POST", headers: { authorization: `Bearer ${apiKey}` }, body: form },
        timeoutMs,
        call?.signal,
      );
      let json: ImagesResponse;
      try {
        json = (await response.json()) as ImagesResponse;
      } catch (cause) {
        throw new TryOnError("PROVIDER_FAILED", "OpenAI returned an answer we could not read.", { cause });
      }
      const b64 = json.data?.[0]?.b64_json;
      if (!b64) throw new TryOnError("PROVIDER_REFUSED", "OpenAI did not return an image for this photo. Try a different one.");
      const bytes = new Uint8Array(Buffer.from(b64, "base64"));
      const mimeType = sniffMime(bytes);
      if (!mimeType) throw new TryOnError("PROVIDER_FAILED", "OpenAI returned a file that is not an image.");
      return { image: { data: bytes, mimeType }, provider: "openai", model, elapsedMs: Date.now() - started };
    },
  };
}
