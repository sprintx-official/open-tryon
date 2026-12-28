"""Put a shirt on each person photo with CatVTON, on CPU, and time it.

    .venv/bin/python spikes/catvton_cpu.py                      # all photos in inputs/person
    .venv/bin/python spikes/catvton_cpu.py --only 01 --steps 20 # one photo, quicker

Results go to outputs/: one image per photo, a before/after sheet and timings.csv.
"""
import argparse
import csv
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "third_party" / "CatVTON"))

import torch
from PIL import Image, ImageFilter, ImageOps

from model.cloth_masker import AutoMasker
from model.DensePose import DensePose
from model.pipeline import CatVTONPipeline

MODELS = ROOT / "models"


_setup_config = DensePose.setup_config


def _cpu_config(self):
    """CatVTON leaves detectron2 on its default device, which is CUDA."""
    cfg = _setup_config(self)
    cfg.defrost()
    cfg.MODEL.DEVICE = self.device
    cfg.freeze()
    return cfg


DensePose.setup_config = _cpu_config


def load(path):
    return ImageOps.exif_transpose(Image.open(path)).convert("RGB")


def crop_box(mask, size):
    """A box around the shirt area, with margin, in the model's aspect ratio.

    It may extend past the photo. Cropping first gives the shirt far more pixels
    on full-body photos, where the torso is otherwise too small to draw.
    """
    x0, y0, x1, y1 = mask.getbbox()
    w, h = (x1 - x0) * 1.4, (y1 - y0) * 1.4
    ratio = size[0] / size[1]
    if w / h < ratio:
        w = h * ratio
    else:
        h = w / ratio
    left, top = round((x0 + x1 - w) / 2), round((y0 + y1 - h) / 2)
    return (left, top, left + round(w), top + round(h))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--garment", default=str(ROOT / "inputs/garment/black_tshirt.jpg"))
    parser.add_argument("--people", default=str(ROOT / "inputs/person"))
    parser.add_argument("--out", default=str(ROOT / "outputs"))
    parser.add_argument("--only", help="run photos whose name starts with this")
    parser.add_argument("--width", type=int, default=384)
    parser.add_argument("--height", type=int, default=512)
    parser.add_argument("--steps", type=int, default=30)
    args = parser.parse_args()
    for name in ("garment", "people", "out"):
        setattr(args, name, str(Path(getattr(args, name)).resolve()))
    os.chdir(ROOT / "third_party")  # DensePose writes temp files to the working directory

    people = sorted(p for p in Path(args.people).iterdir()
                    if p.suffix.lower() in (".jpg", ".jpeg", ".png")
                    and p.name.startswith(args.only or ""))
    if not people:
        sys.exit("No matching photos.")
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    size = (args.width, args.height)

    torch.cuda.manual_seed = lambda *a, **k: None  # AutoMasker calls it on CPU too
    masker = AutoMasker(str(MODELS / "catvton/DensePose"), str(MODELS / "catvton/SCHP"), device="cpu")
    pipeline = CatVTONPipeline(
        str(MODELS / "sd-inpainting"), str(MODELS / "catvton"), "mix",
        weight_dtype=torch.float32, device="cpu", skip_safety_check=True, use_tf32=False,
    )
    garment = load(args.garment)

    for path in people:
        start = time.time()
        photo = load(path)
        photo.thumbnail((1024, 1024))
        # The masker fails unless both sides divide evenly.
        photo = photo.resize((photo.width // 8 * 8, photo.height // 8 * 8), Image.LANCZOS)
        mask = masker(photo, "upper")["mask"]

        box = crop_box(mask, size)
        inside = (-box[0], -box[1])
        canvas = Image.new("RGB", (box[2] - box[0], box[3] - box[1]), "white")
        canvas.paste(photo, inside)
        canvas_mask = Image.new("L", canvas.size, 0)
        canvas_mask.paste(mask.convert("L"), inside)

        small_mask = canvas_mask.resize(size, Image.NEAREST).filter(ImageFilter.MaxFilter(9))
        soft_mask = small_mask.filter(ImageFilter.GaussianBlur(3))
        generated = pipeline(
            canvas.resize(size, Image.LANCZOS), garment, soft_mask,
            num_inference_steps=args.steps, guidance_scale=2.5,
            width=args.width, height=args.height, generator=torch.Generator().manual_seed(42),
        )[0]
        # Keep the original full-resolution pixels (face, background) outside the shirt.
        canvas = Image.composite(
            generated.resize(canvas.size, Image.LANCZOS), canvas,
            soft_mask.resize(canvas.size, Image.BILINEAR),
        )
        result = photo.copy()
        result.paste(canvas, box[:2])  # anything past the photo edge is clipped
        seconds = time.time() - start

        result.save(out / f"{path.stem}.jpg", quality=95)
        sheet = Image.new("RGB", (result.width * 2, result.height), "white")
        sheet.paste(photo, (0, 0))
        sheet.paste(result, (result.width, 0))
        sheet.save(out / f"{path.stem}_compare.jpg", quality=90)

        log = out / "timings.csv"
        new = not log.exists()
        with log.open("a", newline="") as f:
            writer = csv.writer(f)
            if new:
                writer.writerow(["photo", "garment", "width", "height", "steps", "seconds"])
            writer.writerow([path.name, Path(args.garment).name, *size, args.steps, round(seconds)])
        print(f"{path.name}: {seconds:.0f}s", flush=True)


if __name__ == "__main__":
    main()
