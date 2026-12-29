# open-tryon

Virtual try-on web page behind a swappable provider. Upload a photo, pick a shirt, press **Try on**, get a result.

Provider #1 is [FASHN VTON v1.5](https://github.com/fashn-AI/fashn-vton-1.5) (Apache-2.0, free) on a Colab GPU. A paid API plugs into the same interface later.

## Two parts

- **Python demo** (this folder): the FASHN try-on page that runs on a Colab GPU.
- **TypeScript SDK** in [`sdk/`](sdk): npm packages for Gemini (Nano Banana) and OpenAI image providers, with Express, Next.js and NestJS adapters. See [sdk/README.md](sdk/README.md).

## Layout (Python demo)

```
tryon/               the library: no web code in here
  providers/         the provider contract (base.py) and each provider (fashn.py, mock.py)
  photo_check.py     rejects bad photos and says how to retake them
  guides.py          what to photograph per garment type
  jobs.py            queue that runs one try-on at a time through a provider
web/                 FastAPI routes, the page (static/) and the shirts (garments/, garments.json)
tests/               pytest: providers, photo check, API flow (against the mock provider)
colab/               notebook that runs the app on a free Colab GPU
scripts/             make_colab_zip.sh builds the zip the notebook uploads
spikes/              old experiments (CatVTON, Leffa, accessories). Not used by the app
inputs/ outputs/     test photos and the results of the model comparisons
docs/                architecture, how to add a provider, decision records (adr/)
```

## Run

Without a GPU (fake result after a few seconds):

```
pip install -r requirements-dev.txt
DEMO_MOCK=1 python -m web.app        # open http://localhost:8000
pytest
```

On Colab: open `colab/tryon_demo_colab.ipynb`, set the runtime to T4 GPU, run `scripts/make_colab_zip.sh`, upload `tryon-app.zip`, run the cells. One try-on takes about 5 minutes on a T4.

Settings (environment variables): `TRYON_PROVIDER` (default `fashn`), `DEMO_MOCK=1`, `FASHN_WEIGHTS`, `PORT`, `DEMO_DATA`.

See [docs/architecture.md](docs/architecture.md).

## Workflow and safety

Run `scripts/setup_hooks.sh` once. Branch names, commit messages, a secret and suspicious-code scan, and the tests are checked automatically (locally by hooks, on GitHub by CI). PRs need 1 approval and are never auto-merged. Details: [CLAUDE.md](CLAUDE.md), [docs/repository-settings.md](docs/repository-settings.md).
