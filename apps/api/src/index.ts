/** Hono-сервер: API v1, legacy-маршруты, статика Studio. Только localhost. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";

import { BlobStore } from "./blob.js";
import { Config } from "./config.js";
import { Db } from "./db.js";
import { makeHandlers } from "./handlers.js";
import { JobRunner } from "./jobs.js";
import { LiveBridge } from "./live.js";
import { REPO_ROOT } from "./python.js";
import { ApiError, createV1, type ApiContext } from "./routes.js";

const DOCS_HTML = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>API 6.7 COFFEE VISION STUDIO</title>
<style>body{font-family:ui-sans-serif,system-ui;margin:2rem;color:#1B1A17;background:#F6F3EE}
code{background:#fff;padding:2px 6px;border-radius:4px}h1{color:#002FA7}li{margin:4px 0}</style></head>
<body><h1>6.7 COFFEE VISION STUDIO — API v1</h1>
<p>Базовый префикс: <code>/api/v1</code></p>
<ul>
<li><code>GET /api/v1/health</code></li>
<li><code>GET /api/v1/system</code></li>
<li><code>GET /api/v1/sources</code>, <code>POST /api/v1/sources/:id/start|stop</code></li>
<li><code>GET /api/v1/sources/:id/stream</code> (MJPEG)</li>
<li><code>GET /api/v1/videos</code>, <code>POST /api/v1/videos</code> (multipart)</li>
<li><code>POST /api/v1/videos/:id/analyze</code>, <code>GET /api/v1/videos/:id/poses</code></li>
<li><code>GET/POST /api/v1/videos/:id/annotations</code></li>
<li><code>GET/PATCH /api/v1/settings</code></li>
<li><code>GET /api/v1/events</code>, <code>PATCH /api/v1/events/:id</code></li>
<li><code>POST /api/v1/assistant/query</code></li>
<li><code>GET /api/v1/jobs</code>, <code>GET /api/v1/models</code>, <code>GET /api/v1/classes</code></li>
</ul>
<p>Реализация: TypeScript + Hono. Python — только инструменты MediaPipe/sklearn.</p>
</body></html>`;

function createApp(ctx: ApiContext): Hono {
  const { config, db, blob, live } = ctx;
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json({ error: { code: "api", message: err.message } }, err.status as 400);
    }
    console.error(err);
    return c.json(
      { error: { code: "internal", message: err instanceof Error ? err.message : String(err) } },
      500,
    );
  });

  app.route("/api/v1", createV1(ctx));

  app.get("/api/docs", (c) => c.html(DOCS_HTML));

  // Legacy-маршруты (совместимость с прежним UI/скриптами).
  app.get("/api/status", (c) => c.json(live.getStatus()));
  app.post("/api/start", async (c) => {
    let cameraId: number | undefined;
    try {
      const body = (await c.req.json()) as { camera_id?: number };
      cameraId = body?.camera_id;
    } catch {
      /* тело не обязательно */
    }
    live.start(cameraId);
    return c.json(live.getStatus());
  });
  app.post("/api/stop", (c) => {
    live.stop();
    return c.json(live.getStatus());
  });
  app.get("/stream", (c) =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          let lastSeq = -1;
          let closed = false;
          const tick = (): void => {
            if (closed) return;
            const jpeg = live.getJpeg();
            const seq = live.getSeq();
            if (jpeg && seq !== lastSeq) {
              lastSeq = seq;
              controller.enqueue(
                Buffer.concat([
                  Buffer.from("--frame\r\nContent-Type: image/jpeg\r\n\r\n"),
                  jpeg,
                  Buffer.from("\r\n"),
                ]),
              );
            }
          };
          const timer = setInterval(tick, Math.max(1000 / Math.max(1, config.settings.streamMaxFps), 10));
          const close = (): void => {
            closed = true;
            clearInterval(timer);
            try {
              controller.close();
            } catch {
              /* уже закрыт */
            }
          };
          c.req.raw.signal.addEventListener("abort", close);
        },
      }) as unknown as BodyInit,
      { headers: { "Content-Type": "multipart/x-mixed-replace; boundary=frame", "Cache-Control": "no-store" } },
    ),
  );

  const webDist = join(REPO_ROOT, "apps", "web", "dist");
  const hasWeb = existsSync(join(webDist, "index.html"));
  if (hasWeb) {
    app.get("*", serveStatic({ root: webDist }));
    app.get("*", (c) => {
      if (c.req.path.startsWith("/api/")) {
        return c.json({ error: { code: "not_found", message: "Маршрут не найден" } }, 404);
      }
      return c.html(readFileSync(join(webDist, "index.html"), "utf8"));
    });
  } else {
    app.get("/", (c) =>
      c.json({
        product: "6.7 COFFEE VISION STUDIO",
        mode: "local",
        message: "Studio не собрана: npm run build (turbo)",
        api: "/api/v1/health",
        docs: "/api/docs",
        stream: "/stream",
      }),
    );
  }

  return app;
}

const config = new Config();
const db = new Db(join(REPO_ROOT, "data", "studio.db"));
config.applyPersisted(db.getSettings());
const blob = new BlobStore(join(REPO_ROOT, "data"));
const live = new LiveBridge(config);
const jobs = new JobRunner(db, makeHandlers(config, db, blob));
const app = createApp({ config, db, blob, live, jobs });

live.start(1);

const server = serve(
  { fetch: app.fetch, hostname: config.host, port: config.port },
  (info) => {
    console.log(`6.7 COFFEE VISION STUDIO (local) → http://${config.host}:${info.port}`);
  },
);

let shuttingDown = false;
const shutdown = (): void => {
  if (shuttingDown) return;
  shuttingDown = true;
  live.stop();
  setTimeout(() => {
    db.close();
    server.close(() => process.exit(0));
  }, 300).unref();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
