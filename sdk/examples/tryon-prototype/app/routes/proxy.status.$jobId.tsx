import type { LoaderFunctionArgs } from "react-router";
import { getProxy } from "../tryon.server";

const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

/** Polls a try-on. Storefront GETs to /apps/tryon/status/<jobId> arrive here. */
export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const result = await getProxy().status({
    method: request.method,
    rawQuery: new URL(request.url).search,
    body: null,
    jobId: params.jobId ?? "",
  });
  return new Response(JSON.stringify(result.body), { status: result.status, headers: JSON_HEADERS });
};
