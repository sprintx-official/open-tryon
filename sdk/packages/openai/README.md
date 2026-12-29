# @open-tryon/openai

An OpenAI image model (ChatGPT images) as a try-on provider. Uses the Images edits REST API with plain `fetch`.

```
npm install @open-tryon/openai @open-tryon/core
```

```ts
import { createOpenAIProvider } from "@open-tryon/openai";
const provider = createOpenAIProvider(); // reads OPENAI_API_KEY
```

Pass `model`, `size` or `quality` to tune it. Both photos are sent to OpenAI.

Docs: https://github.com/sprintx-official/open-tryon/tree/main/sdk
