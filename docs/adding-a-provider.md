# Adding a provider

1. **Licence first.** Check the licence of the model or API terms for commercial use, and what happens to the photos you send. Write the answer in the pull request.
2. Create `tryon/providers/<name>.py` with `make_<name>()` that returns a callable matching `TryOnProvider` (`base.py`).
3. Read credentials from environment variables inside `make_<name>()`. Raise `ProviderError("clear message")` if one is missing or the provider cannot start. Never log a key.
4. Raise `ProviderError` (or let the error propagate) when a result cannot be produced. The message is shown to the user, so keep it plain.
5. Register it in `PROVIDERS` in `tryon/providers/__init__.py`.
6. Add a test in `tests/test_providers.py`. Use a fake client. Tests never call a real API and never need a key.
7. Add a row to the providers table in `docs/architecture.md`.
8. Run it for real on 3 or 4 photos from `inputs/person/` and compare speed and quality with FASHN before making it the default.
