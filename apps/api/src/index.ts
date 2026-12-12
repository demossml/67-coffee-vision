/** Точка входа: конфигурация, БД, воркеры, Hono-сервер. */
import { existsSync } from "node:fs";
import { join, relative } from "node:path";

import { serve } from "@hono/node-server";

import { createApp } from "./app.js";
import { AudioBridge } from "./audio.js";
import { BlobStore } from "./blob.js";
import { Config } from "./config.js";
import { Db } from "./db.js";
import { makeHandlers } from "./handlers.js";
import { JobRunner } from "./jobs.js";
import { EventGate } from "./eventgate.js";
import { WorkerPool } from "./live.js";
import { applySourcesToConfig, listSources, seedSources } from "./sources.js";
import { isDeniedObjectLabel } from "./object_labels.js";
import { REPO_ROOT } from "./python.js";

// .env загружаем до Config: иначе CAMERA*_URL, PIN и MIRAGE_ENABLED игнорируются.
const envFile = join(REPO_ROOT, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const config = new Config();
const db = new Db(join(REPO_ROOT, "data", "studio.db"));
config.applyPersisted(db.getSettings());
seedSources(db, config);
applySourcesToConfig(db, config);
const blob = new BlobStore(join(REPO_ROOT, "data"));

const openActivities = new Map<string, string>();
const lastZoneEnter = new Map<string, number>();
let audio: AudioBridge | null = null;
const gate = new EventGate({
  dwellMs: config.settings.eventDwellMs,
  debounceMs: config.settings.eventDebounceMs,
  hysteresisIn: config.settings.hysteresisIn,
  hysteresisOut: config.settings.hysteresisOut,
  cooldownMs: config.settings.eventCooldownMs,
  mergeGapMs: config.settings.eventMergeGapMs,
  minConfidence: 0.55,
  confidentThreshold: 0.8,
});
const live = new WorkerPool(config, {
  zones: (cameraId) =>
    db.listZones(cameraId).map((zone) => ({
      id: String(zone.id),
      name: String(zone.name),
      purpose: String(zone.purpose),
      polygon: JSON.parse(String(zone.polygon_json)) as number[][],
    })),
  onInteractions: (cameraId, events) => {
    for (const raw of events) {
      const e = raw as {
        type: string; objectId: string; label: string; status: string;
        confidence: number; ts: number; from?: number[]; to?: number[]; states?: string[];
        zone_id?: string | null;
      };
      const zoneId = e.zone_id ?? null;
      db.insertInteraction({
        camera_id: cameraId, object_id: e.objectId, label: e.label,
        type: e.type, status: e.status, confidence: e.confidence,
        ts_ms: e.ts, from: e.from, to: e.to, states: e.states,
        zone_id: zoneId,
        fid: live.getSeq(cameraId),
        fid_before: Math.max(1, live.getSeq(cameraId) - 10),
        fid_after: live.getSeq(cameraId),
      });
      const objectType = {
        object_pickup: "picked",
        object_moved: "carried",
        object_placed: "placed",
      }[e.type];
      const denied = isDeniedObjectLabel(e.label);
      if (objectType && !denied) {
        db.insertObjectEvent({
          site_id: config.siteId,
          camera_id: cameraId,
          zone_id: zoneId,
          object_track_id: e.objectId,
          label: e.label,
          type: objectType,
          ts_ms: e.ts,
          confidence: e.confidence,
          status: e.status,
          fid: live.getSeq(cameraId),
        });
      }
    }
  },
  onLog: (cameraId, level, event, message, meta) => {
    db.insertCameraLog({
      source_id: cameraId,
      level,
      event,
      message,
      meta: meta ?? null,
    });
  },
  onActivity: (cameraId, events) => {
    for (const raw of events) {
      const e = raw as {
        key: string; type: string; started_ms: number; ended_ms?: number;
        duration_ms?: number; zone_id?: string | null; confidence: number; status: string;
      };
      const openKey = `${cameraId}:${e.key}`;
      if (e.ended_ms === undefined) {
        const row = db.insertActivity({
          site_id: config.siteId,
          camera_id: cameraId,
          type: e.type,
          zone_id: e.zone_id ?? null,
          started_ms: e.started_ms,
          confidence: e.confidence,
          status: e.status,
        });
        openActivities.set(openKey, String(row.id));
      } else {
        const id = openActivities.get(openKey);
        if (id) {
          db.updateActivity(id, {
            ended_ms: e.ended_ms,
            duration_ms: e.duration_ms ?? Math.max(1, e.ended_ms - e.started_ms),
            status: e.status,
          });
          openActivities.delete(openKey);
        } else {
          db.insertActivity({
            site_id: config.siteId,
            camera_id: cameraId,
            type: e.type,
            zone_id: e.zone_id ?? null,
            started_ms: e.started_ms,
            ended_ms: e.ended_ms,
            duration_ms: e.duration_ms ?? Math.max(1, e.ended_ms - e.started_ms),
            confidence: e.confidence,
            status: e.status,
          });
        }
      }
    }
  },
  onTracks: (cameraId, tracks) => {
    for (const track of tracks) {
      if (Array.isArray(track.bbox) && track.bbox.length === 4) {
        db.upsertTrack(cameraId, track.id, track.bbox);
      }
    }
  },
  onZone: (cameraId, zoneId, present) => {
    // gate создаётся один раз; без update PATCH /settings не влияет на cooldown/merge.
    gate.update({
      dwellMs: config.settings.eventDwellMs,
      debounceMs: config.settings.eventDebounceMs,
      hysteresisIn: config.settings.hysteresisIn,
      hysteresisOut: config.settings.hysteresisOut,
      cooldownMs: config.settings.eventCooldownMs,
      mergeGapMs: config.settings.eventMergeGapMs,
    });
    const key = `${cameraId}:${zoneId}`;
    const zone = db.listZones(cameraId).find((z) => String(z.id) === zoneId);
    const payload = JSON.stringify({ zone_id: zoneId, zone_name: zone?.name ?? null });
    if (present) {
      const purpose = String(zone?.purpose ?? "").toLowerCase();
      if (Number(zone?.audio_trigger ?? 0) === 1 || /counter|service|front|checkout/.test(purpose)) {
        audio?.trigger(cameraId, zoneId);
      }
      const previous = lastZoneEnter.get(key);
      if (previous !== undefined && Date.now() - previous < config.settings.eventDebounceMs) return;
      lastZoneEnter.set(key, Date.now());
      db.insertEvent({ camera_id: cameraId, type: "zone_enter", payload_json: payload });
      return;
    }
    const started = lastZoneEnter.get(key);
    lastZoneEnter.delete(key);
    const now = Date.now();
    if (gate.accept(`${key}:exit`, now)) {
      db.insertEvent({
        camera_id: cameraId,
        type: "zone_exit",
        duration_ms: started === undefined ? null : now - started,
        payload_json: payload,
      });
    }
    if (started !== undefined && now - started >= config.settings.eventDwellMs && gate.accept(`${key}:dwell`, now)) {
      db.insertEvent({
        camera_id: cameraId,
        type: "zone_dwell",
        duration_ms: now - started,
        payload_json: payload,
      });
    }
  },
});
const jobs = new JobRunner(db, makeHandlers(config, db, blob));
audio = new AudioBridge(config, {
  onStarted: (event) => {
    db.insertAudioSession({
      id: event.session_id,
      site_id: config.siteId,
      source_id: event.source_id,
      camera_id: event.camera_id ?? null,
      zone_id: event.zone_id ?? null,
      t0_wall_ms: event.t0_wall_ms,
      status: "recording",
    });
  },
  onInterrupted: (event) => {
    db.updateAudioSession(event.session_id, {
      t1_wall_ms: event.t1_wall_ms,
      status: "interrupted",
    });
  },
  onClosed: (event) => {
    const key = event.wav_key.startsWith(REPO_ROOT)
      ? relative(REPO_ROOT, event.wav_key)
      : event.wav_key;
    db.updateAudioSession(event.session_id, {
      t1_wall_ms: event.t1_wall_ms,
      wav_key: key,
      duration_ms: event.duration_ms,
      bytes: event.bytes,
      status: "ready",
    });
    if (["1", "true", "yes", "on"].includes(String(process.env.AUDIO_TRANSCRIBE ?? "1").toLowerCase())) {
      jobs.enqueue("transcribe_audio", { session_id: event.session_id });
    }
  },
});
const app = createApp({ config, db, blob, live, jobs, audio });

const enabledSources = listSources(db).filter((source) => Boolean(source.enabled));
if (enabledSources.length === 0) {
  live.start(1);
} else {
  for (const source of enabledSources) live.start(source.id);
  // Все камеры работают; primary оставляем первую включённую для /system.
  live.switchCamera(enabledSources[0].id);
  live.focus(enabledSources[0].id);
}
audio.start();

const server = serve(
  { fetch: app.fetch, hostname: config.host, port: config.port },
  (info) => {
    console.log(`EdgeVision Studio (local) → http://${config.host}:${info.port}`);
  },
);

let shuttingDown = false;
const shutdown = (): void => {
  if (shuttingDown) return;
  shuttingDown = true;
  live.stop();
  audio?.stop();
  let finished = false;
  const finish = (): void => {
    if (finished) return;
    finished = true;
    try {
      db.close();
    } catch {
      /* БД уже закрыта */
    }
    process.exit(0);
  };
  // Сначала перестаём принимать запросы, затем закрываем SQLite.
  // Иначе in-flight запрос может обратиться к уже закрытой БД.
  server.close(finish);
  setTimeout(() => {
    // @hono/node-server типизирует server как Http2Server, но Node HTTP/1.1
    // в рантайме предоставляет closeAllConnections (Node 18+).
    const closable = server as unknown as { closeAllConnections?: () => void };
    closable.closeAllConnections?.();
    finish();
  }, 1_500).unref();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
