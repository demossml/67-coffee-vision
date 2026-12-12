import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createApp } from "../app.js";
import { BlobStore } from "../blob.js";
import { Config } from "../config.js";
import { Db } from "../db.js";
import { JobRunner } from "../jobs.js";
import { WorkerPool } from "../live.js";
import { SettingsPatchSchema } from "../schemas.js";
import { seedSources } from "../sources.js";

function makeApp() {
  const dir = mkdtempSync(join(tmpdir(), "cv-test-"));
  const config = new Config();
  const db = new Db(":memory:");
  seedSources(db, config);
  const blob = new BlobStore(join(dir, "data"));
  const live = new WorkerPool(config);
  const jobs = new JobRunner(db, {});
  const app = createApp({ config, db, blob, live, jobs });
  return { app, db, config, live };
}

describe("API smoke", () => {
  it("health returns product and version", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/v1/health");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.product).toContain("EdgeVision");
  });

  it("classes are seeded", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/v1/classes");
    const body = (await res.json()) as unknown[];
    expect(body.length).toBeGreaterThanOrEqual(9);
  });

  it("videos and events are empty on fresh db", async () => {
    const { app } = makeApp();
    const videos = await (await app.request("/api/v1/videos")).json();
    expect(videos).toEqual({ items: [], total: 0 });
    const events = await (await app.request("/api/v1/events")).json();
    expect(events).toEqual({ items: [], total: 0 });
  });

  it("settings can be patched and validated", async () => {
    const { app } = makeApp();
    const patch = await app.request("/api/v1/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        analysis_fps: 10,
        stream_jpeg_quality: 85,
        process_width: 960,
        process_height: 540,
        stream_max_fps: 15,
      }),
    });
    expect(patch.status).toBe(200);
    const body = await patch.json();
    expect(body.analysis_fps).toBe(10);
    expect(body.process_width).toBe(960);

    const invalid = await app.request("/api/v1/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ analysis_fps: 99 }),
    });
    expect(invalid.status).toBe(400);
    const err = await invalid.json();
    expect(err.error.message).toContain("analysis_fps");
  });

  it("settings limits совпадают с PATCH-схемой", async () => {
    const { app } = makeApp();
    const settings = (await (await app.request("/api/v1/settings")).json()) as {
      limits: Record<string, [number, number]>;
    };
    expect(settings.limits).not.toHaveProperty("face_num_faces");
    for (const [key, [min, max]] of Object.entries(settings.limits)) {
      expect(SettingsPatchSchema.safeParse({ [key]: min }).success, `${key} min`).toBe(true);
      expect(SettingsPatchSchema.safeParse({ [key]: max }).success, `${key} max`).toBe(true);
    }
  });

  it("hands можно выключить через PATCH", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/v1/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hands_enabled: false, hand_overlay: false }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { hands_enabled: boolean; hand_overlay: boolean };
    expect(body.hands_enabled).toBe(false);
    expect(body.hand_overlay).toBe(false);
  });

  it("не удаляет аннотацию, входящую в датасет", async () => {
    const { app, db } = makeApp();
    const video = db.insertVideo({
      id: "vid_ds",
      filename: "clip.mp4",
      path_key: "videos/clip.mp4",
      imported_at: new Date().toISOString(),
      status: "ready",
    });
    const cls = String(db.listClasses()[0].id);
    const ann = db.insertAnnotation({
      video_id: video.id,
      class_id: cls,
      start_ms: 0,
      end_ms: 1000,
    });
    const ds = db.insertDataset({ name: "dataset" });
    db.addDatasetItem(String(ds.id), String(ann.id), "train");

    const blocked = await app.request(`/api/v1/annotations/${ann.id}`, { method: "DELETE" });
    expect(blocked.status).toBe(409);

    db.run("DELETE FROM dataset_items WHERE annotation_id=?", ann.id);
    const allowed = await app.request(`/api/v1/annotations/${ann.id}`, { method: "DELETE" });
    expect(allowed.status).toBe(200);
  });

  it("ведёт каталог имущества и события объектов", async () => {
    const { app } = makeApp();
    const created = await app.request("/api/v1/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Бутылка соуса", sku: "SAUCE-1", kind: "ingredient" }),
    });
    expect(created.status).toBe(201);
    const asset = (await created.json()) as { id: string };

    const event = await app.request("/api/v1/assets/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        camera_id: 1,
        zone_id: "zone-1",
        catalog_id: asset.id,
        type: "picked",
        ts_ms: 1000,
        confidence: 0.8,
      }),
    });
    expect(event.status).toBe(201);

    const history = (await (await app.request(`/api/v1/assets/${asset.id}/history`)).json()) as {
      items: unknown[];
    };
    expect(history.items).toHaveLength(1);
  });

  it("сохраняет bbox-разметку объекта", async () => {
    const { app, db } = makeApp();
    const video = db.insertVideo({
      id: "vid_bbox",
      filename: "clip.mp4",
      path_key: "videos/clip.mp4",
      imported_at: new Date().toISOString(),
      status: "ready",
    });
    const cls = String(db.listClasses()[0].id);
    const res = await app.request(`/api/v1/videos/${video.id}/object-annotations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ class_id: cls, frame_ms: 500, bbox: [0.1, 0.2, 0.3, 0.4] }),
    });
    expect(res.status).toBe(201);
    const list = (await (await app.request(`/api/v1/videos/${video.id}/object-annotations`)).json()) as {
      total: number;
    };
    expect(list.total).toBe(1);
  });

  it("сопоставляет label детектора с каталогом", async () => {
    const { app } = makeApp();
    const created = await app.request("/api/v1/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Бутылка", detector_label: "bottle" }),
    });
    expect(created.status).toBe(201);
    const asset = (await created.json()) as { id: string };

    const event = await app.request("/api/v1/assets/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ camera_id: 1, type: "picked", ts_ms: 1000, label: "bottle" }),
    });
    expect(event.status).toBe(201);
    const row = (await event.json()) as { catalog_id: string | null };
    expect(row.catalog_id).toBe(asset.id);
  });

  it("barista не может создавать live-аннотации", async () => {
    process.env.BARISTA_PIN = "3333";
    try {
      const { app, live } = makeApp();
      live.bridge(1).ring.push({
        fid: 1,
        ts_ms: 1,
        wall_ms: 1,
        jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
        meta: null,
      });
      const login = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "3333" }),
      });
      const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
      const res = await app.request("/api/v1/sources/1/live-annotations/objects", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ fid: 1, bbox: [0.1, 0.1, 0.2, 0.2], class_id: "cup" }),
      });
      expect(res.status).toBe(403);
    } finally {
      delete process.env.BARISTA_PIN;
    }
  });

  it("live bbox и действие сохраняются и уходят в датасет", async () => {
    const { app, db, live } = makeApp();
    live.bridge(1).ring.push({
      fid: 10,
      ts_ms: 1000,
      wall_ms: 1_000_000,
      jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
      meta: null,
    });
    const object = await app.request("/api/v1/sources/1/live-annotations/objects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fid: 10,
        bbox: [0.1, 0.2, 0.3, 0.4],
        class_id: "cup",
        note: "test",
      }),
    });
    expect(object.status).toBe(201);
    const objectRow = (await object.json()) as { id: string; bbox: number[]; frame_key: string };
    expect(objectRow.bbox).toEqual([0.1, 0.2, 0.3, 0.4]);
    expect(objectRow.frame_key).toContain("live/frames/");

    const action = await app.request("/api/v1/sources/1/live-annotations/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        start_wall_ms: 1_000_000,
        end_wall_ms: 1_001_000,
        start_fid: 10,
        end_fid: 10,
        action_class_id: "phone",
      }),
    });
    expect(action.status).toBe(201);
    const actionRow = (await action.json()) as { id: string };

    const dataset = db.insertDataset({ name: "live" });
    const toDataset = await app.request(`/api/v1/live-annotations/object/${objectRow.id}/to-dataset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataset_id: dataset.id }),
    });
    expect(toDataset.status).toBe(201);
    const items = (await (await app.request(`/api/v1/datasets/${dataset.id}/live-items`)).json()) as {
      total: number;
    };
    expect(items.total).toBe(1);
    const exportData = (await (await app.request(`/api/v1/datasets/${dataset.id}/live-export`)).json()) as {
      stats: { images: number; annotations: number };
    };
    expect(exportData.stats.images).toBe(1);
    expect(exportData.stats.annotations).toBe(1);

    const loaded = (await (await app.request("/api/v1/sources/1/live-annotations")).json()) as {
      objects: Array<{ id: string }>;
      actions: Array<{ id: string }>;
    };
    expect(loaded.objects.some((row) => row.id === objectRow.id)).toBe(true);
    expect(loaded.actions.some((row) => row.id === actionRow.id)).toBe(true);
  });

  it("аудио-маршруты работают без воркера и отдают транскрипт", async () => {
    const { app, db } = makeApp();
    expect((await app.request("/api/v1/audio/status")).status).toBe(200);
    expect((await app.request("/api/v1/audio/trigger", { method: "POST" })).status).toBe(503);

    db.insertAudioSession({
      id: "aud_test",
      source_id: "1",
      t0_wall_ms: 1000,
      status: "ready",
      wav_key: "audio/1/aud_test.wav",
    });
    db.insertTranscript({
      session_id: "aud_test",
      text: "Здравствуйте, что будете?",
      segments: [{ start_ms: 0, end_ms: 1000, text: "Здравствуйте, что будете?" }],
    });
    const res = await app.request("/api/v1/transcripts?session_id=aud_test");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { transcript: { text: string }; segments: unknown[] };
    expect(body.transcript.text).toContain("Здравствуйте");
    expect(body.segments).toHaveLength(1);
  });

  it("создаёт проект, дорожку и сегмент таймлайна", async () => {
    const { app, db } = makeApp();
    const video = db.insertVideo({
      id: "vid_timeline",
      filename: "clip.mp4",
      path_key: "videos/clip.mp4",
      imported_at: new Date().toISOString(),
      status: "ready",
    });
    const project = await app.request("/api/v1/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Тест" }),
    });
    expect(project.status).toBe(201);
    const projectRow = (await project.json()) as { id: string };

    const track = await app.request(`/api/v1/projects/${projectRow.id}/tracks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Video 1", kind: "video" }),
    });
    expect(track.status).toBe(201);
    const trackRow = (await track.json()) as { id: string };

    const item = await app.request(`/api/v1/projects/${projectRow.id}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        track_id: trackRow.id,
        source_kind: "video",
        source_id: video.id,
        in_ms: 0,
        out_ms: 2000,
      }),
    });
    expect(item.status).toBe(201);

    const loaded = (await (await app.request(`/api/v1/projects/${projectRow.id}`)).json()) as {
      tracks: unknown[];
      items: unknown[];
    };
    expect(loaded.tracks).toHaveLength(1);
    expect(loaded.items).toHaveLength(1);
  });

  it("rejects bad aspect ratio with 422", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/v1/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ process_width: 1280, process_height: 360 }),
    });
    expect(res.status).toBe(422);
  });

  it("assistant answers POS question honestly", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/v1/assistant/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Есть ли расхождения с POS?" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.intent).toBe("pos");
    expect(body.answer).toContain("чеков");
    expect(Array.isArray(body.limitations)).toBe(true);
  });

  it("validates annotation payload", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/v1/videos/vid_x/annotations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        video_id: "vid_x",
        class_id: "cls_grinder",
        start_ms: 100,
        end_ms: 50,
      }),
    });
    expect(res.status).toBe(400);
    const err = await res.json();
    expect(err.error.code).toBe("validation");
  });

  it("event status patch validates and 404s", async () => {
    const { app } = makeApp();
    const invalid = await app.request("/api/v1/events/evt_x", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "bad" }),
    });
    expect(invalid.status).toBe(400);

    const missing = await app.request("/api/v1/events/evt_x", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "confirmed" }),
    });
    expect(missing.status).toBe(404);
  });
});

describe("Зоны", () => {
  it("сохраняет полигон, увеличивает версию и удаляет зону", async () => {
    const { app } = makeApp();
    const body = { camera_id: 1, name: "Бар", purpose: "workplace", polygon: [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5]] };
    const created = await app.request("/api/v1/zones", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(created.status).toBe(200);
    const zone = (await created.json()) as { id: string; version: number };
    expect(zone.version).toBe(1);

    const updated = await app.request("/api/v1/zones", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, id: zone.id, name: "Бар 2" }),
    });
    const zone2 = (await updated.json()) as { version: number; name: string };
    expect(zone2.version).toBe(2);
    expect(zone2.name).toBe("Бар 2");

    const removed = await app.request(`/api/v1/zones/${zone.id}`, { method: "DELETE" });
    expect(removed.status).toBe(200);
    const list = (await (await app.request("/api/v1/zones?camera_id=1")).json()) as { total: number };
    expect(list.total).toBe(0);
  });

  it("отклоняет полигон с двумя точками", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/v1/zones", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ camera_id: 1, name: "x", polygon: [[0, 0], [1, 1]] }),
    });
    expect(res.status).toBe(400);
  });
});

describe("История событий", () => {
  it("каждое решение пишется в append-only историю", async () => {
    const { app, db } = makeApp();
    const event = db.insertEvent({ type: "zone_enter", camera_id: 1, payload_json: '{"zone_id":"z1"}' });
    const id = String(event.id);

    for (const status of ["confirmed", "rejected"]) {
      const res = await app.request(`/api/v1/events/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, note: "проверка" }),
      });
      expect(res.status).toBe(200);
    }

    const history = (await (await app.request(`/api/v1/events/${id}/history`)).json()) as {
      items: { status: string }[];
    };
    expect(history.items.map((h) => h.status)).toEqual(["confirmed", "rejected"]);
  });

  it("batch обновляет существующие и сообщает об отсутствующих", async () => {
    const { app, db } = makeApp();
    const event = db.insertEvent({ type: "zone_exit", camera_id: 1 });
    const res = await app.request("/api/v1/events/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [String(event.id), "evt_missing"], status: "confirmed" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { updated: string[]; missing: string[] };
    expect(body.updated).toEqual([String(event.id)]);
    expect(body.missing).toEqual(["evt_missing"]);
  });
});

describe("site_id", () => {
  it("фильтрует события и чеки по точке", async () => {
    const { app, db } = makeApp();
    db.insertEvent({ type: "zone_enter", camera_id: 1 });
    db.insertReceipt({ external_id: "r1", ts_utc: new Date().toISOString(), total: 100 });

    const main = (await (await app.request("/api/v1/events?site_id=main")).json()) as { total: number };
    const other = (await (await app.request("/api/v1/events?site_id=other")).json()) as { total: number };
    expect(main.total).toBe(1);
    expect(other.total).toBe(0);

    const receipts = (await (await app.request("/api/v1/receipts?site_id=main")).json()) as { total: number };
    expect(receipts.total).toBe(1);
  });
});

describe("DEMO-ролики", () => {
  it("флаг synthetic виден в списке видео", async () => {
    const { app, db } = makeApp();
    const video = db.insertVideo({ filename: "demo.mp4", path_key: "videos/demo.mp4" });
    db.run("UPDATE videos SET synthetic=1 WHERE id=?", video.id);
    const list = (await (await app.request("/api/v1/videos")).json()) as {
      items: { id: string; synthetic: number }[];
    };
    expect(list.items.find((v) => v.id === video.id)?.synthetic).toBe(1);
  });
});

describe("Политика хранения", () => {
  it("по умолчанию dry-run и бессрочное хранение", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/v1/maintenance/retention", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      dry_run: boolean;
      candidates: { videos: number; clips: number };
      policy: { video_days: number; clip_days: number };
    };
    expect(body.dry_run).toBe(true);
    expect(body.candidates).toEqual({ videos: 0, clips: 0, captures: 0, audio: 0, renders: 0 });
    expect(body.policy.video_days).toBe(0);
  });
});

describe("PIN-доступ", () => {
  it("без PIN открыто, с PIN требует вход и ограничивает бариста", async () => {
    const { app } = makeApp();
    expect((await app.request("/api/v1/system")).status).toBe(200);

    process.env.OWNER_PIN = "1111";
    process.env.BARISTA_PIN = "2222";
    try {
      expect((await app.request("/api/v1/system")).status).toBe(401);
      expect((await app.request("/api/v1/health")).status).toBe(200);
      expect((await app.request("/api/docs")).status).toBe(200);
      for (const [method, path] of [
        ["GET", "/api/status"],
        ["POST", "/api/start"],
        ["POST", "/api/stop"],
        ["GET", "/stream"],
      ] as const) {
        expect((await app.request(path, { method })).status, path).toBe(401);
      }

      const bad = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "0000" }),
      });
      expect(bad.status).toBe(401);

      for (let i = 0; i < 5; i += 1) {
        await app.request("/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.9" },
          body: JSON.stringify({ pin: "0000" }),
        });
      }
      const blocked = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.9" },
        body: JSON.stringify({ pin: "0000" }),
      });
      expect(blocked.status).toBe(429);

      const owner = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "1111" }),
      });
      expect(owner.status).toBe(200);
      const cookie = owner.headers.get("set-cookie")?.split(";")[0] ?? "";
      expect(cookie).toContain("cv_auth=");
      expect((await app.request("/api/v1/system", { headers: { cookie } })).status).toBe(200);
      expect((await app.request("/api/status", { headers: { cookie } })).status).toBe(200);
      expect(
        (await app.request("/api/stop", { method: "POST", headers: { cookie } })).status,
      ).toBe(200);

      const barista = await app.request("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "2222" }),
      });
      const baristaCookie = barista.headers.get("set-cookie")?.split(";")[0] ?? "";
      expect((await app.request("/api/v1/metrics", { headers: { cookie: baristaCookie } })).status).toBe(403);
      expect((await app.request("/api/v1/system", { headers: { cookie: baristaCookie } })).status).toBe(200);
      expect(
        (await app.request("/api/v1/shifts", {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie: baristaCookie },
          body: JSON.stringify({}),
        })).status,
      ).toBe(403);
    } finally {
      delete process.env.OWNER_PIN;
      delete process.env.BARISTA_PIN;
    }
  });
});

describe("Метрики", () => {
  it("отдаёт site_id, задания и камеры", async () => {
    const { app } = makeApp();
    const body = (await (await app.request("/api/v1/metrics")).json()) as {
      site_id: string;
      jobs: { total: number };
      cameras: unknown[];
      events_total: number;
    };
    expect(body.site_id).toBe("main");
    expect(body).toHaveProperty("memory_mb");
    expect(body.jobs.total).toBe(0);
    expect(Array.isArray(body.cameras)).toBe(true);
    expect(body.events_total).toBe(0);
  });
});

describe("Смены и уведомления", () => {
  it("смена создаётся, закрывается и считает KPI", async () => {
    const { app, db } = makeApp();
    db.insertEvent({ type: "zone_enter", camera_id: 1, ts_utc: "2026-01-01T10:00:00Z", status: "confirmed" });
    db.insertReceipt({ external_id: "r1", ts_utc: "2026-01-01T10:05:00Z", total: 300 });

    const created = await app.request("/api/v1/shifts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ started_at: "2026-01-01T09:00:00Z", note: "утро" }),
    });
    expect(created.status).toBe(201);
    const shift = (await created.json()) as { id: string };

    const closed = await app.request(`/api/v1/shifts/${shift.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ended_at: "2026-01-01T18:00:00Z" }),
    });
    expect(closed.status).toBe(200);

    const summary = (await (await app.request(`/api/v1/shifts/${shift.id}/summary`)).json()) as {
      events: Record<string, number>;
      event_total: number;
      receipts: { count: number; total: number };
    };
    expect(summary.event_total).toBe(1);
    expect(summary.events.confirmed).toBe(1);
    expect(summary.receipts).toMatchObject({ count: 1, total: 300 });
  });

  it("правило уведомлений создаёт camera_offline и не дублирует открытое", async () => {
    const { app } = makeApp();
    const first = (await (await app.request("/api/v1/alerts/run", { method: "POST" })).json()) as {
      created: number;
    };
    expect(first.created).toBeGreaterThan(0);
    const second = (await (await app.request("/api/v1/alerts/run", { method: "POST" })).json()) as {
      created: number;
    };
    expect(second.created).toBe(0);

    const list = (await (await app.request("/api/v1/alerts?status=open")).json()) as {
      items: { id: string; kind: string }[];
    };
    expect(list.items.some((a) => a.kind === "camera_offline")).toBe(true);

    const ack = await app.request(`/api/v1/alerts/${list.items[0].id}/ack`, { method: "PATCH" });
    expect(ack.status).toBe(200);
    expect(((await ack.json()) as { status: string }).status).toBe("acked");
  });
});

describe("Сверка чеков", () => {
  it("run сопоставляет чек с событием, PATCH подтверждает", async () => {
    const { app, db } = makeApp();
    db.insertReceipt({
      external_id: "r1",
      ts_utc: "2026-01-01T10:10:00Z",
      total: 250,
      currency: "RUB",
      source: "test",
    });
    db.insertEvent({
      type: "zone_enter",
      camera_id: 1,
      ts_utc: "2026-01-01T10:08:00Z",
      payload_json: '{"zone_id":"z1"}',
    });

    const run = await app.request("/api/v1/reconciliations/run", { method: "POST" });
    expect(run.status).toBe(200);
    expect(await run.json()).toMatchObject({ receipts: 1, matched: 1 });

    const list = (await (await app.request("/api/v1/reconciliations")).json()) as {
      items: { id: string; status: string; event_type?: string }[];
    };
    expect(list.items[0]).toMatchObject({ status: "matched", event_type: "zone_enter" });

    const patch = await app.request(`/api/v1/reconciliations/${list.items[0].id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "confirmed" }),
    });
    expect(patch.status).toBe(200);
    expect(((await patch.json()) as { status: string }).status).toBe("confirmed");
  });
});

describe("Отчёт сверки", () => {
  it("пустой отчёт содержит заметку о границах интерпретации", async () => {
    const { app } = makeApp();
    const body = (await (await app.request("/api/v1/reports/reconciliation")).json()) as {
      summary: { total: number; byStatus: Record<string, number>; note: string };
      unmatched: unknown[];
    };
    expect(body.summary.total).toBe(0);
    expect(body.summary.byStatus).toEqual({});
    expect(body.summary.note).toContain("не оценка сотрудника");
    expect(body.unmatched).toEqual([]);
  });
});

describe("Импорт чеков", () => {
  it("импортирует чеки и пропускает повторные", async () => {
    const { app } = makeApp();
    const payload = {
      receipts: [
        { external_id: "r1", ts_utc: "2026-01-01T10:00:00Z", total: 250 },
        { external_id: "r2", ts_utc: "2026-01-01T10:05:00Z", total: 180 },
      ],
    };
    const first = await app.request("/api/v1/pos/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    expect(first.status).toBe(201);
    const body = (await first.json()) as { imported: number; skipped: number };
    expect(body).toMatchObject({ imported: 2, skipped: 0 });

    const second = await app.request("/api/v1/pos/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    expect(((await second.json()) as { skipped: number }).skipped).toBe(2);

    const list = (await (await app.request("/api/v1/receipts")).json()) as { total: number };
    expect(list.total).toBe(2);
  });
});

describe("Клипы и экспорт", () => {
  it("CSV содержит заголовок и строку события", async () => {
    const { app, db } = makeApp();
    db.insertEvent({ type: "zone_enter", camera_id: 2, payload_json: '{"zone_id":"z\"1"}' });
    const res = await app.request("/api/v1/events/export.csv");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const text = await res.text();
    const [header, row] = text.split("\n");
    expect(header).toBe("id,type,status,camera_id,ts_utc,duration_ms,payload_json");
    expect(row).toContain("zone_enter");
    expect(text).toContain('""z""1""');
  });

  it("клип без привязки к записи отклоняется", async () => {
    const { app, db } = makeApp();
    const event = db.insertEvent({ type: "zone_exit", camera_id: 1 });
    const res = await app.request(`/api/v1/events/${event.id}/clip`, { method: "POST" });
    expect(res.status).toBe(422);
  });

  it("список клипов пуст на свежей базе", async () => {
    const { app } = makeApp();
    const body = (await (await app.request("/api/v1/clips")).json()) as { total: number };
    expect(body.total).toBe(0);
  });
});

describe("Треки", () => {
  it("история треков пуста на свежей базе, live-треки доступны", async () => {
    const { app } = makeApp();
    const live = (await (await app.request("/api/v1/sources/1/tracks")).json()) as {
      items: unknown[];
      history: unknown[];
    };
    expect(live.items).toEqual([]);
    expect(live.history).toEqual([]);
    const all = (await (await app.request("/api/v1/tracks")).json()) as { total: number };
    expect(all.total).toBe(0);
  });
});

describe("Источники камер", () => {
  it("список источников содержит поля состояния", async () => {
    const { app } = makeApp();
    const items = (await (await app.request("/api/v1/sources")).json()) as Record<string, unknown>[];
    expect(items.length).toBeGreaterThan(0);
    expect(items[0]).toMatchObject({ id: 1, uri_ref: "CAMERA1_URL", status: "stopped" });
    expect(items[0]).toHaveProperty("reconnect_count");
  });

  it("создание источника требует заданной env-переменной", async () => {
    const { app } = makeApp();
    const bad = await app.request("/api/v1/sources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Тест", url_ref: "CAMERA_MISSING_URL" }),
    });
    expect(bad.status).toBe(422);

    process.env.CAMERA_TEST_URL = "rtsp://127.0.0.1:8554/test";
    const ok = await app.request("/api/v1/sources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Тест", url_ref: "CAMERA_TEST_URL" }),
    });
    expect(ok.status).toBe(201);
    const created = (await ok.json()) as { id: number; name: string };
    expect(created.name).toBe("Тест");

    const patched = await app.request(`/api/v1/sources/${created.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Тест 2", enabled: false }),
    });
    expect(patched.status).toBe(200);
    const start = await app.request(`/api/v1/sources/${created.id}/start`, { method: "POST" });
    expect(start.status).toBe(409);

    const removed = await app.request(`/api/v1/sources/${created.id}`, { method: "DELETE" });
    expect(removed.status).toBe(200);
    delete process.env.CAMERA_TEST_URL;
  });

  it("system отдаёт возраст кадра и число перезапусков", async () => {
    const { app } = makeApp();
    const body = (await (await app.request("/api/v1/system")).json()) as Record<string, unknown>;
    expect(body).toHaveProperty("frame_age_ms");
    expect(body).toHaveProperty("reconnect_count");
  });
});

describe("Live Director API", () => {
  it("маркер создаётся и попадает в список", async () => {
    const { app } = makeApp();
    const created = await app.request("/api/v1/sources/1/markers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "point", note: "тест" }),
    });
    expect(created.status).toBe(201);
    const list = (await (await app.request("/api/v1/markers?camera_id=1")).json()) as { total: number };
    expect(list.total).toBe(1);
  });

  it("захват без кадров отклоняется, live-статистика доступна", async () => {
    const { app } = makeApp();
    const live = (await (await app.request("/api/v1/sources/1/live")).json()) as {
      buffer: { frames: number };
    };
    expect(live.buffer.frames).toBe(0);
    const capture = await app.request("/api/v1/sources/1/captures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seconds: 10 }),
    });
    expect(capture.status).toBe(422);
  });
});


describe("buffer pin и retention captures", () => {
  it("pin принимает from_ms и ttl", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/v1/sources/1/buffer/pin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from_ms: 1000, ttl_ms: 5000 }),
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ttl_ms: number }).ttl_ms).toBe(5000);
  });

  it("retention dry-run сообщает captures", async () => {
    const { app } = makeApp();
    const res = await app.request("/api/v1/maintenance/retention", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const body = (await res.json()) as { candidates: { captures: number } };
    expect(body.candidates).toHaveProperty("captures");
  });
});

describe("Реестр MediaPipe-моделей", () => {
  it("перечисляет .task-файлы и отклоняет чужой путь", async () => {
    const { app } = makeApp();
    const list = (await (await app.request("/api/v1/pose-models")).json()) as {
      items: { file: string }[];
    };
    expect(list.items.some((m) => m.file === "pose_landmarker_lite.task")).toBe(true);
    const bad = await app.request("/api/v1/sources/1/pose-model", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file: "../secret.task" }),
    });
    expect(bad.status).toBe(400);
  });
});
