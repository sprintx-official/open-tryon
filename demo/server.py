"""Try-on demo server: one page, one shirt, a pluggable try-on provider behind it (see providers.py; default FASHN VTON v1.5).

Run on Colab (GPU):   python demo/server.py
Run locally (no GPU): DEMO_MOCK=1 python demo/server.py     (fake result after 6 s, for testing the page)

Endpoints
  GET  /                  the page
  GET  /api/garments      shirts the page offers
  POST /api/tryon         photo + garment id -> job id (runs the photo check first, 422 if it fails)
  GET  /api/status/{id}   queued / running / done / error, with queue position and elapsed seconds
  GET  /api/result/{id}   the finished image (add ?download=1 for a download)
"""
import io
import json
import os
import queue
import threading
import time
import uuid
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps

from providers import load_provider

HERE = Path(__file__).resolve().parent
MOCK = os.environ.get("DEMO_MOCK") == "1"
MAX_UPLOAD = 12 * 1024 * 1024
KEEP_SECONDS = 3600  # results are deleted after an hour

GARMENTS = json.loads((HERE / "garments.json").read_text())

app = FastAPI(title="open-tryon demo")
jobs = {}
todo = queue.Queue()
state = {"model": "loading", "provider": None, "error": None}


# ---------------------------------------------------------------- photo check
FACE = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")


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


def ai_guide(garment, category):
    """Ask a vision model on Groq what to photograph for this item. Falls back to the built-in advice if
    GROQ_API_KEY / GROQ_MODEL are not set or anything fails. Returns the extra sentence or None."""
    key, model = os.environ.get("GROQ_API_KEY"), os.environ.get("GROQ_MODEL")
    if not key or not model:
        return None
    try:
        import base64
        import urllib.request

        b64 = base64.b64encode((HERE / "garments" / garment["file"]).read_bytes()).decode()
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


# ----------------------------------------------------------------- the model
def worker():
    """Loads the provider (see providers.py), then runs queued jobs one at a time."""
    try:
        state["provider"], tryon = load_provider(MOCK)
        state["model"] = "ready"
    except Exception as e:  # shown on the page
        state["model"], state["error"] = "failed", f"{type(e).__name__}: {e}"
        return
    while True:
        job_id = todo.get()
        job = jobs.get(job_id)
        if not job:
            continue
        job["state"], job["started"] = "running", time.time()
        try:
            person = Image.open(job["photo"]).convert("RGB")
            garment = Image.open(job["garment_path"]).convert("RGB")
            out = tryon(person, garment, category=job["category"], photo_type=job["photo_type"])
            out.save(job["result"], format="PNG")
            job["state"] = "done"
        except Exception as e:
            job["state"], job["error"] = "error", f"{type(e).__name__}: {e}"
        job["finished"] = time.time()


def cleanup():
    while True:
        time.sleep(300)
        cutoff = time.time() - KEEP_SECONDS
        for job_id, job in list(jobs.items()):
            if job["created"] < cutoff and job["state"] in ("done", "error"):
                for key in ("photo", "result"):
                    Path(job[key]).unlink(missing_ok=True)
                jobs.pop(job_id, None)


# ---------------------------------------------------------------------- api
DATA = Path(os.environ.get("DEMO_DATA", "/tmp/tryon_demo"))
DATA.mkdir(parents=True, exist_ok=True)


@app.get("/api/garments")
def garments():
    return [{"id": g["id"], "name": g["name"], "category": g.get("category", "tops"), "part": GUIDES[g.get("category", "tops")]["part"], "image": f"/garments/{g['file']}"} for g in GARMENTS]


@app.get("/api/health")
def health():
    return {"model": state["model"], "error": state["error"], "queued": todo.qsize(), "mock": MOCK, "provider": state["provider"]}


@app.get("/api/guide/{garment_id}")
def guide(garment_id: str):
    g = next((g for g in GARMENTS if g["id"] == garment_id), None)
    if not g:
        raise HTTPException(404, "Unknown item.")
    cat = g.get("category", "tops")
    info = GUIDES[cat]
    return {"part": info["part"], "headline": info["headline"], "tips": info["tips"], "ai": ai_guide(g, cat)}


@app.post("/api/tryon")
async def tryon(photo: UploadFile = File(...), garment: str = Form(...)):
    g = next((g for g in GARMENTS if g["id"] == garment), None)
    if not g:
        raise HTTPException(400, "Unknown shirt.")
    if state["model"] == "failed":
        raise HTTPException(503, f"The model failed to start: {state['error']}")
    data = await photo.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "That file is too big. Use a photo under 12 MB.")
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    except Exception:
        raise HTTPException(400, "We couldn't read that file. Please upload a JPG or PNG photo.")
    cat = g.get("category", "tops")
    problems = check_photo(img, cat)
    if problems:
        return JSONResponse(status_code=422, content={"problems": problems, "tips": GUIDES[cat]["tips"]})
    job_id = uuid.uuid4().hex
    photo_path, result_path = DATA / f"{job_id}_in.jpg", DATA / f"{job_id}_out.png"
    img.save(photo_path, quality=95)
    jobs[job_id] = {"state": "queued", "created": time.time(), "photo": str(photo_path), "result": str(result_path),
                    "garment_path": str(HERE / "garments" / g["file"]), "photo_type": g.get("photo_type", "flat-lay"), "category": cat}
    todo.put(job_id)
    return {"job_id": job_id}


@app.get("/api/status/{job_id}")
def status(job_id: str):
    job = jobs.get(job_id)
    if not job:
        raise HTTPException(404, "That job has expired. Please try again.")
    ahead = sum(1 for j in jobs.values() if j["state"] in ("queued", "running") and j["created"] < job["created"])
    out = {"state": job["state"], "ahead": ahead if job["state"] == "queued" else 0, "model": state["model"],
           "elapsed": round(time.time() - (job.get("started") or job["created"]))}
    if job["state"] == "error":
        out["error"] = job.get("error", "Something went wrong.")
    return out


@app.get("/api/result/{job_id}")
def result(job_id: str, download: int = 0):
    job = jobs.get(job_id)
    if not job or job["state"] != "done":
        raise HTTPException(404, "No result yet.")
    headers = {"Content-Disposition": 'attachment; filename="tryon-result.png"'} if download else {}
    return Response(Path(job["result"]).read_bytes(), media_type="image/png", headers=headers)


app.mount("/garments", StaticFiles(directory=HERE / "garments"), name="garments")
app.mount("/", StaticFiles(directory=HERE / "static", html=True), name="static")

threading.Thread(target=worker, daemon=True).start()
threading.Thread(target=cleanup, daemon=True).start()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
