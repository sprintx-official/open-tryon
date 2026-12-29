# 0002: FASHN VTON v1.5 as provider #1 (superseded by [0003](0003-openai-first-no-colab.md))

**Decision.** Use FASHN VTON v1.5 as the default provider.

**Why.** It is the only option we found with a clean licence for commercial use: Apache-2.0 code and weights, trained from scratch. CatVTON is CC BY-NC-SA (non-commercial). Leffa was trained on datasets with non-commercial terms and our setup also used OpenPose (non-commercial). Quality on our 10 test photos was the same for Leffa and FASHN (6 good, 4 flawed).

**Costs.** About 5 minutes per image on a free Colab T4, because the T4 has no fast bfloat16. We patch FASHN to use float32 there (`tryon/providers/fashn.py`). A faster GPU gives a few seconds per image.

**Revisit when.** A hosted API (for example Nano Banana) proves faster and good enough on the same 10 photos, and the cost and privacy trade-off is accepted.
