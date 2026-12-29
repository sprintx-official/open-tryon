# @open-tryon/gemini

Nano Banana (Google Gemini image model) as a try-on provider. Uses the Gemini REST API with plain `fetch`.

```
npm install @open-tryon/gemini @open-tryon/core
```

```ts
import { createGeminiProvider } from "@open-tryon/gemini";
const provider = createGeminiProvider(); // reads GEMINI_API_KEY
```

Pass `model` to choose another image model. Both photos are sent to Google.

Docs: https://github.com/sprintx-official/open-tryon/tree/main/sdk
