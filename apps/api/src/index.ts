/** Точка входа: конфигурация, БД, воркеры, Hono-сервер. */
import { join } from "node:path";

import { serve } from "@hono/node-server";

import { createApp } from "./app.js";
import { BlobStore } from "./blob.js";
import { Config } from "./config.js";
import { Db } from "./db.js";
import { makeHandlers } from "./handlers.js";
import { JobRunner } from "./jobs.js";
import { EventGate } from "./eventgate.js";
import { WorkerPool } from "./live.js";
import { applySourcesToConfig, seedSources } from "./sources.js";
import { REPO_ROOT } from "./python.js";

const config = new Config();
const db = new Db(join(REPO_ROOT, "data", "studio.db"));
config.applyPersisted(db.getSettings());
seedSources(db, config);
applySourcesToConfig(db, config);
const blob = new BlobStore(join(REPO_ROOT, "data"));

const lastZoneEnter = new Map<string, number>();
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
      };
      db.insertInteraction({
        camera_id: cameraId, object_id: e.objectId, label: e.label,
        type: e.type, status: e.status, confidence: e.confidence,
        ts_ms: e.ts, from: e.from, to: e.to, states: e.states,
        fid: live.getSeq(cameraId),
        fid_before: Math.max(1, live.getSeq(cameraId) - 10),
        fid_after: live.getSeq(cameraId),
      });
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
    const key = `${cameraId}:${zoneId}`;
    const zone = db.listZones(cameraId).find((z) => String(z.id) === zoneId);
    const payload = JSON.stringify({ zone_id: zoneId, zone_name: zone?.name ?? null });
    if (present) {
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
const app = createApp({ config, db, blob, live, jobs });

live.start(1);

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
  setTimeout(() => {
    db.close();
    server.close(() => process.exit(0));
  }, 300).unref();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
