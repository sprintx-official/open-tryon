# Providers

A provider turns two images into one:

```ts
interface TryOnProvider {
  readonly name: string;
  tryOn(request: { person: ImageData; items: { image: ImageData; category: Category }[] }, options?: { signal?: AbortSignal }): Promise<TryOnResult>;
}
```

Each provider reads and manages **its own** API key. The handler and adapters never see it.

**Provider #1 is OpenAI.** Any other model (Nano Banana, FASHN, a future API) plugs into this same interface and takes the same place: write a factory that returns a `TryOnProvider` and pass it to `createTryOnHandler`. Nothing else changes.

## OpenAI (ChatGPT image models): provider #1

```ts
import { createOpenAIProvider } from "@open-tryon/openai";
createOpenAIProvider({ apiKey, model: "gpt-image-2.6-sunburst", size: "1024x1536", quality: "medium" });
```

- Key: `apiKey` option or `OPENAI_API_KEY`. The OpenAI account may need organisation verification for image models.
- Model names change and old ones are retired. Check OpenAI's docs and pass `model`.
- Uses the Images edits endpoint with both photos. Sends both photos to OpenAI.

## Gemini (Nano Banana)

```ts
import { createGeminiProvider } from "@open-tryon/gemini";
createGeminiProvider({ apiKey, model: "gemini-2.5-flash-image", timeoutMs: 90_000 });
```

- Key: `apiKey` option or `GEMINI_API_KEY`. Get one in Google AI Studio.
- Model names change. The default is `gemini-2.5-flash-image`; check Google's docs for newer Nano Banana models and pass `model`.
- Free-tier quota for image models has been reported as zero. Expect to need billing.
- Sends both photos to Google.

## OpenRouter (many models, one key)

```ts
import { createOpenRouterProvider } from "@open-tryon/openrouter";
createOpenRouterProvider({ apiKey, model: "google/gemini-2.5-flash-image" });
```

- Key: `apiKey` option or `OPENROUTER_API_KEY`. You add prepaid credit on OpenRouter; it bills per image.
- **No image model on OpenRouter is free** (checked against `GET https://openrouter.ai/api/v1/images/models`; no `:free` entries). A free key only covers free text models.
- The model is any image model that accepts reference photos, for example `google/gemini-2.5-flash-image`, `bytedance-seed/seedream-5-0-flash` or `qwen/qwen-image-2.1-turbo`. Ids and prices change: list them with the endpoint above.
- Uses `POST /images` with the person and the garment as `input_references`. Photos go to OpenRouter and the model's vendor.
- Good for comparing several models with one key.

## Claude (Anthropic)

There is no Claude provider because Claude cannot generate or edit images: it reads images and writes text. See [ADR 0002](adr/0002-no-claude-image-provider.md). If Anthropic ships an image output model, add it with the checklist below.

## Write your own

1. Return a `TryOnProvider`. Throw `TryOnError` (from core) with a plain message; never put keys or raw vendor responses in it.
2. Read credentials inside your factory, fail early with `CONFIG_MISSING_KEY` when missing.
3. Use `providerFetch` from core for timeouts and status mapping, and `buildPrompt` for the prompt.
4. Make `fetch` injectable. Test with a fake `fetch`: no network, no key.
5. Check the vendor's terms on commercial use and on what happens to uploaded photos.

## Which one?

Not measured yet. Phase 2 compares speed, cost and quality on the same photos. Do not assume a model keeps faces and body shape: generation models redraw the whole image.
