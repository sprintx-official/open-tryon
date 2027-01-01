import type { Config } from "@react-router/dev/config";

const appUrl = process.env.SHOPIFY_APP_URL || process.env.HOST;

/** Used by `shopify app dev`. In production, server.js reads the address when the server starts. */
export default {
  allowedActionOrigins: appUrl && URL.canParse(appUrl) ? [new URL(appUrl).host] : [],
} satisfies Config;
