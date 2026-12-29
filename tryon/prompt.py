"""The instruction sent to image-generation providers. Same wording as the TypeScript SDK."""

ITEM = {
    "tops": "a shirt or t-shirt: put it on, replacing their current top",
    "outerwear": "a jacket, hoodie or coat: put it on as their outer layer, in place of their current top or jacket",
    "bottoms": "trousers, joggers, shorts or a skirt: put them on, replacing what they wear on their legs",
    "one-pieces": "a dress or jumpsuit: put it on, replacing their whole outfit",
    "headwear": "a cap or hat: put it on their head, sitting naturally, with their hair and face visible around it",
    "eyewear": "glasses or sunglasses: put them on their face, sitting naturally on the nose and ears",
}


def build_prompt(category="tops"):
    """Image 1 is the person, image 2 is the product."""
    return " ".join(
        [
            "Image 1 is a photo of a person.",
            f"Image 2 is {ITEM[category]}.",
            "Show the same person from image 1 wearing this item.",
            "Keep the person's face, hair, skin tone, body shape, pose, the background and the lighting exactly the same.",
            "Change only the items listed above. Make each one fit naturally, with realistic folds, shadows and scale.",
            "Return one image.",
        ]
    )
