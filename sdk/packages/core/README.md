# @open-tryon/core

The provider contract, product handler, photo validation and errors for the open-tryon SDK. Use it with a provider (`@open-tryon/gemini`, `@open-tryon/openai`) and an adapter (`@open-tryon/express`, `@open-tryon/next`, `@open-tryon/nestjs`).

```ts
import { createTryOnHandler, loadImageFile, createMockProvider } from "@open-tryon/core";

const handler = createTryOnHandler({
  provider: createMockProvider(),           // swap for a real provider
  products: [{ id: "tee", name: "T-shirt", image: () => loadImageFile("./tee.jpg") }],
});
const result = await handler.tryOn({ productId: "tee", photo: "data:image/jpeg;base64,..." });
```

Errors are `TryOnError` with a `code` and an HTTP `status`; `toHttpError` turns any error into a safe response body. Node 20+.

Docs: https://github.com/sprintx-official/open-tryon/tree/main/sdk
