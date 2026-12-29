import type { Category } from "./types.js";

const ITEM: Record<Category, string> = {
  tops: "a shirt or t-shirt: put it on, replacing their current top",
  outerwear: "a jacket, hoodie or coat: put it on as their outer layer, in place of their current top or jacket",
  bottoms: "trousers, joggers, shorts or a skirt: put them on, replacing what they wear on their legs",
  "one-pieces": "a dress or jumpsuit: put it on, replacing their whole outfit",
  headwear: "a cap or hat: put it on their head, sitting naturally, with their hair and face visible around it",
  eyewear: "glasses or sunglasses: put them on their face, sitting naturally on the nose and ears",
};

/**
 * The instruction sent to image-generation providers. Image 1 is the person. Images 2, 3, ... are the products, in order.
 * @param categories - The category of each product, in the same order as the images (a single category also works).
 * @returns The prompt text.
 */
export function buildPrompt(categories: Category | Category[] = "tops"): string {
  const list = Array.isArray(categories) ? categories : [categories];
  const lines = ["Image 1 is a photo of a person."];
  list.forEach((category, index) => lines.push(`Image ${index + 2} is ${ITEM[category]}.`));
  lines.push(
    list.length > 1
      ? "Show the same person from image 1 wearing all of these items together, as one natural outfit."
      : "Show the same person from image 1 wearing this item.",
  );
  lines.push(
    "Keep the person's face, hair, skin tone, body shape, pose, the background and the lighting exactly the same.",
    "Change only the items listed above. Make each one fit naturally, with realistic folds, shadows and scale.",
    "Return one image.",
  );
  return lines.join(" ");
}
