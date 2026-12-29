# 0002: No Claude image provider

**Decision.** There is no `@open-tryon/anthropic` package.

**Why.** Claude models read images and write text. They do not generate or edit images, so they cannot produce a try-on result. A package that pretended to would fail on every call.

**Where Claude can help later.** Reading, not drawing: checking that a photo is usable (full body, front facing, good light), or describing what to photograph. That fits the photo-check step, not the provider contract.

**Revisit when.** Anthropic offers an image-output model. Then add a provider with the checklist in `docs/providers.md`.
