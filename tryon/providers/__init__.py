"""Provider registry. To add a provider (Nano Banana, FASHN, ...): write `make_<name>()` returning a TryOnProvider, add it to PROVIDERS.

Each provider reads and manages its own credentials (env vars). Nothing outside the provider touches them.
Choose one with the TRYON_PROVIDER env var (default "openai", provider #1). DEMO_MOCK=1 forces "mock".
"""
import os

from .base import ProviderError, TryOnProvider
from .fashn import make_fashn
from .mock import make_mock
from .openai_images import make_openai

PROVIDERS = {"openai": make_openai, "fashn": make_fashn, "mock": make_mock}

__all__ = ["PROVIDERS", "ProviderError", "TryOnProvider", "load_provider"]


def load_provider(mock=False):
    """Return (name, provider). Raises ProviderError if the name is unknown or the provider cannot start."""
    name = "mock" if mock else os.environ.get("TRYON_PROVIDER", "openai")
    if name not in PROVIDERS:
        raise ProviderError(f"Unknown provider '{name}'. Choose one of: {', '.join(PROVIDERS)}")
    return name, PROVIDERS[name]()
