/** Сборка Hono-приложения: API v1, legacy, статика Studio. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type Context, type Next } from "hono";

import type { ApiContext } from "./routes.js";
import { ApiError, createV1 } from "./routes.js";
import { REPO_ROOT } from "./python.js";
import { appendLog } from "./logger.js";
import { mjpegResponse } from "./mjpeg.js";
import { authCookie, authEnabled, forbiddenFor, isPublicPath, issueToken, readCookie, roleForPin, verifyToken } from "./auth.js";
import { canWrite } from "./permissions.js";

const DOCS_HTML = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>API EdgeVision Studio</title>
<style>body{font-family:ui-sans-serif,system-ui;margin:2rem;color:#1B1A17;background:#F6F3EE}
code{background:#fff;padding:2px 6px;border-radius:4px}h1{color:#002FA7}li{margin:4px 0}</style></head>
<body><h1>EdgeVision Studio — API v1</h1>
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

const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_LIMIT = 5;
const loginAttempts = new Map<string, { count: number; blockedUntil: number; lastAt: number }>();

export function createApp(ctx: ApiContext): Hono {
  const { config, db, live } = ctx;
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json({ error: { code: "api", message: err.message } }, err.status as 400);
    }
    console.error(err);
    appendLog(join(REPO_ROOT, "data", "logs", "api.log"), "error", err instanceof Error ? err.message : String(err), {
      path: c.req.path,
      stack: err instanceof Error ? err.stack : undefined,
    });
    return c.json(
      { error: { code: "internal", message: err instanceof Error ? err.message : String(err) } },
      500,
    );
  });

  app.post("/api/v1/auth/login", async (c) => {
    const client = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const now = Date.now();
    if (loginAttempts.size > 500) {
      for (const [key, value] of loginAttempts) {
        if (now - value.lastAt > LOGIN_WINDOW_MS) loginAttempts.delete(key);
      }
    }
    const attempt = loginAttempts.get(client);
    if (attempt && attempt.blockedUntil !== 0 && attempt.blockedUntil < now) {
      loginAttempts.delete(client);
    }
    const current = loginAttempts.get(client);
    if (current && current.blockedUntil > now) {
      db.insertAudit({ action: "login_blocked", actor: "anonymous", entity: "auth", ip: client });
      return c.json({ error: { code: "auth", message: "Слишком много попыток. Подождите." } }, 429);
    }
    let pin = "";
    try {
      const body = (await c.req.json()) as { pin?: string };
      pin = String(body?.pin ?? "");
    } catch {
      /* пустой body */
    }
    const role = roleForPin(pin);
    if (!role) {
      const count = (current?.count ?? 0) + 1;
      loginAttempts.set(client, {
        count,
        blockedUntil: count >= LOGIN_LIMIT ? now + LOGIN_WINDOW_MS : 0,
        lastAt: now,
      });
      db.insertAudit({ action: "login_failed", actor: "anonymous", entity: "auth", ip: client });
      return c.json({ error: { code: "auth", message: "Неверный PIN" } }, 401);
    }
    loginAttempts.delete(client);
    db.insertAudit({ action: "login", actor: role, entity: "auth", ip: client });
    c.header(
      "Set-Cookie",
      authCookie(issueToken(role), c.req.header("x-forwarded-proto") === "https"),
    );
    return c.json({ ok: true, role });
  });

  const requireAuth = async (c: Context, next: Next) => {
    if (!authEnabled() || isPublicPath(c.req.path)) return next();
    const role = verifyToken(readCookie(c.req.header("cookie")));
    if (!role) {
      return c.json({ error: { code: "auth", message: "Требуется PIN-вход" } }, 401);
    }
    if (forbiddenFor(role, c.req.path)) {
      return c.json({ error: { code: "forbidden", message: "Недостаточно прав для этого раздела" } }, 403);
    }
    if (!canWrite(role, c.req.method, c.req.path)) {
      return c.json({ error: { code: "forbidden", message: "Роль не может изменять эти данные" } }, 403);
    }
    return next();
  };

  // PIN закрывает весь API и legacy MJPEG; публичны только health, login и docs.
  app.use("/api/*", requireAuth);
  app.use("/stream", requireAuth);

  app.route("/api/v1", createV1(ctx));
  app.get("/api/docs", (c) => c.html(DOCS_HTML));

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
    mjpegResponse(() => ({ jpeg: live.getJpeg(), seq: live.getSeq() }), config.settings.streamMaxFps, c.req.raw.signal),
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
        product: "EdgeVision Studio",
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
