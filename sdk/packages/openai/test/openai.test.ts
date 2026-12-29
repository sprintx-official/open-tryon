import { describe, expect, it, vi } from "vitest";
import { createOpenAIProvider } from "../src/index.js";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);
const LEAK = ["zz", "not", "a", "real", "value"].join("-");
const request = { person: { data: JPEG, mimeType: "image/jpeg" as const }, items: [{ image: { data: PNG, mimeType: "image/png" as const }, category: "bottoms" as const }] };
const ok = (b: Uint8Array) => new Response(JSON.stringify({ data: [{ b64_json: Buffer.from(b).toString("base64") }] }), { status: 200 });

describe("openai provider", () => {
  it("needs a key", () => {
    const saved = process.env["OPENAI_API_KEY"];
    delete process.env["OPENAI_API_KEY"];
    expect(() => createOpenAIProvider()).toThrowError(/OPENAI_API_KEY/);
    if (saved) process.env["OPENAI_API_KEY"] = saved;
  });

  it("posts a multipart edit with both images", async () => {
    const f = vi.fn(async () => ok(PNG));
    const provider = createOpenAIProvider({ apiKey: "test-key", fetch: f as unknown as typeof fetch, size: "1024x1536", quality: "medium" });
    const out = await provider.tryOn(request);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/images/edits");
    expect((init.headers as Record<string, string>)["authorization"]).toBe("Bearer test-key");
    const form = init.body as FormData;
    expect(form.get("model")).toBe("gpt-image-2.6-sunburst");
    expect(form.get("size")).toBe("1024x1536");
    expect(String(form.get("prompt"))).toContain("trousers");
    const files = form.getAll("image[]") as File[];
    expect(files.map((x) => x.name)).toEqual(["person.jpg", "item-1.png"]);
    expect(files.map((x) => x.type)).toEqual(["image/jpeg", "image/png"]);
    expect(out.image.mimeType).toBe("image/png");
    expect(out.provider).toBe("openai");
  });

  it("maps no image, non-image data, rate limit and bad key", async () => {
    const run = (res: Response) => createOpenAIProvider({ apiKey: "k", fetch: (async () => res) as unknown as typeof fetch }).tryOn(request);
    await expect(run(new Response(JSON.stringify({ data: [] })))).rejects.toMatchObject({ code: "PROVIDER_REFUSED" });
    await expect(run(ok(new Uint8Array([1, 2, 3, 4])))).rejects.toMatchObject({ code: "PROVIDER_FAILED" });
    await expect(run(new Response("{}", { status: 429 }))).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(run(new Response("{}", { status: 401 }))).rejects.toMatchObject({ code: "CONFIG_MISSING_KEY" });
  });

  it("never puts the key in an error", async () => {
    const f = (async () => new Response("Incorrect API key: " + LEAK, { status: 500 })) as unknown as typeof fetch;
    const err = (await createOpenAIProvider({ apiKey: LEAK, fetch: f }).tryOn(request).catch((e: unknown) => e)) as { message: string };
    expect(err.message).not.toContain(LEAK);
  });

  it("attaches every item as its own image", async () => {
    const f = vi.fn(async () => ok(PNG));
    const multi = {
      person: request.person,
      items: [request.items[0]!, { image: request.items[0]!.image, category: "headwear" as const }],
    };
    await createOpenAIProvider({ apiKey: "k", fetch: f as unknown as typeof fetch }).tryOn(multi);
    const form = (f.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData;
    expect((form.getAll("image[]") as File[]).map((x) => x.name)).toEqual(["person.jpg", "item-1.png", "item-2.png"]);
    expect(String(form.get("prompt"))).toContain("Image 3 is a cap");
  });
});
