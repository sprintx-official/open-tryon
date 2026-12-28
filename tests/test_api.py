import io
import time

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import web.app as web_app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(web_app, "check_photo", lambda img, cat="tops": [])
    with TestClient(web_app.create_app(mock=True, data_dir=tmp_path)) as c:
        yield c


def photo_bytes(size=(600, 900)):
    buf = io.BytesIO()
    Image.new("RGB", size, (120, 130, 140)).save(buf, "JPEG")
    return buf.getvalue()


def wait_done(client, job_id, seconds=10):
    end = time.time() + seconds
    while time.time() < end:
        s = client.get(f"/api/status/{job_id}").json()
        if s["state"] in ("done", "error"):
            return s
        time.sleep(0.1)
    raise AssertionError("job did not finish")


def test_health_and_garments(client):
    end = time.time() + 5
    while client.get("/api/health").json()["model"] == "loading" and time.time() < end:
        time.sleep(0.05)
    assert client.get("/api/health").json()["provider"] == "mock"
    assert len(client.get("/api/garments").json()) >= 1


def test_full_flow_returns_a_png_and_a_download(client):
    gid = client.get("/api/garments").json()[0]["id"]
    r = client.post("/api/tryon", files={"photo": ("me.jpg", photo_bytes(), "image/jpeg")}, data={"garment": gid})
    assert r.status_code == 200
    job_id = r.json()["job_id"]
    assert wait_done(client, job_id)["state"] == "done"
    res = client.get(f"/api/result/{job_id}")
    assert res.status_code == 200 and res.headers["content-type"] == "image/png"
    assert "attachment" in client.get(f"/api/result/{job_id}?download=1").headers["content-disposition"]


def test_unknown_garment_is_rejected(client):
    r = client.post("/api/tryon", files={"photo": ("me.jpg", photo_bytes(), "image/jpeg")}, data={"garment": "nope"})
    assert r.status_code == 400


def test_unreadable_file_is_rejected(client):
    gid = client.get("/api/garments").json()[0]["id"]
    r = client.post("/api/tryon", files={"photo": ("me.txt", b"not an image", "text/plain")}, data={"garment": gid})
    assert r.status_code == 400


def test_bad_photo_gets_422_with_reasons(tmp_path, monkeypatch):
    monkeypatch.setattr(web_app, "check_photo", lambda img, cat="tops": ["The photo is too dark."])
    with TestClient(web_app.create_app(mock=True, data_dir=tmp_path)) as c:
        gid = c.get("/api/garments").json()[0]["id"]
        r = c.post("/api/tryon", files={"photo": ("me.jpg", photo_bytes(), "image/jpeg")}, data={"garment": gid})
    assert r.status_code == 422 and r.json()["problems"] == ["The photo is too dark."]


def test_failed_provider_blocks_new_jobs(tmp_path):
    from tryon.providers import ProviderError

    def broken(mock):
        raise ProviderError("no GPU")

    with TestClient(web_app.create_app(mock=False, data_dir=tmp_path, loader=broken)) as c:
        time.sleep(0.3)
        gid = c.get("/api/garments").json()[0]["id"]
        r = c.post("/api/tryon", files={"photo": ("me.jpg", photo_bytes(), "image/jpeg")}, data={"garment": gid})
    assert r.status_code == 503
