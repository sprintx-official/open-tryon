import type { Category } from "@open-tryon/core";

const RULES: [Category, RegExp][] = [
  ["eyewear", /\b(glasses|sunglasses|eyewear|spectacles)\b/i],
  ["headwear", /\b(caps?|hats?|beanies?|headwear|bucket hat)\b/i],
  ["outerwear", /\b(hoodies?|jackets?|coats?|blazers?|parkas?|bombers?|cardigans?|outerwear|sweatshirts?)\b/i],
  ["one-pieces", /\b(dress(es)?|jumpsuits?|gowns?|rompers?)\b/i],
  ["bottoms", /\b(trousers?|pants|jeans|joggers?|shorts|skirts?|leggings|chinos|bottoms|sweatpants)\b/i],
  ["tops", /\b(shirts?|t-?shirts?|tees?|tops?|blouses?|polos?|tanks?|sweaters?|jumpers?|kurtas?)\b/i],
];

const CATEGORIES = new Set<string>(["tops", "outerwear", "bottoms", "one-pieces", "headwear", "eyewear"]);

/** What a store product looks like to {@link categoryFromProduct}. */
export interface ProductInfo {
  title?: string;
  productType?: string;
  tags?: string[];
}

/**
 * Guesses what kind of item a store product is. A tag `tryon:<type>` (for example `tryon:headwear`) always wins,
 * so the store owner can correct a wrong guess. Product type is checked before the title.
 * @param product - Title, product type and tags from Shopify.
 * @returns The category, or undefined when we cannot tell (the button should be hidden for that product).
 */
export function categoryFromProduct(product: ProductInfo): Category | undefined {
  for (const tag of product.tags ?? []) {
    const match = /^tryon:([a-z-]+)$/i.exec(tag.trim());
    if (match && CATEGORIES.has(match[1]!.toLowerCase())) return match[1]!.toLowerCase() as Category;
    if (/^tryon:(off|none|no)$/i.test(tag.trim())) return undefined;
  }
  for (const text of [product.productType, product.title, ...(product.tags ?? [])]) {
    if (!text) continue;
    for (const [category, pattern] of RULES) if (pattern.test(text)) return category;
  }
  return undefined;
}
