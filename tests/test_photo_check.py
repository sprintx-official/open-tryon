from PIL import Image

from tryon.photo_check import check_photo


def test_too_small_is_rejected():
    problems = check_photo(Image.new("RGB", (200, 300), (128, 128, 128)))
    assert any("too small" in p for p in problems)


def test_landscape_photo_is_rejected_for_tops():
    problems = check_photo(Image.new("RGB", (1200, 800), (128, 128, 128)))
    assert any("upright" in p for p in problems)


def test_dark_photo_is_rejected():
    problems = check_photo(Image.new("RGB", (800, 1200), (10, 10, 10)))
    assert any("too dark" in p for p in problems)


def test_no_face_is_rejected_for_tops_but_not_bottoms():
    img = Image.new("RGB", (800, 1300), (128, 128, 128))
    assert any("face" in p for p in check_photo(img, "tops"))
    assert check_photo(img, "bottoms") == []
