import type { ActionFunctionArgs } from "react-router";
import { getProxy } from "../tryon.server";

const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

/** Starts a try-on. Storefront POSTs to /apps/tryon/tryon arrive here through Shopify's app proxy; the signature is checked inside. Answers 202 with a job id. */
export const action = async ({ request }: ActionFunctionArgs) => {
  const body = await request.json().catch(() => null);
  const result = await getProxy().start({ method: request.method, rawQuery: new URL(request.url).search, body });
  return new Response(JSON.stringify(result.body), { status: result.status, headers: JSON_HEADERS });
};

export const loader = () =>
  new Response(JSON.stringify({ error: { code: "METHOD_NOT_ALLOWED", message: "Use POST." } }), { status: 405, headers: JSON_HEADERS });
