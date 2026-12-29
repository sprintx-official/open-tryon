# Architecture

```
browser page  ->  web/app.py (routes)  ->  tryon.jobs.JobQueue  ->  provider(person, garment) -> image
                        |
                        +-> tryon.photo_check (before a job is accepted)
```

## Rules

1. **The provider contract is one function**: person image + garment image (+ category, photo type) -> result image. See `tryon/providers/base.py`. Nothing outside `tryon/providers/` knows which model runs.
2. **`tryon/` has no web code.** `web/` has only routes and the page. Logic goes in `tryon/`.
3. **Each provider owns its credentials.** It reads its own environment variables. The app never passes keys around.
4. **Photo check runs before a job is accepted.** A failed check returns 422 with reasons and retake tips.
5. **One job at a time.** Jobs queue; results and photos are deleted after an hour.
6. **Spikes stay in `spikes/`.** Nothing in `tryon/` or `web/` imports from there.

## Request flow

1. `POST /api/tryon` (photo, garment id): photo check, then `JobQueue.submit`, returns a job id.
2. The page polls `GET /api/status/{id}`: queued, running, done or error.
3. `GET /api/result/{id}` returns the PNG; `?download=1` makes it a download.

## Providers

| name | what | key |
|---|---|---|
| `openai` (default, provider #1) | OpenAI image model through the Images edits API. Both photos go to OpenAI. | `OPENAI_API_KEY` |
| `fashn` | FASHN VTON v1.5 on a local GPU. Optional, not the default. Apache-2.0. Slow on small GPUs. | none |
| `mock` | Fake result, for tests and for trying the page | none |

Add one (Nano Banana, a future API) by following [adding-a-provider.md](adding-a-provider.md). Why OpenAI first: [ADR 0003](adr/0003-openai-first-no-colab.md).
