import { TryOnError } from "./errors.js";
import type { Category } from "./types.js";

const LABEL: Record<Category, string> = {
  tops: "shirt",
  outerwear: "jacket or hoodie",
  bottoms: "pair of trousers",
  "one-pieces": "dress",
  headwear: "cap or hat",
  eyewear: "pair of glasses",
};

/**
 * Checks that items can be worn together: one per type, and a dress does not go with a top or bottoms.
 * @param categories - The categories of the chosen items, in order.
 * @param maxItems - Most items allowed at once.
 * @throws TryOnError INVALID_INPUT with a plain message when the combination does not work.
 */
export function validateCombination(categories: Category[], maxItems: number): void {
  if (categories.length === 0) throw new TryOnError("INVALID_INPUT", "Please pick at least one item.");
  if (categories.length > maxItems) throw new TryOnError("INVALID_INPUT", `Please pick up to ${maxItems} items.`);
  const seen = new Set<Category>();
  for (const category of categories) {
    if (seen.has(category)) throw new TryOnError("INVALID_INPUT", `Please pick only one ${LABEL[category]} at a time.`);
    seen.add(category);
  }
  if (seen.has("one-pieces") && (seen.has("tops") || seen.has("bottoms"))) {
    throw new TryOnError("INVALID_INPUT", "A dress can't be worn with a shirt or trousers. Pick one or the other.");
  }
}
