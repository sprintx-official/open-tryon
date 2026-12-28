"""Virtual try-on with Leffa (MIT licence) over a folder of person photos.

Works on a GPU (Kaggle, Colab) and, slowly, on a CPU.

    python spikes/leffa_run.py --leffa third_party/Leffa --people inputs/person \
        --garment inputs/garment/white_tshirt.jpg --out outputs_leffa

Output: one image per photo (768x1024, the model's native size), a before/after
sheet, and timings.csv.
"""
import argparse
import csv
import sys
import time
from pathlib import Path

import numpy as np
import torch
from huggingface_hub import snapshot_download
from PIL import Image, ImageOps

WEIGHTS = ["densepose/*", "humanparsing/*", "openpose/*",
           "stable-diffusion-inpainting/*", "virtual_tryon.pth"]  # skips the 20 GB pose model


def patch_low_memory_load(leffa):
    """Memory-map the 7 GB checkpoint instead of copying it into RAM (Colab has 12 GB)."""
    path = leffa / "leffa" / "model.py"
    text = path.read_text()
    if 'map_location="cpu")' in text:
        path.write_text(text.replace('map_location="cpu")', 'map_location="cpu", mmap=True)'))


def patch_old_scipy_import(leffa):
    """Leffa imports scipy.ndimage.filters, which newer SciPy no longer has."""
    for path in (leffa / "preprocess").rglob("*.py"):
        text = path.read_text()
        if "scipy.ndimage.filters" in text:
            path.write_text(text.replace("scipy.ndimage.filters", "scipy.ndimage"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--leffa", required=True, help="folder holding the Leffa code")
    parser.add_argument("--people", required=True)
    parser.add_argument("--garment", required=True)
    parser.add_argument("--out", default="outputs_leffa")
    parser.add_argument("--only", help="run photos whose name starts with this")
    parser.add_argument("--steps", type=int, default=30)
    args = parser.parse_args()

    leffa = Path(args.leffa).resolve()
    patch_old_scipy_import(leffa)
    patch_low_memory_load(leffa)
    sys.path.insert(0, str(leffa))
    ckpts = leffa / "ckpts"
    snapshot_download("franciszzj/Leffa", local_dir=str(ckpts), allow_patterns=WEIGHTS)

    from leffa.inference import LeffaInference
    from leffa.model import LeffaModel
    from leffa.transform import LeffaTransform
    from leffa_utils.densepose_predictor import DensePosePredictor
    from leffa_utils.utils import get_agnostic_mask_hd, resize_and_center
    from preprocess.humanparsing.run_parsing import Parsing
    from preprocess.openpose.run_openpose import OpenPose

    gpu = torch.cuda.is_available()
    print("device:", torch.cuda.get_device_name(0) if gpu else "CPU (slow)", flush=True)

    parsing = Parsing(str(ckpts / "humanparsing/parsing_atr.onnx"), str(ckpts / "humanparsing/parsing_lip.onnx"))
    openpose = OpenPose(str(ckpts / "openpose/body_pose_model.pth"))
    densepose = DensePosePredictor(str(ckpts / "densepose/densepose_rcnn_R_50_FPN_s1x.yaml"),
                                   str(ckpts / "densepose/model_final_162be9.pkl"))
    model = LeffaModel(
        pretrained_model_name_or_path=str(ckpts / "stable-diffusion-inpainting"),
        pretrained_model=str(ckpts / "virtual_tryon.pth"),
        dtype="float16" if gpu else "float32",
    )
    inference = LeffaInference(model=model)
    if not gpu:
        inference.pipe.device = "cpu"  # Leffa's pipeline assumes CUDA
    transform = LeffaTransform()

    people = sorted(p for p in Path(args.people).iterdir()
                    if p.suffix.lower() in (".jpg", ".jpeg", ".png")
                    and p.name.startswith(args.only or ""))
    if not people:
        sys.exit("No matching photos.")
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    garment = resize_and_center(ImageOps.exif_transpose(Image.open(args.garment)).convert("RGB"), 768, 1024)

    for path in people:
        start = time.time()
        person = resize_and_center(ImageOps.exif_transpose(Image.open(path)).convert("RGB"), 768, 1024)
        small = person.resize((384, 512))
        parse, _ = parsing(small)
        mask = get_agnostic_mask_hd(parse, openpose(small), "upper_body").resize((768, 1024))
        seg = densepose.predict_seg(np.array(person))[:, :, ::-1]

        data = transform({"src_image": [person], "ref_image": [garment],
                          "mask": [mask], "densepose": [Image.fromarray(seg)]})
        if gpu:
            torch.cuda.synchronize()
        generate_start = time.time()
        result = inference(data, ref_acceleration=False, num_inference_steps=args.steps,
                           guidance_scale=2.5, seed=42, repaint=False)["generated_image"][0]
        if gpu:
            torch.cuda.synchronize()
        generate_seconds = time.time() - generate_start
        total_seconds = time.time() - start

        result.save(out / f"{path.stem}.jpg", quality=95)
        sheet = Image.new("RGB", (person.width * 2, person.height), "white")
        sheet.paste(person, (0, 0))
        sheet.paste(result, (person.width, 0))
        sheet.save(out / f"{path.stem}_compare.jpg", quality=90)

        log = out / "timings.csv"
        new = not log.exists()
        with log.open("a", newline="") as f:
            writer = csv.writer(f)
            if new:
                writer.writerow(["photo", "garment", "width", "height", "steps", "generate_seconds", "total_seconds"])
            writer.writerow([path.name, Path(args.garment).name, 768, 1024, args.steps,
                             round(generate_seconds, 1), round(total_seconds, 1)])
        print(f"{path.name}: generate {generate_seconds:.1f}s, total {total_seconds:.1f}s", flush=True)


if __name__ == "__main__":
    main()
