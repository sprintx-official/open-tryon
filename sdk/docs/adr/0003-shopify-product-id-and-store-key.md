# 0003: Shopify app sends product ids only and uses the store owner's key

**Decision.** The storefront button sends only product ids and the shopper's photo. Our server gets the real product photos from the Shopify Admin API. The try-on runs with the store owner's own OpenAI key, stored encrypted.

**Why.** If the browser sent an image link, anyone could change it: use our paid AI on any image, or make our server fetch private addresses. Product ids from a signed proxy request can only point at real products of that store. With the store's own key, OpenAI cost is not ours and there is no billing system in the prototype.

**Rules.** Every proxy request is verified with Shopify's signature before anything else. Product photos are downloaded only from `cdn.shopify.com` over https. Tokens and keys are encrypted at rest and never returned or logged. Try-ons are limited per store.

**Costs.** We hold store owners' keys (a security duty), and we host an always-on server. See `examples/tryon-prototype/README.md`.

**Revisit when.** We decide to charge per try-on and pay OpenAI ourselves (needs billing and stronger abuse control).
