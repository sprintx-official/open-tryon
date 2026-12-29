"""Optional provider: FASHN VTON v1.5 (Apache-2.0 code and weights) on a local GPU. Free, no API key, but slow on small GPUs.

Not the default. Needs `fashn_vton` installed and FASHN_WEIGHTS pointing at the downloaded weights."""
import importlib.util
import os
from pathlib import Path

from .base import ProviderError


def _patch_for_t4():
    """FASHN picks bfloat16 whenever PyTorch says it is 'supported'. On a T4 GPU that is a very slow
    emulation (30 steps never finish). Only use bfloat16 on Ampere or newer."""
    spec = importlib.util.find_spec("fashn_vton")
    if not spec or not spec.origin:
        return
    path = Path(spec.origin).parent / "pipeline.py"
    text = path.read_text()
    if "torch.cuda.is_bf16_supported()" in text:
        path.write_text(text.replace("torch.cuda.is_bf16_supported()", "(torch.cuda.get_device_capability()[0] >= 8)"))


def make_fashn():
    weights = os.environ.get("FASHN_WEIGHTS")
    if not weights:
        raise ProviderError("FASHN_WEIGHTS is not set. Point it at the folder with the FASHN weights.")
    try:
        _patch_for_t4()
        from fashn_vton import TryOnPipeline

        pipeline = TryOnPipeline(weights_dir=weights)
    except Exception as e:
        raise ProviderError(f"FASHN could not start ({type(e).__name__}: {e}). Is it installed and are the weights in {weights}?") from e

    def tryon(person, garment, category="tops", photo_type="flat-lay"):
        result = pipeline(person_image=person, garment_image=garment, category=category, garment_photo_type=photo_type)
        return result.images[0]

    return tryon
