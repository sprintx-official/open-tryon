import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const src = (name: string) => fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@open-tryon/core": src("core"),
      "@open-tryon/gemini": src("gemini"),
      "@open-tryon/openai": src("openai"),
      "@open-tryon/openrouter": src("openrouter"),
      "@open-tryon/shopify": src("shopify"),
      "@open-tryon/express": src("express"),
      "@open-tryon/next": src("next"),
      "@open-tryon/nestjs": src("nestjs"),
    },
  },
  test: { include: ["packages/*/test/**/*.test.ts"] },
});
