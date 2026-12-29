"""Job queue: runs one try-on at a time through a provider, keeps results for an hour."""
import queue
import threading
import time
import uuid
from pathlib import Path

from PIL import Image

from .providers import ProviderError, load_provider


class JobQueue:
    def __init__(self, data_dir, mock=False, keep_seconds=3600, loader=load_provider):
        self.data = Path(data_dir)
        self.data.mkdir(parents=True, exist_ok=True)
        self.mock, self.keep, self.loader = mock, keep_seconds, loader
        self.jobs = {}
        self.todo = queue.Queue()
        self.state = {"model": "loading", "provider": None, "error": None}

    def start(self):
        threading.Thread(target=self._worker, daemon=True).start()
        threading.Thread(target=self._cleanup, daemon=True).start()

    def submit(self, photo, garment_path, category, photo_type):
        job_id = uuid.uuid4().hex
        photo_path, result_path = self.data / f"{job_id}_in.jpg", self.data / f"{job_id}_out.png"
        photo.save(photo_path, quality=95)
        self.jobs[job_id] = {"state": "queued", "created": time.time(), "photo": str(photo_path),
                             "result": str(result_path), "garment_path": str(garment_path),
                             "photo_type": photo_type, "category": category}
        self.todo.put(job_id)
        return job_id

    def status(self, job_id):
        job = self.jobs.get(job_id)
        if not job:
            return None
        ahead = sum(1 for j in self.jobs.values() if j["state"] in ("queued", "running") and j["created"] < job["created"])
        out = {"state": job["state"], "ahead": ahead if job["state"] == "queued" else 0, "model": self.state["model"],
               "elapsed": round(time.time() - (job.get("started") or job["created"]))}
        if job["state"] == "error":
            out["error"] = job.get("error", "Something went wrong.")
        return out

    def result_path(self, job_id):
        job = self.jobs.get(job_id)
        return Path(job["result"]) if job and job["state"] == "done" else None

    def _worker(self):
        try:
            self.state["provider"], tryon = self.loader(self.mock)
            self.state["model"] = "ready"
        except Exception as e:
            self.state["model"] = "failed"
            self.state["error"] = str(e) if isinstance(e, ProviderError) else f"{type(e).__name__}: {e}"
            return
        while True:
            job = self.jobs.get(self.todo.get())
            if not job:
                continue
            job["state"], job["started"] = "running", time.time()
            try:
                person = Image.open(job["photo"]).convert("RGB")
                garment = Image.open(job["garment_path"]).convert("RGB")
                tryon(person, garment, category=job["category"], photo_type=job["photo_type"]).save(job["result"], format="PNG")
                job["state"] = "done"
            except Exception as e:
                job["state"], job["error"] = "error", str(e) if isinstance(e, ProviderError) else f"{type(e).__name__}: {e}"
            job["finished"] = time.time()

    def _cleanup(self):
        while True:
            time.sleep(300)
            cutoff = time.time() - self.keep
            for job_id, job in list(self.jobs.items()):
                if job["created"] < cutoff and job["state"] in ("done", "error"):
                    for key in ("photo", "result"):
                        Path(job[key]).unlink(missing_ok=True)
                    self.jobs.pop(job_id, None)
