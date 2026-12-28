"""Try-on providers.

A provider is ONE function:

    def tryon(person: PIL.Image, garment: PIL.Image, category: str = "tops",
              photo_type: str = "flat-lay") -> PIL.Image

It takes the person photo and the garment photo and returns the result image.
The web page and server never know which model is behind it.

Pick one with the TRYON_PROVIDER env var: fashn (default, free, Colab GPU), mock. DEMO_MOCK=1 forces "mock". Each provider reads and manages its own API key.

To add a paid API later: write a `make_<name>()` below that returns such a function,
and add it to PROVIDERS. Nothing else changes.
"""
import importlib.util
import os
import time
from pathlib import Path

from PIL import Image, ImageOps

WEIGHTS = os.environ.get("FASHN_WEIGHTS", "/content/fashn-vton-1.5/weights")


def make_mock():
    """Fake result after 6 s, for testing the page without a GPU."""

    def tryon(person, garment, category="tops", photo_type="flat-lay"):
        time.sleep(6)
        return ImageOps.colorize(ImageOps.grayscale(person), "#102040", "#ffffff").convert("RGB")

    return tryon


def _patch_for_t4():
    """FASHN picks bfloat16 whenever PyTorch says it is 'supported'. On a Colab T4 that is a very slow
    emulation (30 steps never finish). Only use bfloat16 on Ampere or newer."""
    spec = importlib.util.find_spec("fashn_vton")
    if not spec or not spec.origin:
        return
    path = Path(spec.origin).parent / "pipeline.py"
    text = path.read_text()
    if "torch.cuda.is_bf16_supported()" in text:
        path.write_text(text.replace("torch.cuda.is_bf16_supported()", "(torch.cuda.get_device_capability()[0] >= 8)"))


def make_fashn():
    """Provider #1: FASHN VTON v1.5 (Apache-2.0) running on this machine's GPU (free Colab T4). No API key."""
    _patch_for_t4()
    from fashn_vton import TryOnPipeline

    pipeline = TryOnPipeline(weights_dir=WEIGHTS)

    def tryon(person, garment, category="tops", photo_type="flat-lay"):
        result = pipeline(person_image=person, garment_image=garment, category=category, garment_photo_type=photo_type)
        return result.images[0]

    return tryon


def make_paid_api():
    """Placeholder for a paid try-on API. Not wired to anything today (no API is called).
    Fill in: send `person` and `garment` to the vendor, wait, download the result, return it as a PIL image.
    Read the key from an env var, never from the code."""
    raise NotImplementedError("No paid API is connected yet. Implement make_paid_api() in demo/providers.py.")


PROVIDERS = {"fashn": make_fashn, "mock": make_mock, "paid": make_paid_api}


def load_provider(mock=False):
    """Return (name, tryon_function)."""
    name = "mock" if mock else os.environ.get("TRYON_PROVIDER", "fashn")
    if name not in PROVIDERS:
        raise ValueError(f"Unknown provider '{name}'. Choose one of: {', '.join(PROVIDERS)}")
    return name, PROVIDERS[name]()
