import type { LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";

import styles from "./styles.module.css";

/** Shopify opens the app with ?shop=... : send those visits into the app. Everyone else sees the plain page below. */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return null;
};

export default function Index() {
  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>Try it on</h1>
        <p className={styles.text}>
          A virtual try-on button for Shopify product pages. Shoppers upload a photo and see themselves wearing the item.
        </p>
        <ul className={styles.list}>
          <li>
            <strong>Uses the real product photo.</strong> The button only sends the product id, and the app fetches the photo from your store.
          </li>
          <li>
            <strong>Your own OpenAI key.</strong> The AI cost stays on your OpenAI account. The key is stored encrypted.
          </li>
          <li>
            <strong>Read-only.</strong> The app can read your products. It cannot change anything in your store.
          </li>
        </ul>
        <p className={styles.text}>This app is installed from your Shopify admin.</p>
      </div>
    </div>
  );
}
