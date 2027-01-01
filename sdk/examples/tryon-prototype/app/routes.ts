import { index, prefix, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/_index/route.tsx"),
  route("auth/*", "routes/auth.$.tsx"),
  route("app", "routes/app.tsx", [index("routes/app._index.tsx")]),
  ...prefix("proxy", [
    route("tryon", "routes/proxy.tryon.tsx"),
    route("status/:jobId", "routes/proxy.status.$jobId.tsx"),
  ]),
  ...prefix("webhooks/app", [
    route("scopes_update", "routes/webhooks.app.scopes_update.tsx"),
    route("uninstalled", "routes/webhooks.app.uninstalled.tsx"),
  ]),
] satisfies RouteConfig;
