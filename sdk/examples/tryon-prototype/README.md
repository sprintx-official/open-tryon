# Shopify example app

A Shopify app that adds a **Try it on** button to product pages. A shopper uploads a photo and sees themselves wearing the product. It uses [`@open-tryon/shopify`](../../packages/shopify) and OpenAI.

> **Status: prototype.** Use it on a Shopify development store. It is not in the Shopify App Store.

## How it works

```
product page (theme app extension: "Try it on" block)
   |  POST /apps/tryon/tryon   { productIds, photo }
   v
Shopify app proxy: adds the shop, a timestamp and a signature
   |
   v
this app:  1. checks the signature
           2. loads the store's settings
           3. gets the real product photo from Shopify by product id
           4. starts the try-on with the store owner's own OpenAI key
           5. answers 202 with a job id
   ^
   |  GET /apps/tryon/status/<job id>   every 2.5 seconds, until the picture is ready
product page
```

- **Product ids only.** The browser never sends an image link, so nobody can run try-ons on other images with the store's key.
- **The store owner's key.** It is saved encrypted (AES-256-GCM) and deleted when the app is uninstalled.
- **Start, then poll.** Shopify ends an app proxy request after 60 seconds, and a try-on can take longer.

Why it is built this way: [ADR 0003](../../docs/adr/0003-shopify-product-id-and-store-key.md).

## Before you start

- Node.js 22.20 or later (or 24.5 or later), and pnpm
- A [Shopify developer account](https://shopify.dev/docs/apps/getting-started) and a development store
- An OpenAI API key for real pictures. You can test without one (see below).

## Run it

Build the SDK packages first, because the app links to them:

```shell
cd sdk
pnpm install && pnpm build
cd examples/tryon-prototype
pnpm install
```

Create an app in your Shopify developer dashboard, then copy the placeholder settings to a file that git ignores and put your app's client id in it:

```shell
cp shopify.app.toml shopify.app.live.toml   # then set client_id
```

Start the app:

```shell
pnpm shopify app dev --config live
```

Press `P` to open the app and install it on your development store. Then:

1. In the app, paste your OpenAI key and save.
2. In the theme editor, open a product page, press **Add block** and choose **Try it on** under Apps.

**To test without a key,** set `TRYON_PROVIDER=mock` before you start the app. The result is the shopper's own photo. The settings page still needs some text of at least 20 characters as the key.

## Settings

| Variable | What it is |
|---|---|
| `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET` | Your app's client id and secret. `shopify app dev` sets them for you. |
| `SHOPIFY_APP_URL` | The app's public `https://` address. Required in production: without it, saving the settings page is refused. |
| `SCOPES` | `read_products,write_app_proxy` |
| `TRYON_SECRET_KEY` | 64 hex characters that encrypt the stored OpenAI keys. Required in production. Make one with `openssl rand -hex 32` and keep it safe: if it changes, saved keys can no longer be read. |
| `TRYON_PROVIDER` | `mock` for a fake result. Leave it out to use OpenAI. |
| `TRYON_MOCK_DELAY_MS` | How long the fake result takes. Default 2000. |
| `PORT` | Default 3000. |

## Which products get the button

The app guesses the item type from the product type, title and tags. A product tag overrides the guess:

- `tryon:tops`, `tryon:outerwear`, `tryon:bottoms`, `tryon:one-pieces`, `tryon:headwear` or `tryon:eyewear` sets the type.
- `tryon:off` turns try-on off for that product. Use it for items that are not supported, such as shoes.

## Deploy

Build the image from the `sdk` folder, not from this one:

```shell
docker build -f examples/tryon-prototype/Dockerfile -t tryon-prototype .
```

Run it behind HTTPS with the variables above and a volume on `/data`, where the SQLite database lives. Then put your server's address in `application_url` and `redirect_urls` in `shopify.app.live.toml` and send the settings to Shopify:

```shell
pnpm shopify app deploy --config live
```

## Limits

- Jobs are kept in memory, so run one server only. Use a shared store before you run more.
- The image model can change faces and designs a little. Check the results on your own products.
- Shoppers' photos go to OpenAI. Tell them, and read [security and privacy](../../docs/security.md) before real use.
