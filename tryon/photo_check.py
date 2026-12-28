"""Photo check: reject photos the model will handle badly, and tell the user how to retake them."""
import cv2
import numpy as np

from .guides import GUIDES

FACE = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")


def check_photo(img, category="tops"):
    """Return a list of problems (empty = photo is fine). Each message tells the user what to change."""
    problems = []
    part = GUIDES[category]["part"].lower()
    w, h = img.size
    if min(w, h) < 512:
        problems.append("The photo is too small. Use one at least 512 pixels wide.")
    min_ratio = {"tops": 1.0, "bottoms": 1.5, "one-pieces": 1.25}[category]
    if h / w < min_ratio:
        problems.append(f"Hold your phone upright so your {part} fits in the frame.")

    scale = 1024 / max(w, h)
    small = img.resize((max(1, round(w * scale)), max(1, round(h * scale))))
    gray = cv2.cvtColor(np.array(small.convert("RGB")), cv2.COLOR_RGB2GRAY)
    mean = float(gray.mean())
    if mean < 70:
        problems.append("The photo is too dark. Stand facing a window or a bright light.")
    elif mean > 215:
        problems.append("The photo is too bright. Move out of direct sunlight or turn off the glare.")

    faces = FACE.detectMultiScale(gray, 1.1, 5, minSize=(max(24, gray.shape[0] // 40),) * 2)
    H, W = gray.shape
    if len(faces) == 0:
        if category != "bottoms":  # a waist-to-feet photo may not show a face
            problems.append("We can't see a face looking at the camera. Stand straight and face the camera.")
        return problems
    x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])
    face_h, cy, cx = fh / H, (y + fh / 2) / H, (x + fw / 2) / W
    if category == "tops":
        if face_h > 0.30:
            problems.append("You are too close. Step back so we can see you from your head down to your hips.")
        elif face_h < 0.05:
            problems.append("You are too far away. Step closer so you fill most of the photo.")
        elif cy > 0.45:
            problems.append("Your head is too low in the photo. Leave a little space above your head.")
    elif category == "bottoms":
        if face_h > 0.12:
            problems.append("We can see too much of your top half. Take the photo from your waist down to your feet.")
    else:  # one-pieces
        if face_h > 0.12:
            problems.append("We can only see the top of your body. Step back so your whole body, head to feet, is in the photo.")
        elif cy > 0.40:
            problems.append("Your feet may be cut off. Make sure your whole body, head to feet, fits in the photo.")
        elif face_h < 0.025:
            problems.append("You are too far away. Step a little closer so you fill most of the photo.")
    if category != "bottoms" and not 0.25 < cx < 0.75:
        problems.append("Stand in the middle of the photo.")
    if len(faces) > 1 and sorted(f[2] * f[3] for f in faces)[-2] > 0.5 * fw * fh:
        problems.append("More than one person is in the photo. Only you should be in it.")
    return problems
