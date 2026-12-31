import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyAppProxyRequest } from "../src/index.js";

const SECRET = "hush";
const NOW = 1317327555;

function sign(pairs: [string, string][], secret = SECRET): string {
  const message = pairs
    .map(([k, v]) => `${k}=${v}`)
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
    .join("");
  const signature = createHmac("sha256", secret).update(message).digest("hex");
  const all: [string, string][] = [...pairs, ["signature", signature]];
  return all.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
}

const base: [string, string][] = [
  ["shop", "shop-name.myshopify.com"],
  ["logged_in_customer_id", ""],
  ["path_prefix", "/apps/awesome_reviews"],
  ["timestamp", String(NOW)],
];

describe("app proxy signature", () => {
  it("accepts the example from Shopify's own documentation", () => {
    const query =
      "extra=1&extra=2&shop=shop-name.myshopify.com&logged_in_customer_id=&path_prefix=%2Fapps%2Fawesome_reviews&timestamp=1317327555&signature=e072b6d7e6622d85912a5214b860d3100dc1e73d9bc29f43796ac8c9ff8093cb";
    expect(verifyAppProxyRequest(query, { clientSecret: SECRET, now: NOW })).toEqual({
      ok: true,
      shop: "shop-name.myshopify.com",
      loggedInCustomerId: "",
    });
    expect(verifyAppProxyRequest("?" + query, { clientSecret: SECRET, now: NOW }).ok).toBe(true);
  });

  it("accepts a freshly signed request and reads the customer id", () => {
    const query = sign([...base.slice(0, 1), ["logged_in_customer_id", "42"], ...base.slice(2)]);
    expect(verifyAppProxyRequest(query, { clientSecret: SECRET, now: NOW })).toMatchObject({ ok: true, loggedInCustomerId: "42" });
  });

  it("rejects a wrong secret, a changed value and a missing signature", () => {
    const good = sign(base);
    expect(verifyAppProxyRequest(good, { clientSecret: "other", now: NOW })).toMatchObject({ ok: false, reason: "signature mismatch" });
    expect(verifyAppProxyRequest(good.replace("shop-name", "evil-shop"), { clientSecret: SECRET, now: NOW }).ok).toBe(false);
    expect(verifyAppProxyRequest(good.replace(/&signature=.*/, ""), { clientSecret: SECRET, now: NOW })).toMatchObject({ reason: "no signature" });
    expect(verifyAppProxyRequest("", { clientSecret: SECRET, now: NOW }).ok).toBe(false);
    expect(verifyAppProxyRequest(good, { clientSecret: "", now: NOW }).ok).toBe(false);
  });

  it("rejects old and future timestamps, allows 90 seconds", () => {
    const good = sign(base);
    expect(verifyAppProxyRequest(good, { clientSecret: SECRET, now: NOW + 90 }).ok).toBe(true);
    expect(verifyAppProxyRequest(good, { clientSecret: SECRET, now: NOW + 91 })).toMatchObject({ reason: "timestamp too old" });
    expect(verifyAppProxyRequest(good, { clientSecret: SECRET, now: NOW - 91 }).ok).toBe(false);
    expect(verifyAppProxyRequest(sign([...base.slice(0, 3), ["timestamp", "abc"]]), { clientSecret: SECRET, now: NOW }).ok).toBe(false);
  });

  it("rejects repeated Shopify parameters and ambiguous ones", () => {
    const twice = sign([...base, ["shop", "other.myshopify.com"]]);
    expect(verifyAppProxyRequest(twice, { clientSecret: SECRET, now: NOW })).toMatchObject({ reason: "repeated shop" });
    const sneaky = sign([["shop", "shop-name.myshopify.com"], ["path_prefix", "/apps/a=1timestamp"], ["timestamp", String(NOW)]]);
    expect(verifyAppProxyRequest(sneaky, { clientSecret: SECRET, now: NOW })).toMatchObject({ reason: "ambiguous path_prefix" });
  });

  it("rejects a shop that is not a myshopify.com store, even if signed", () => {
    for (const shop of ["evil.com", "shop.myshopify.com.evil.com", "-bad.myshopify.com", "a b.myshopify.com"]) {
      const query = sign([["shop", shop], ["timestamp", String(NOW)]]);
      expect(verifyAppProxyRequest(query, { clientSecret: SECRET, now: NOW })).toMatchObject({ ok: false, reason: "bad shop" });
    }
  });

  it("accepts the old secret while rotating", () => {
    const query = sign(base, "old-secret");
    expect(verifyAppProxyRequest(query, { clientSecret: SECRET, now: NOW }).ok).toBe(false);
    expect(verifyAppProxyRequest(query, { clientSecret: SECRET, oldClientSecret: "old-secret", now: NOW }).ok).toBe(true);
  });
});
