import { describe, expect, it, vi } from "vitest";
import { createGeminiProvider } from "../src/index.js";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);
const LEAK = ["zz", "not", "a", "real", "value"].join("-");
const request = { person: { data: JPEG, mimeType: "image/jpeg" as const }, items: [{ image: { data: PNG, mimeType: "image/png" as const }, category: "tops" as const }] };
const ok = (parts: unknown[]) => new Response(JSON.stringify({ candidates: [{ content: { parts } }] }), { status: 200 });
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

describe("gemini provider", () => {
  it("needs a key", () => {
    const saved = process.env["GEMINI_API_KEY"];
    delete process.env["GEMINI_API_KEY"];
    expect(() => createGeminiProvider()).toThrowError(/GEMINI_API_KEY/);
    if (saved) process.env["GEMINI_API_KEY"] = saved;
  });

  it("sends both images and the prompt, with the key in a header", async () => {
    const f = vi.fn(async () => ok([{ text: "here" }, { inlineData: { mimeType: "image/png", data: b64(PNG) } }]));
    const provider = createGeminiProvider({ apiKey: "test-key", fetch: f as unknown as typeof fetch });
    const out = await provider.tryOn(request);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent");
    expect(url).not.toContain("test-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(init.body as string);
    expect(body.contents[0].parts).toHaveLength(3);
    expect(body.contents[0].parts[0].inline_data.data).toBe(b64(JPEG));
    expect(body.generationConfig.responseModalities).toEqual(["IMAGE"]);
    expect(out.image.mimeType).toBe("image/png");
    expect(out.provider).toBe("gemini");
  });

  it("reads snake_case image parts too", async () => {
    const f = async () => ok([{ inline_data: { mime_type: "image/jpeg", data: b64(JPEG) } }]);
    const out = await createGeminiProvider({ apiKey: "k", fetch: f as unknown as typeof fetch }).tryOn(request);
    expect(out.image.mimeType).toBe("image/jpeg");
  });

  it("maps a block, no image, rate limit and a bad key to clear errors", async () => {
    const run = (res: Response) => createGeminiProvider({ apiKey: "k", fetch: (async () => res) as unknown as typeof fetch }).tryOn(request);
    await expect(run(new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } })))).rejects.toMatchObject({ code: "PROVIDER_REFUSED" });
    await expect(run(ok([{ text: "sorry" }]))).rejects.toMatchObject({ code: "PROVIDER_REFUSED" });
    await expect(run(new Response("{}", { status: 429 }))).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(run(new Response("{}", { status: 403 }))).rejects.toMatchObject({ code: "CONFIG_MISSING_KEY" });
  });

  it("never puts the key in an error", async () => {
    const f = (async () => new Response("bad key: " + LEAK, { status: 500 })) as unknown as typeof fetch;
    const err = (await createGeminiProvider({ apiKey: LEAK, fetch: f }).tryOn(request).catch((e: unknown) => e)) as { message: string; code: string };
    expect(JSON.stringify([err.message, err.code])).not.toContain(LEAK);
  });

  it("sends the person, every item in order, and one prompt that names each", async () => {
    const f = vi.fn(async () => ok([{ inlineData: { mimeType: "image/png", data: b64(PNG) } }]));
    const second = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7]);
    const multi = {
      person: request.person,
      items: [
        { image: request.items[0]!.image, category: "outerwear" as const },
        { image: { data: second, mimeType: "image/png" as const }, category: "headwear" as const },
      ],
    };
    await createGeminiProvider({ apiKey: "k", fetch: f as unknown as typeof fetch }).tryOn(multi);
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    const parts = body.contents[0].parts;
    expect(parts).toHaveLength(4);
    expect(parts[2].inline_data.data).toBe(b64(second));
    expect(parts[3].text).toContain("Image 2 is a jacket");
    expect(parts[3].text).toContain("Image 3 is a cap");
    expect(parts[3].text).toContain("together");
  });
});
