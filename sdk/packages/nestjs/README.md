# @open-tryon/nestjs

NestJS module for the open-tryon SDK: `GET /tryon` lists products, `POST /tryon` runs a try-on.

```
npm install @open-tryon/nestjs @open-tryon/core @nestjs/common reflect-metadata rxjs
```

```ts
@Module({ imports: [TryOnModule.register({ handler })] })
export class AppModule {}
// main.ts: app.useBodyParser("json", { limit: TRYON_BODY_LIMIT });
```

Docs: https://github.com/sprintx-official/open-tryon/tree/main/sdk
