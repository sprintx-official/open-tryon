import { describe, expect, it, vi } from "vitest";
import { createOpenRouterProvider } from "../src/index.js";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);
const LEAK = ["zz", "not", "a", "real", "value"].join("-");
const request = { person: { data: JPEG, mimeType: "image/jpeg" as const }, items: [{ image: { data: PNG, mimeType: "image/png" as const }, category: "tops" as const }] };
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
const ok = (b: Uint8Array) => new Response(JSON.stringify({ data: [{ b64_json: b64(b) }] }), { status: 200 });

describe("openrouter provider", () => {
  it("needs a key", () => {
    const saved = process.env["OPENROUTER_API_KEY"];
    delete process.env["OPENROUTER_API_KEY"];
    expect(() => createOpenRouterProvider()).toThrowError(/OPENROUTER_API_KEY/);
    if (saved) process.env["OPENROUTER_API_KEY"] = saved;
  });

  it("sends the person first, then the garment, as reference images", async () => {
    const f = vi.fn(async () => ok(PNG));
    const out = await createOpenRouterProvider({ apiKey: LEAK, model: "qwen/qwen-image-2.1-turbo", fetch: f as unknown as typeof fetch }).tryOn(request);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/images");
    expect((init.headers as Record<string, string>)["authorization"]).toBe("Bearer " + LEAK);
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("qwen/qwen-image-2.1-turbo");
    expect(body.response_format).toBe("b64_json");
    expect(body.input_references).toHaveLength(2);
    expect(body.input_references[0].image_url.url).toBe("data:image/jpeg;base64," + b64(JPEG));
    expect(body.input_references[1].image_url.url).toBe("data:image/png;base64," + b64(PNG));
    expect(out).toMatchObject({ provider: "openrouter", model: "qwen/qwen-image-2.1-turbo" });
    expect(out.image.mimeType).toBe("image/png");
  });

  it("downloads a result URL, but only over https", async () => {
    const calls: string[] = [];
    const f = (async (url: string) => {
      calls.push(url);
      return url.endsWith("/images") ? new Response(JSON.stringify({ data: [{ url: "https://cdn.example/out.png" }] })) : new Response(PNG);
    }) as unknown as typeof fetch;
    const out = await createOpenRouterProvider({ apiKey: "k", fetch: f }).tryOn(request);
    expect(calls[1]).toBe("https://cdn.example/out.png");
    expect(out.image.mimeType).toBe("image/png");

    const http = (async () => new Response(JSON.stringify({ data: [{ url: "http://internal.local/x.png" }] }))) as unknown as typeof fetch;
    await expect(createOpenRouterProvider({ apiKey: "k", fetch: http }).tryOn(request)).rejects.toMatchObject({ code: "PROVIDER_REFUSED" });
  });

  it("maps empty answers, non-images, rate limits and rejected keys", async () => {
    const run = (res: Response) => createOpenRouterProvider({ apiKey: "k", fetch: (async () => res) as unknown as typeof fetch }).tryOn(request);
    await expect(run(new Response(JSON.stringify({ data: [] })))).rejects.toMatchObject({ code: "PROVIDER_REFUSED" });
    await expect(run(ok(new Uint8Array([1, 2, 3, 4])))).rejects.toMatchObject({ code: "PROVIDER_FAILED" });
    await expect(run(new Response("{}", { status: 429 }))).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(run(new Response("{}", { status: 401 }))).rejects.toMatchObject({ code: "CONFIG_MISSING_KEY" });
  });

  it("never puts the key in an error", async () => {
    const f = (async () => new Response("bad key " + LEAK, { status: 500 })) as unknown as typeof fetch;
    const err = (await createOpenRouterProvider({ apiKey: LEAK, fetch: f }).tryOn(request).catch((e: unknown) => e)) as { message: string };
    expect(err.message).not.toContain(LEAK);
  });

  it("sends every item as a reference, after the person", async () => {
    const f = vi.fn(async () => ok(PNG));
    const multi = {
      person: request.person,
      items: [request.items[0]!, { image: { data: JPEG, mimeType: "image/jpeg" as const }, category: "eyewear" as const }],
    };
    await createOpenRouterProvider({ apiKey: "k", fetch: f as unknown as typeof fetch }).tryOn(multi);
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.input_references).toHaveLength(3);
    expect(body.input_references[2].image_url.url).toBe("data:image/jpeg;base64," + b64(JPEG));
    expect(body.prompt).toContain("Image 3 is glasses");
  });
});
