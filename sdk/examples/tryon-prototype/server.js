/* eslint-env node */
/**
 * Entry file for `react-router-serve`. React Router refuses a form post when the browser's address (https) differs from
 * the address the server sees (http behind a proxy that handles https). Allow the app's own public address, read when
 * the server starts, so one build works on any host.
 */
export * from "./build/server/index.js";

const appUrl = process.env.SHOPIFY_APP_URL;

export const allowedActionOrigins = appUrl && URL.canParse(appUrl) ? [new URL(appUrl).host] : [];
