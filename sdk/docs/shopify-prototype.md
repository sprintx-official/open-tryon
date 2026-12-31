# Shopify prototype (one week, test store only)

Approved by Ishfaq bhai: build a prototype on a **test store**, show it working end to end. No App Store submission yet.

## What we are proving

A shopper on a product page presses **Try it on**, uploads a photo, and sees themselves wearing that product.

```
product page (theme app extension: "Try it on" block)
   │ POST /apps/tryon  { productIds, photo }      (same domain as the store, so no CORS)
   ▼
Shopify app proxy ── adds shop, timestamp, signature ──►  our server
                                                          1. verifyAppProxyRequest   (@open-tryon/shopify)
                                                          2. find the store's settings
                                                          3. ask Shopify for each product's real photo by id
                                                          4. try-on with the STORE OWNER'S OWN OpenAI key
   ◄────────────── result image ───────────────────────────
```

Decisions already made: **approach B** (the browser sends only product ids, our server fetches the photos) and **the store's own OpenAI key**.

## Built so far (no Shopify account needed)

`@open-tryon/shopify` (`packages/shopify`), with tests that use fakes only:

| Piece | What it does |
|---|---|
| `verifyAppProxyRequest` | Checks Shopify's `signature` exactly as Shopify documents it (HMAC-SHA256, sorted `key=value`, 90 second window, no repeated or ambiguous parameters, shop must be `*.myshopify.com`). Passes Shopify's own documented example. |
| `loadShopifyProduct` | Asks the Admin GraphQL API for one product by id (`read_products`). Uses the first READY image. Guesses the item type from product type, title and tags. |
| `downloadShopifyImage` | Downloads only `https://cdn.shopify.com/...`. Anything else is refused, so a changed link can never make our server fetch other addresses. |
| `categoryFromProduct` | Shirt, jacket or hoodie, trousers, dress, cap, glasses. The store owner can fix a wrong guess with a tag such as `tryon:headwear`, or switch it off with `tryon:off`. |
| `encryptSecret` / `decryptSecret` | AES-256-GCM for the store owner's OpenAI key and the Admin API token, so they are never stored in plain text. |
| `createShopifyProxy` | All of the above as one function: signed request in, result image out. Limits try-ons per store. Never returns tokens or keys. |

## Still to build (needs the developer account and test store)

| Day | Work |
|---|---|
| 1 | `shopify app init`, link the dev store, run `shopify app dev`. **First test: can a photo travel through the app proxy?** Shopify may limit request size or time, and a photo is large. If it is a problem we resize the photo in the browser first, or send it another way. |
| 2 | Install flow: save the store and its token (encrypted). Admin screen where the owner pastes their OpenAI key. |
| 3 | Theme app extension: the "Try it on" block, upload, "Preparing your preview", result with Download. |
| 4 | Wire `createShopifyProxy` into the app. Test on real store products, including cap, glasses and multiple items. |
| 5 | Quality pass on real products, error messages, limits. Record a demo. |

## Risks to check early

- **Photo size and time through the app proxy.** A try-on can take up to a minute. Unknown until tested on Day 1.
- **Product photo quality.** Messy or tiny photos give worse results. The owner may need to choose the photo.
- **Quality of the model itself.** Faces and designs can change a little. Judge on real products.

## Hosting and cost: my view

For the **prototype nothing needs hosting**: `shopify app dev` runs our server on a laptop behind Shopify's tunnel. Cost: zero.

For **real use** the app needs a server that is always on, plus a small database for stores, tokens and keys.

| Option | Good | Bad |
|---|---|---|
| Small managed container host (Render, Fly.io, Railway) plus managed Postgres | Simplest. Long requests are fine. Roughly $10–30 per month at the start (rough estimate, check current prices). | A monthly bill, forever. |
| Serverless (Vercel, Cloudflare) | Cheap when idle | A try-on holds a request open for up to a minute, and functions often limit body size and run time. A poor fit for photo uploads. |
| Our own VPS or company server | Cheapest at scale | We run updates, security and uptime. |

**Recommendation:** a small managed container host with managed Postgres, in a **company account** (not a personal one), with a budget alert.

**Who pays long term:**
- **Hosting is ours.** It is small and grows with the number of try-ons running at once, not with the number of stores.
- **OpenAI is the store owner's cost** (their own key), so it does not touch our bill.
- **So the app should not be free.** A monthly fee per store through Shopify Billing covers hosting. A few paying stores cover the server. If we ever pay for OpenAI ourselves, we must charge per use.
- **Responsibility we take on:** we store store owners' OpenAI keys (encrypted) and shoppers' photos pass through our server. We need a privacy policy, no photo storage, and care with keys.

**Decisions needed from Ishfaq bhai:** which company account pays, and whether we plan to charge a monthly fee.

## What the prototype test found (31 Dec 2026, test store `tryon-test`)

Tested against a real Shopify development store, with the fake provider.

**Worked**
- The app installs with only `read_products` and `write_app_proxy` (Shopify adds `read_app_proxy`). It can read products and cannot change them.
- Shopify's app proxy signs and forwards the request, our server verifies the signature, asks the Admin API for the real product, downloads the photo from `cdn.shopify.com` and returns a result. Unsigned, stale and wrong-store requests are refused.
- Request size is not a problem: a 7.7 MB photo went through the proxy. The button also shrinks photos to 1280 px first.
- The store owner's key is saved encrypted from the app's settings page, and is deleted when the app is uninstalled.

**Important finding: Shopify ends a proxy request after 60 seconds.** A 70-second request got `504 Request timed out` at 60.4 s. A real image try-on can take 30 to 90 seconds, so one request per try-on is not safe. The app now starts the job (answer in about 1 second, HTTP 202 with a job id) and the button asks for the result every 2.5 seconds (`createAsyncShopifyProxy`). A 74-second job was delivered correctly through Shopify this way.

**Click-through on a real product page (fake provider).** With the button's markup placed directly in the test theme (stand-in for the app block, see below), a shopper-style test passed on the White Hoodie page: open the panel, upload a photo, "Preparing your preview" shows, the result image appears and the Download link is set. The button knew its product id (`15703200759986`) and used the start-then-poll flow through Shopify's proxy.

**Not done**
- The button as a real **app block**. For the test it was placed in `sections/main-product.liquid` plus `snippets/tryon-test.liquid` and the two assets (test store only; remove them afterwards). The theme editor's preview cannot load in the browser used for testing (the storefront redirects to its password page), and a block reference written by hand into `templates/product.json` is silently removed by Shopify. The block has to be added once from the theme editor (use the deep link in the README of the app).
- A real OpenAI try-on. It needs the store owner's key.
- Jobs are kept in memory (one server only). Use a shared store before running more than one server.
