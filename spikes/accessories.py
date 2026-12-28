"""Place glasses or a cap on a face. A flat 2D overlay, not an AI model.

    .venv/bin/python spikes/accessories.py glasses inputs/person/02_warm_wall_man.jpg
    .venv/bin/python spikes/accessories.py cap inputs/person/02_warm_wall_man.jpg

It suits front-facing photos. Turned or tilted heads will look wrong.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent


def load(path):
    return np.array(ImageOps.exif_transpose(Image.open(path)).convert("RGB"))


def cut_out_glasses(item):
    """Keep pixels clearly darker or more colourful than the plain background."""
    hsv = cv2.cvtColor(item, cv2.COLOR_RGB2HSV).astype(int)
    edge = np.concatenate([hsv[0], hsv[-1], hsv[:, 0], hsv[:, -1]])
    background = np.median(edge[:, 2])
    alpha = ((hsv[..., 2] < background - 60) | (hsv[..., 1] > 90)).astype(np.uint8) * 255
    return trim(item, alpha)


def cut_out_cap(item):
    """GrabCut, assuming the cap sits inside the middle of the picture."""
    h, w = item.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    rect = (int(w * 0.1), int(h * 0.1), int(w * 0.8), int(h * 0.8))
    models = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.grabCut(item, mask, rect, *models, 5, cv2.GC_INIT_WITH_RECT)
    alpha = np.isin(mask, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8) * 255
    count, labels, stats, _ = cv2.connectedComponentsWithStats(alpha)
    if count > 1:  # drop stray shadow specks
        alpha = (labels == 1 + stats[1:, cv2.CC_STAT_AREA].argmax()).astype(np.uint8) * 255
    return trim(item, alpha)


def trim(item, alpha):
    ys, xs = np.nonzero(alpha)
    if not len(xs):
        sys.exit("Could not separate the item from its background.")
    box = np.s_[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    return np.dstack([item[box], cv2.GaussianBlur(alpha[box], (3, 3), 0)])


def find_face(photo):
    detector = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    gray = cv2.cvtColor(photo, cv2.COLOR_RGB2GRAY)
    faces = detector.detectMultiScale(gray, 1.1, 6, minSize=(40, 40))
    if not len(faces):
        sys.exit("No front-facing face found in this photo.")
    return max(faces, key=lambda f: f[2] * f[3])


def find_eyes(photo, face):
    """Return (midpoint, tilt in degrees) from both eyes, or None."""
    x, y, w, h = face
    detector = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_eye.xml")
    upper = cv2.cvtColor(photo[y:y + int(h * 0.6), x:x + w], cv2.COLOR_RGB2GRAY)
    found = detector.detectMultiScale(upper, 1.05, 4, minSize=(w // 10, w // 10))
    sides = {}
    for ex, ey, ew, eh in sorted(found, key=lambda e: -e[2]):
        cx, cy = x + ex + ew / 2, y + ey + eh / 2
        sides.setdefault(cx > x + w / 2, (cx, cy))
    if len(sides) < 2:
        return None
    (lx, ly), (rx, ry) = sides[False], sides[True]
    return ((lx + rx) / 2, (ly + ry) / 2), float(np.degrees(np.arctan2(ry - ly, rx - lx)))


def place(photo, rgba, face, kind):
    x, y, w, h = face
    (cx, cy), tilt = find_eyes(photo, face) or ((x + w / 2, y + h * 0.40), 0.0)
    width = int(w * (0.86 if kind == "glasses" else 1.2))
    height = int(rgba.shape[0] * width / rgba.shape[1])
    item = Image.fromarray(rgba, "RGBA").resize((width, height), Image.LANCZOS)
    # Offset of the item's centre from the eye line, rotated with the head.
    lift = 0 if kind == "glasses" else h * 0.13 + height / 2
    angle = np.radians(tilt)
    centre_x, centre_y = cx + lift * np.sin(angle), cy - lift * np.cos(angle)
    item = item.rotate(-tilt, resample=Image.BICUBIC, expand=True)
    result = Image.fromarray(photo)
    result.paste(item, (int(centre_x - item.width / 2), int(centre_y - item.height / 2)), item)
    return result


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("glasses", "cap"):
        sys.exit("usage: accessories.py glasses|cap <person photo>")
    kind, path = sys.argv[1], Path(sys.argv[2])
    photo = load(path)
    item = load(ROOT / "inputs/accessory" / f"{kind}.jpg")
    rgba = cut_out_glasses(item) if kind == "glasses" else cut_out_cap(item)
    out = ROOT / "outputs" / kind
    out.mkdir(parents=True, exist_ok=True)
    place(photo, rgba, find_face(photo), kind).save(out / path.name, quality=95)
    print(out / path.name)


if __name__ == "__main__":
    main()
