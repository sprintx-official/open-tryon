import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { getSettingsSummary, saveOpenAiKey } from "../tryon.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  return { shop: session.shop, ...(await getSettingsSummary(session.shop)) };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const key = String(form.get("openaiKey") ?? "").trim();
  const enabled = form.get("enabled") === "on";
  const current = await getSettingsSummary(session.shop);
  if (!key && !current.hasKey) return { ok: false, message: "Paste your OpenAI key first." };
  if (key && !/^[\x21-\x7e]{20,300}$/.test(key)) return { ok: false, message: "That does not look like an API key." };
  if (key) await saveOpenAiKey(session.shop, key, enabled);
  else {
    const { default: prisma } = await import("../db.server");
    await prisma.shopSettings.update({ where: { shop: session.shop }, data: { enabled } });
  }
  return { ok: true, message: key ? "Key saved (stored encrypted). Try-on is ready." : "Settings saved." };
};

export default function Index() {
  const { shop, hasKey, enabled } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const saving = useNavigation().state === "submitting";
  return (
    <s-page heading="Try it on">
      <s-section heading="1. Add your OpenAI key">
        <s-paragraph>
          Shoppers' try-ons run with your own OpenAI key, so the AI cost is on your OpenAI account. The key is stored encrypted and is never shown again.
        </s-paragraph>
        <Form method="post">
          <p>
            <label>
              OpenAI API key {hasKey ? "(already saved, leave empty to keep it)" : ""}
              <br />
              <input type="password" name="openaiKey" autoComplete="off" style={{ width: "100%", maxWidth: 420 }} />
            </label>
          </p>
          <p>
            <label>
              <input type="checkbox" name="enabled" defaultChecked={enabled} /> Try-on is on for this store
            </label>
          </p>
          <button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        </Form>
        {result ? <s-banner tone={result.ok ? "success" : "critical"}>{result.message}</s-banner> : null}
      </s-section>
      <s-section heading="2. Add the button to your product page">
        <s-paragraph>
          Open the theme editor, go to a product page, press <strong>Add block</strong>, and choose <strong>Try it on</strong> under Apps.
        </s-paragraph>
        <s-link href={`https://${shop}/admin/themes/current/editor?template=product`} target="_blank">Open the theme editor</s-link>
      </s-section>
      <s-section heading="Status">
        <s-paragraph>Key: {hasKey ? "saved" : "not added yet"}. Try-on: {enabled ? "on" : "off"}.</s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
