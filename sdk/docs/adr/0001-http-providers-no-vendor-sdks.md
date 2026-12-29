# 0001: Providers call vendor REST APIs with fetch

**Decision.** Gemini and OpenAI providers use plain `fetch` against the REST endpoints. No vendor SDK is a dependency.

**Why.** Fewer dependencies to audit and keep current, smaller installs, and the same shape for every provider (`providerFetch`: timeout, status mapping, no vendor body in errors). `fetch` is injectable, so tests run without network or keys.

**Costs.** We maintain the request and response shapes ourselves. When a vendor changes them, the provider test and its docs link are where to look. Model names are options, not hard-coded, because they change often.
