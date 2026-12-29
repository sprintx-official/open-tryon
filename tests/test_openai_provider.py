import base64
import io
import json
import urllib.error

import pytest
from PIL import Image

from tryon.providers import PROVIDERS, ProviderError, load_provider
from tryon.providers import openai_images

LEAK = "-".join(["zz", "not", "a", "real", "value"])


def png_b64(color="red"):
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), color).save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


class FakeResponse:
    def __init__(self, payload):
        self.payload = json.dumps(payload).encode()

    def read(self, *a):
        return self.payload

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def http_error(status, body="{}"):
    return urllib.error.HTTPError("https://x", status, "err", {}, io.BytesIO(body.encode()))


@pytest.fixture
def key(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", LEAK)
    monkeypatch.delenv("OPENAI_MODEL", raising=False)


def run(monkeypatch, outcome):
    seen = {}

    def fake_urlopen(request, timeout=None):
        seen["request"] = request
        if isinstance(outcome, Exception):
            raise outcome
        return FakeResponse(outcome)

    monkeypatch.setattr(openai_images.urllib.request, "urlopen", fake_urlopen)
    person, item = Image.new("RGB", (64, 96), "blue"), Image.new("RGB", (32, 32), "white")
    return seen, lambda: openai_images.make_openai()(person, item, "headwear")


def test_openai_is_provider_number_one(monkeypatch):
    assert list(PROVIDERS)[0] == "openai"
    monkeypatch.delenv("TRYON_PROVIDER", raising=False)
    monkeypatch.setenv("OPENAI_API_KEY", LEAK)
    assert load_provider()[0] == "openai"


def test_needs_a_key(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    with pytest.raises(ProviderError, match="OPENAI_API_KEY"):
        openai_images.make_openai()


def test_sends_both_photos_the_model_and_the_prompt(key, monkeypatch):
    seen, call = run(monkeypatch, {"data": [{"b64_json": png_b64()}]})
    out = call()
    req = seen["request"]
    assert req.full_url == "https://api.openai.com/v1/images/edits"
    assert req.get_header("Authorization") == f"Bearer {LEAK}"
    body = req.data
    assert body.count(b'name="image[]"') == 2
    assert b"gpt-image-2.6-sunburst" in body and b"cap or hat" in body
    assert isinstance(out, Image.Image) and out.size == (8, 8)


@pytest.mark.parametrize("status,words", [(401, "rejected"), (402, "no credit"), (429, "quota"), (400, "could not use this photo"), (500, "HTTP 500")])
def test_status_errors_are_plain_and_never_leak_the_key(key, monkeypatch, status, words):
    _, call = run(monkeypatch, http_error(status, json.dumps({"error": {"message": f"bad key {LEAK}"}})))
    with pytest.raises(ProviderError) as e:
        call()
    assert words in str(e.value)
    assert LEAK not in str(e.value)


def test_network_failure_and_empty_answers(key, monkeypatch):
    _, call = run(monkeypatch, urllib.error.URLError(OSError("down")))
    with pytest.raises(ProviderError, match="Could not reach OpenAI"):
        call()
    _, call = run(monkeypatch, {"data": []})
    with pytest.raises(ProviderError, match="did not return an image"):
        call()
    _, call = run(monkeypatch, {"data": [{"b64_json": base64.b64encode(b"not an image").decode()}]})
    with pytest.raises(ProviderError, match="not an image"):
        call()
