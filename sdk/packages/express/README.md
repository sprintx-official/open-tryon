# @open-tryon/express

Express router for the open-tryon SDK: `GET /` lists products, `POST /` runs a try-on.

```
npm install @open-tryon/express @open-tryon/core express
```

```ts
import { tryOnRouter } from "@open-tryon/express";
app.use("/api/tryon", tryOnRouter(handler));
```

Docs: https://github.com/sprintx-official/open-tryon/tree/main/sdk
