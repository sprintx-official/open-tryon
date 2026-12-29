# @open-tryon/openrouter

Any OpenRouter image model as a try-on provider. One key, many models (Gemini / Nano Banana, GPT Image, Seedream, Qwen Image, Flux and more). Uses the OpenRouter Images API with plain `fetch`.

```
npm install @open-tryon/openrouter @open-tryon/core
```

```ts
import { createOpenRouterProvider } from "@open-tryon/openrouter";
const provider = createOpenRouterProvider({ model: "google/gemini-2.5-flash-image" }); // reads OPENROUTER_API_KEY
```

OpenRouter charges per image; none of its image models is free. List models and prices: `GET https://openrouter.ai/api/v1/images/models`. Both photos are sent to OpenRouter and the model's vendor.

Docs: https://github.com/sprintx-official/open-tryon/tree/main/sdk
