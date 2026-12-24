"""FASHN VTON v1.5 (Apache-2.0) over a folder of person photos.

Colab:  python fashn_run.py --people /content/photos --garment /content/garment/white_tshirt.jpg --out /content/outputs_fashn
Output: one image per photo, a before/after sheet, and timings.csv.
"""
import argparse
import csv
import time
from pathlib import Path

import torch
from PIL import Image, ImageOps
from fashn_vton import TryOnPipeline


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--weights-dir", default="/content/fashn-vton-1.5/weights")
    parser.add_argument("--people", required=True)
    parser.add_argument("--garment", required=True)
    parser.add_argument("--out", default="/content/outputs_fashn")
    parser.add_argument("--only", help="run photos whose name starts with this")
    parser.add_argument("--category", default="tops")
    parser.add_argument("--garment-type", default="flat-lay")
    args = parser.parse_args()

    gpu = torch.cuda.is_available()
    print("device:", torch.cuda.get_device_name(0) if gpu else "CPU (slow)", flush=True)
    pipeline = TryOnPipeline(weights_dir=args.weights_dir)

    garment = ImageOps.exif_transpose(Image.open(args.garment)).convert("RGB")
    people = sorted(p for p in Path(args.people).iterdir()
                    if p.suffix.lower() in (".jpg", ".jpeg", ".png")
                    and p.name.startswith(args.only or ""))
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    log = out / "timings.csv"

    for path in people:
        person = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
        if gpu:
            torch.cuda.synchronize()
        start = time.time()
        # Official defaults (model card): 30 steps, guidance 1.5, seed 42.
        result = pipeline(person_image=person, garment_image=garment, category=args.category,
                          garment_photo_type=args.garment_type)
        if gpu:
            torch.cuda.synchronize()
        seconds = time.time() - start

        image = result.images[0]
        image.save(out / f"{path.stem}.jpg", quality=95)
        left = person.resize((round(person.width * image.height / person.height), image.height))
        sheet = Image.new("RGB", (left.width + image.width, image.height), "white")
        sheet.paste(left, (0, 0))
        sheet.paste(image, (left.width, 0))
        sheet.save(out / f"{path.stem}_compare.jpg", quality=90)

        new = not log.exists()
        with log.open("a", newline="") as f:
            writer = csv.writer(f)
            if new:
                writer.writerow(["photo", "garment", "width", "height", "seconds"])
            writer.writerow([path.name, Path(args.garment).name, image.width, image.height, round(seconds, 1)])
        print(f"{path.name}: {seconds:.1f}s, {image.width}x{image.height}", flush=True)


if __name__ == "__main__":
    main()
