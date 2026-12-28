"""Given a garment image, tell the user how much of their body to photograph.

Groq only identifies the garment type. The advice itself comes from the fixed
table below, so it cannot drift between runs.

Usage: GROQ_API_KEY=... python3 spikes/capture_guide.py inputs/garment/white_tshirt.jpg
"""
import base64
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.request

MODEL = os.environ.get("GROQ_MODEL", "qwen/qwen3.8-27b")

ADVICE = {
    "upper": "Capture from the top of your head down to your hips.",
    "lower": "Capture from your waist down to your feet.",
    "full": "Capture your whole body, head to feet.",
}
COMMON = " Stand facing the camera, arms slightly away from your body, in even light."


def classify(image_path):
    mime = mimetypes.guess_type(image_path)[0] or "image/jpeg"
    with open(image_path, "rb") as f:
        data = base64.b64encode(f.read()).decode()
    prompt = (
        "What kind of clothing is this? Reply with one word only: "
        "upper (shirt, top, jacket), lower (trousers, shorts, skirt) "
        "or full (dress, jumpsuit)."
    )
    body = {
        "model": MODEL,
        "temperature": 0,
        "messages": [{"role": "user", "content": [
            {"type": "text", "text": prompt},
            {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{data}"}},
        ]}],
    }
    request = urllib.request.Request(
        "https://api.groq.com/openai/v1/chat/completions",
        data=json.dumps(body).encode(),
        headers={
            "Authorization": f"Bearer {os.environ['GROQ_API_KEY']}",
            "Content-Type": "application/json",
            "User-Agent": "tryon-spike",
        },
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        reply = json.load(response)["choices"][0]["message"]["content"]
    return parse(reply)


def parse(reply):
    # Reasoning models may put their thinking before the answer.
    answer = reply.split("</think>")[-1].lower()
    found = [kind for kind in ADVICE if kind in answer]
    if len(found) != 1:
        raise ValueError(f"Could not read a garment type from: {reply!r}")
    return found[0]


def advise(kind):
    return ADVICE[kind] + COMMON


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python3 spikes/capture_guide.py <garment image>")
    if not os.environ.get("GROQ_API_KEY"):
        sys.exit("Set GROQ_API_KEY first.")
    try:
        kind = classify(sys.argv[1])
    except urllib.error.HTTPError as error:
        sys.exit(f"Groq returned {error.code}: {error.read().decode()[:500]}")
    print(f"Garment: {kind}\n{advise(kind)}")
