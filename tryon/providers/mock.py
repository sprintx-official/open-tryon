"""Fake provider for testing the page and the queue without a GPU."""
import os
import time

from PIL import Image, ImageOps


def make_mock():
    delay = float(os.environ.get("MOCK_DELAY", "6"))

    def tryon(person, garment, category="tops", photo_type="flat-lay"):
        time.sleep(delay)
        return ImageOps.colorize(ImageOps.grayscale(person), "#102040", "#ffffff").convert("RGB")

    return tryon
