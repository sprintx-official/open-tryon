"""What to photograph for each kind of garment: the built-in advice, plus an optional AI sentence."""
import json
import os
from pathlib import Path

GUIDES = {
    "tops": {
        "part": "Upper body",
        "headline": "Take a photo from your head down to your hips (a full-body photo works too).",
        "tips": [
            "Face the camera, standing straight.",
            "Arms relaxed at your sides, not crossed and not in pockets.",
            "Good light on your front, plain background if you can.",
            "Wear something fitted on top. Loose clothes can show through.",
        ],
    },
    "bottoms": {
        "part": "Waist to feet",
        "headline": "Take a photo from your waist down to your feet. Your feet must be in the photo.",
        "tips": [
            "Hold your phone upright and stand a few steps back.",
            "Stand straight with your feet visible.",
            "Good light, plain floor and background if you can.",
            "Wear fitted bottoms. Baggy ones can show through.",
        ],
    },
    "one-pieces": {
        "part": "Full body",
        "headline": "Take a full-body photo, from your head to your feet.",
        "tips": [
            "Stand straight and face the camera, arms at your sides.",
            "Step back so your whole body fits, with your feet in the photo.",
            "Good light on your front, plain background if you can.",
            "Wear something fitted. Loose clothes can show through.",
        ],
    },
}


def ai_guide(garment, garment_path, category):
    """Ask a vision model on Groq what to photograph for this item. Falls back to the built-in advice if
    GROQ_API_KEY / GROQ_MODEL are not set or anything fails. Returns the extra sentence or None."""
    key, model = os.environ.get("GROQ_API_KEY"), os.environ.get("GROQ_MODEL")
    if not key or not model:
        return None
    try:
        import base64
        import urllib.request

        b64 = base64.b64encode((Path(garment_path)).read_bytes()).decode()
        body = json.dumps({"model": model, "max_tokens": 80, "messages": [{"role": "user", "content": [
            {"type": "text", "text": f"This is a clothing item ({garment['name']}). In one short sentence, tell a shopper which "
                                     f"part of their body to photograph to try it on ({GUIDES[category]['part']})."},
            {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + b64}}]}]}).encode()
        req = urllib.request.Request("https://api.groq.com/openai/v1/chat/completions", body,
                                     {"Authorization": "Bearer " + key, "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=15) as r:
            return json.load(r)["choices"][0]["message"]["content"].strip()
    except Exception:
        return None
