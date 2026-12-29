import pytest
from PIL import Image

from tryon.providers import PROVIDERS, ProviderError, load_provider


def test_registry_has_openai_fashn_and_mock():
    assert {"openai", "fashn", "mock"} <= set(PROVIDERS)


def test_unknown_provider_is_rejected(monkeypatch):
    monkeypatch.setenv("TRYON_PROVIDER", "nope")
    with pytest.raises(ProviderError, match="Unknown provider"):
        load_provider()


def test_mock_flag_overrides_env(monkeypatch):
    monkeypatch.setenv("TRYON_PROVIDER", "nope")
    name, _ = load_provider(mock=True)
    assert name == "mock"


def test_mock_follows_the_contract():
    _, tryon = load_provider(mock=True)
    out = tryon(Image.new("RGB", (64, 96), "red"), Image.new("RGB", (32, 32), "blue"), category="tops", photo_type="flat-lay")
    assert isinstance(out, Image.Image) and out.size == (64, 96)
