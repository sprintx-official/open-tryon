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

/** Settings for {@link createGeminiProvider}. */
export interface GeminiOptions {
  /** Your Gemini API key. Defaults to the GEMINI_API_KEY environment variable. Only this provider reads it. */
  apiKey?: string;
  /** Image model. Default "gemini-2.5-flash-image" (Nano Banana). Model names change: check Google's docs. */
  model?: string;
  /** Give up after this long. Default 90 seconds. */
  timeoutMs?: number;
  /** For tests or proxies. */
  fetch?: typeof fetch;
  baseUrl?: string;
}

interface Part {
  text?: string;
  inlineData?: { mimeType?: string; data?: string };
  inline_data?: { mime_type?: string; data?: string };
}

interface GeminiResponse {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

/**
 * Nano Banana (Google Gemini image model) as a try-on provider, over the Gemini REST API. No SDK needed.
 * @param options - Key, model and timeout.
 * @returns A provider named "gemini".
 * @throws TryOnError CONFIG_MISSING_KEY when no key is set.
 */
export function createGeminiProvider(options: GeminiOptions = {}): TryOnProvider {
  const apiKey = options.apiKey ?? process.env["GEMINI_API_KEY"];
  if (!apiKey) throw new TryOnError("CONFIG_MISSING_KEY", "GEMINI_API_KEY is not set. Pass apiKey or set the environment variable.");
  const model = options.model ?? "gemini-2.5-flash-image";
  const timeoutMs = options.timeoutMs ?? 90_000;
  const doFetch = options.fetch ?? fetch;
  const baseUrl = options.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta";

  return {
    name: "gemini",
    async tryOn(request: TryOnRequest, call?: CallOptions): Promise<TryOnResult> {
      const started = Date.now();
      const part = (image: { data: Uint8Array; mimeType: string }) => ({
        inline_data: { mime_type: image.mimeType, data: Buffer.from(image.data).toString("base64") },
      });
      const body = {
        contents: [{ parts: [part(request.person), ...request.items.map((item) => part(item.image)), { text: buildPrompt(request.items.map((item) => item.category)) }] }],
        generationConfig: { responseModalities: ["IMAGE"] },
      };
      const response = await providerFetch(
        "Gemini",
        doFetch,
        `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify(body),
        },
        timeoutMs,
        call?.signal,
      );
      let json: GeminiResponse;
      try {
        json = (await response.json()) as GeminiResponse;
      } catch (cause) {
        throw new TryOnError("PROVIDER_FAILED", "Gemini returned an answer we could not read.", { cause });
      }
      if (json.promptFeedback?.blockReason) {
        throw new TryOnError("PROVIDER_REFUSED", "Gemini would not use this photo. Try a different one.");
      }
      for (const p of json.candidates?.[0]?.content?.parts ?? []) {
        const data = p.inlineData?.data ?? p.inline_data?.data;
        if (!data) continue;
        const bytes = new Uint8Array(Buffer.from(data, "base64"));
        const mimeType = sniffMime(bytes);
        if (!mimeType) continue;
        return { image: { data: bytes, mimeType }, provider: "gemini", model, elapsedMs: Date.now() - started };
      }
      throw new TryOnError("PROVIDER_REFUSED", "Gemini did not return an image for this photo. Try a different one.");
    },
  };
}
