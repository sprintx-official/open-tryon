"""The web app: routes only. Logic lives in the `tryon` package.

Run with OpenAI:       OPENAI_API_KEY=... python -m web.app
Run without a key:     DEMO_MOCK=1 python -m web.app

  GET  /                  the page
  GET  /api/garments      shirts the page offers
  GET  /api/health        model state, provider name, queue length
  GET  /api/guide/{id}    what to photograph for this item
  POST /api/tryon         photo + garment id -> job id (runs the photo check first, 422 if it fails)
  GET  /api/status/{id}   queued / running / done / error
  GET  /api/result/{id}   the finished image (add ?download=1 for a download)
"""
import io
import json
import os
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps

from tryon.guides import GUIDES, ai_guide
from tryon.jobs import JobQueue
from tryon.photo_check import check_photo

HERE = Path(__file__).resolve().parent
MAX_UPLOAD = 12 * 1024 * 1024


def create_app(mock=None, data_dir=None, loader=None):
    mock = os.environ.get("DEMO_MOCK") == "1" if mock is None else mock
    garments = json.loads((HERE / "garments.json").read_text())
    kwargs = {"loader": loader} if loader else {}
    jobs = JobQueue(data_dir or os.environ.get("DEMO_DATA", "/tmp/tryon_demo"), mock=mock, **kwargs)
    app = FastAPI(title="open-tryon")
    app.state.jobs = jobs

    def find(garment_id):
        return next((g for g in garments if g["id"] == garment_id), None)

    @app.get("/api/garments")
    def list_garments():
        return [{"id": g["id"], "name": g["name"], "category": g.get("category", "tops"),
                 "part": GUIDES[g.get("category", "tops")]["part"], "image": f"/garments/{g['file']}"} for g in garments]

    @app.get("/api/health")
    def health():
        return {"model": jobs.state["model"], "error": jobs.state["error"], "queued": jobs.todo.qsize(),
                "mock": mock, "provider": jobs.state["provider"]}

    @app.get("/api/guide/{garment_id}")
    def guide(garment_id: str):
        g = find(garment_id)
        if not g:
            raise HTTPException(404, "Unknown item.")
        cat = g.get("category", "tops")
        info = GUIDES[cat]
        return {"part": info["part"], "headline": info["headline"], "tips": info["tips"],
                "ai": ai_guide(g, HERE / "garments" / g["file"], cat)}

    @app.post("/api/tryon")
    async def tryon(photo: UploadFile = File(...), garment: str = Form(...)):
        g = find(garment)
        if not g:
            raise HTTPException(400, "Unknown shirt.")
        if jobs.state["model"] == "failed":
            raise HTTPException(503, f"The model failed to start: {jobs.state['error']}")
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
        job_id = jobs.submit(img, HERE / "garments" / g["file"], cat, g.get("photo_type", "flat-lay"))
        return {"job_id": job_id}

    @app.get("/api/status/{job_id}")
    def status(job_id: str):
        out = jobs.status(job_id)
        if not out:
            raise HTTPException(404, "That job has expired. Please try again.")
        return out

    @app.get("/api/result/{job_id}")
    def result(job_id: str, download: int = 0):
        path = jobs.result_path(job_id)
        if not path:
            raise HTTPException(404, "No result yet.")
        headers = {"Content-Disposition": 'attachment; filename="tryon-result.png"'} if download else {}
        return Response(path.read_bytes(), media_type="image/png", headers=headers)

    app.mount("/garments", StaticFiles(directory=HERE / "garments"), name="garments")
    app.mount("/", StaticFiles(directory=HERE / "static", html=True), name="static")
    jobs.start()
    return app


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(create_app(), host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
