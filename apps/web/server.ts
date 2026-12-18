// Production server for the built page: `pnpm build`, then `node server.ts`.
// Development uses `vite dev` instead and never runs this file.
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";

const port = Number(process.env.PORT ?? 3000);
const here = (path: string) => new URL(path, import.meta.url);

// Loaded by URL because it only exists after a build.
const built = (await import(here("./dist/server/server.js").href)) as {
  default: { fetch(request: Request): Response | Promise<Response> };
};

const app = new Hono();
app.get("/healthz", (c) => c.text("ok"));
// Built assets have a content hash in their name, so they can be cached for good.
app.use(
  "/assets/*",
  serveStatic({
    root: here("./dist/client").pathname,
    onFound: (_path, c) => c.header("Cache-Control", "public, max-age=31536000, immutable"),
  }),
);
app.all("*", (c) => built.default.fetch(c.req.raw));

const server = serve({ fetch: app.fetch, port }, () => console.log(`web listening on ${port}`));
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
