# Security and privacy

What the SDK does:

- **Keys stay in providers.** A provider reads its key once when created. Keys go only in a request header, never in a URL, a log line or an error message. Errors use fixed plain-language messages and never copy the vendor's response body.
- **Photos are validated.** The real type is read from the bytes (JPEG, PNG or WebP). The type the client claims is ignored. Size is limited (default 8 MB). Product ids must exist in your catalog; the client never sends a garment image.
- **Nothing is stored.** The SDK keeps no photos and no results. Logs get provider name, product id, code and timing only, never images.
- **Spend is capped per process.** `maxConcurrent` (default 4) returns `BUSY` instead of queueing without limit.
- **Responses are `no-store`.** They contain the shopper's photo.

What you must still do:

- **Put the endpoint behind your own auth and rate limiting.** Every try-on costs money. The SDK limits concurrency, not requests per user.
- **Tell shoppers their photo goes to Google or OpenAI**, and check each vendor's data-use terms.
- **Keep keys in environment variables or a secret manager.** Never in the repo or in front-end code.
- **Only allow photos of people who agree.** Providers may refuse some photos; the SDK returns `PROVIDER_REFUSED`.
- **Run `pnpm audit` and keep dependencies updated.** The packages have no runtime dependencies beyond core (and Express, Nest or Next as peers).
