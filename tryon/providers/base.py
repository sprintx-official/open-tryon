"""The provider contract.

A provider is one callable: person photo + garment photo in, result image out.
The web app and the job queue only know this contract, never a specific model.
"""
from typing import Protocol

from PIL import Image


class ProviderError(RuntimeError):
    """Raised when a provider cannot start or cannot produce a result. The message is shown to the user."""


class TryOnProvider(Protocol):
    def __call__(
        self,
        person: Image.Image,
        garment: Image.Image,
        category: str = "tops",
        photo_type: str = "flat-lay",
    ) -> Image.Image:
        """Return the person wearing the garment.

        category: "tops", "bottoms" or "one-pieces".
        photo_type: "flat-lay" or "model" (how the garment photo was taken).
        """
