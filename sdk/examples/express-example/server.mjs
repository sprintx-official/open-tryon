import express from "express";
import { fileURLToPath } from "node:url";
import { createMockProvider, createTryOnHandler, loadImageFile } from "@open-tryon/core";
import { createGeminiProvider } from "@open-tryon/gemini";
import { createOpenAIProvider } from "@open-tryon/openai";
import { createOpenRouterProvider } from "@open-tryon/openrouter";
import { tryOnRouter } from "@open-tryon/express";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

const providers = {
  openai: () => createOpenAIProvider({ model: process.env.OPENAI_MODEL, quality: process.env.OPENAI_QUALITY }),
  gemini: () => createGeminiProvider({ model: process.env.GEMINI_MODEL }),
  mock: () => createMockProvider({ delayMs: 3000 }),
  openrouter: () => createOpenRouterProvider({ model: process.env.OPENROUTER_MODEL }),
};
const name = process.env.TRYON_PROVIDER ?? (process.env.OPENAI_API_KEY ? "openai" : "mock");
if (!providers[name]) {
  console.error(`Unknown TRYON_PROVIDER "${name}". Use one of: ${Object.keys(providers).join(", ")}`);
  process.exit(1);
}

const product = (id, label, file, category = "tops") => ({
  id,
  name: label,
  category,
  thumbnailUrl: `/products/${file}`,
  image: () => loadImageFile(here(`./products/${file}`)),
});

const handler = createTryOnHandler({
  provider: providers[name](),
  products: [
    product("white-tee", "White T-shirt", "white_tshirt.jpg"),
    product("black-tee", "Black T-shirt", "black_tshirt.jpg"),
    product("plaid-shirt", "Plaid shirt", "plaid_shirt.jpg"),
    product("orange-jacket", "Bomber jacket", "orange_jacket.jpg", "outerwear"),
    product("white-hoodie", "White hoodie", "white_hoodie.jpg", "outerwear"),
    product("grey-joggers", "Grey joggers", "grey_joggers.jpg", "bottoms"),
    product("black-jeans", "Black jeans", "black_jeans.jpg", "bottoms"),
    product("white-cap", "White cap", "white_cap.jpg", "headwear"),
    product("glasses", "Glasses", "glasses.jpg", "eyewear"),
  ],
  logger: { info: (m, f) => console.log(m, f), warn: console.warn, error: (m, f) => console.error(m, f) },
});

const app = express();
app.use("/api/tryon", tryOnRouter(handler));
app.use("/products", express.static(here("./products")));
app.use(express.static(here("./public")));

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`Try-on example on http://localhost:${port} using the "${name}" provider`));
