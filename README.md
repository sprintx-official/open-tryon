# open-tryon

Virtual try-on web page behind a swappable provider. Upload a photo, pick a shirt, press **Try on**, get a result.

Provider #1 is OpenAI (ChatGPT image models). Nano Banana, FASHN or any other model plugs into the same interface later. See [ADR 0003](docs/adr/0003-openai-first-no-colab.md).

## Two parts

- **Python demo** (this folder): the try-on page with a photo check, using OpenAI by default.
- **TypeScript SDK** in [`sdk/`](sdk): npm packages for Gemini (Nano Banana) and OpenAI image providers, with Express, Next.js and NestJS adapters. See [sdk/README.md](sdk/README.md).

## Layout (Python demo)

```
tryon/               the library: no web code in here
  providers/         the provider contract (base.py) and each provider (openai_images.py = #1, fashn.py optional, mock.py)
  photo_check.py     rejects bad photos and says how to retake them
  guides.py          what to photograph per garment type
  jobs.py            queue that runs one try-on at a time through a provider
web/                 FastAPI routes, the page (static/) and the shirts (garments/, garments.json)
tests/               pytest: providers, photo check, API flow (against the mock provider)
scripts/             safety scan, branch check, hook setup
spikes/              old experiments (CatVTON, Leffa, accessories). Not used by the app
inputs/ outputs/     test photos and the results of the model comparisons
docs/                architecture, how to add a provider, decision records (adr/)
```

## Run

```
pip install -r requirements-dev.txt
OPENAI_API_KEY=... python -m web.app     # open http://localhost:8000
DEMO_MOCK=1 python -m web.app            # no key: fake result after a few seconds
pytest
```

Settings (environment variables): `TRYON_PROVIDER` (default `openai`), `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_QUALITY`, `OPENAI_SIZE`, `DEMO_MOCK=1`, `PORT`, `DEMO_DATA`. The optional `fashn` provider also needs `FASHN_WEIGHTS`.

See [docs/architecture.md](docs/architecture.md).

## Workflow and safety

Run `scripts/setup_hooks.sh` once. Branch names, commit messages, a secret and suspicious-code scan, and the tests are checked automatically (locally by hooks, on GitHub by CI). PRs need 1 approval and are never auto-merged. Details: [CLAUDE.md](CLAUDE.md), [docs/repository-settings.md](docs/repository-settings.md).

## License

The code is under the [MIT License](LICENSE). The sample photos are from Unsplash, under the [Unsplash License](https://unsplash.com/license): see [inputs/SOURCES.md](inputs/SOURCES.md).
