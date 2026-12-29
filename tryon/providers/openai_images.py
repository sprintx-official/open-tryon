"""Provider #1: an OpenAI image model (ChatGPT images) through the Images edits API. Needs OPENAI_API_KEY.

Settings (environment): OPENAI_API_KEY (required), OPENAI_MODEL (default gpt-image-2.6-sunburst; model names change,
check OpenAI's docs), OPENAI_QUALITY (low, medium, high or auto), OPENAI_SIZE (for example 1024x1536 or auto).
Both photos are sent to OpenAI. No SDK: standard library only.
"""
import base64
import io
import json
import logging
import os
import urllib.error
import urllib.request
import uuid

from PIL import Image

from ..prompt import build_prompt
from .base import ProviderError

log = logging.getLogger("tryon")
URL = "https://api.openai.com/v1/images/edits"
MAX_EDGE = 1536


def _jpeg(img):
    img = img.convert("RGB")
    img.thumbnail((MAX_EDGE, MAX_EDGE))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def _multipart(fields, files):
    boundary = uuid.uuid4().hex
    out = io.BytesIO()
    for name, value in fields.items():
        out.write(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
    for name, filename, content_type, data in files:
        out.write(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{filename}"\r\nContent-Type: {content_type}\r\n\r\n'.encode())
        out.write(data + b"\r\n")
    out.write(f"--{boundary}--\r\n".encode())
    return out.getvalue(), f"multipart/form-data; boundary={boundary}"


def _error_for(status):
    if status in (401, 403):
        return "The OpenAI key was rejected. Check the key, that the account can use image models, and organisation verification."
    if status == 402:
        return "OpenAI says the account has no credit for this model. Add credit and try again."
    if status == 429:
        return "OpenAI says the rate limit or quota is used up. Wait a minute and try again. If it keeps happening, check billing and limits."
    if status in (400, 422):
        return "OpenAI could not use this photo. Try a different photo."
    return f"The OpenAI service failed (HTTP {status}). Please try again."


def make_openai():
    key = os.environ.get("OPENAI_API_KEY")
    if not key:
        raise ProviderError("OPENAI_API_KEY is not set. Set it in the environment that starts the server.")
    model = os.environ.get("OPENAI_MODEL", "gpt-image-2.6-sunburst")
    extra = {k: v for k, v in (("quality", os.environ.get("OPENAI_QUALITY")), ("size", os.environ.get("OPENAI_SIZE"))) if v}

    def tryon(person, garment, category="tops", photo_type="flat-lay"):
        body, content_type = _multipart(
            {"model": model, "prompt": build_prompt(category), **extra},
            [("image[]", "person.jpg", "image/jpeg", _jpeg(person)), ("image[]", "item-1.jpg", "image/jpeg", _jpeg(garment))],
        )
        request = urllib.request.Request(URL, data=body, headers={"Authorization": f"Bearer {key}", "Content-Type": content_type})
        try:
            with urllib.request.urlopen(request, timeout=180) as response:
                data = json.load(response)
        except urllib.error.HTTPError as e:
            try:
                detail = json.load(e).get("error", {}).get("message", "")
            except Exception:
                detail = ""
            log.error("tryon.failed provider=openai status=%s detail=%s", e.code, detail[:300].replace(key, "[key]"))
            raise ProviderError(_error_for(e.code)) from None
        except (urllib.error.URLError, TimeoutError) as e:
            log.error("tryon.failed provider=openai network=%s", type(getattr(e, "reason", e)).__name__)
            raise ProviderError("Could not reach OpenAI. Check the internet connection, VPN or firewall, then try again.") from None
        b64 = ((data.get("data") or [{}])[0]).get("b64_json")
        if not b64:
            raise ProviderError("OpenAI did not return an image for this photo. Try a different photo.")
        try:
            return Image.open(io.BytesIO(base64.b64decode(b64))).convert("RGB")
        except Exception:
            raise ProviderError("OpenAI returned a file that is not an image.") from None

    return tryon
