# 0003: OpenAI is provider #1, and we drop Colab

**Decision.** OpenAI image models are provider #1 (the default) in both the Python page and the TypeScript SDK. We stop running models on Colab and remove the Colab notebooks and the zip script. The provider interface does not change (ADR 0001).

**Why.** FASHN on a free Colab T4 took about 5 minutes per image, needed a manual setup each time, and Colab resets idle sessions. An OpenAI image model gave a good result in seconds in our test. We accept the cost per image and that photos go to OpenAI.

**What stays.** The `fashn` provider remains in `tryon/providers/fashn.py` as an optional provider (needs `FASHN_WEIGHTS` and a local GPU). Nano Banana (Gemini) and OpenRouter stay in the SDK. Any of them is a drop-in replacement for provider #1: write a factory that returns a provider and register it. Nothing else changes.

**Costs and risks.** Each try-on is paid. OpenAI may need organisation verification and credit. Model names change; they are settings, not hard-coded.

**Supersedes.** [0002](0002-fashn-as-first-provider.md).
