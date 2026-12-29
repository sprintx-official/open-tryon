# @open-tryon/next

Next.js App Router route handlers for the open-tryon SDK. Standard `Request` and `Response`, no Next.js import.

```
npm install @open-tryon/next @open-tryon/core
```

```ts
// app/api/tryon/route.ts
import { createTryOnRoutes } from "@open-tryon/next";
export const runtime = "nodejs";
export const { GET, POST } = createTryOnRoutes(handler);
```

Docs: https://github.com/sprintx-official/open-tryon/tree/main/sdk
