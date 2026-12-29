# 0001: One function as the provider interface

**Decision.** A provider is a callable `(person, garment, category, photo_type) -> image`. No base class to inherit, no registry decorators. `tryon/providers/base.py` documents it as a `Protocol`.

**Why.** Every provider (OpenAI, FASHN, Nano Banana, any later API) only needs to turn two images into one. A plain function is the smallest thing that works and is easy to fake in tests.

**Consequences.** Provider-specific settings (weights path, API key, model name) are read by the provider from its own environment variables. If a provider ever needs streaming, progress or cancel, change the contract in one place and write a new ADR.
