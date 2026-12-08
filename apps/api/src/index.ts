/** Точка входа: конфигурация, БД, воркеры, Hono-сервер. */
import { join } from "node:path";

import { serve } from "@hono/node-server";

import { createApp } from "./app.js";
import { BlobStore } from "./blob.js";
import { Config } from "./config.js";
import { Db } from "./db.js";
import { makeHandlers } from "./handlers.js";
import { JobRunner } from "./jobs.js";
import { WorkerPool } from "./live.js";
import { applySourcesToConfig, seedSources } from "./sources.js";
import { REPO_ROOT } from "./python.js";

const config = new Config();
const db = new Db(join(REPO_ROOT, "data", "studio.db"));
config.applyPersisted(db.getSettings());
seedSources(db, config);
applySourcesToConfig(db, config);
const blob = new BlobStore(join(REPO_ROOT, "data"));
const DWELL_RULE_MS = 60_000;
const lastZoneEnter = new Map<string, number>();
const live = new WorkerPool(config, {
  zones: (cameraId) =>
    db.listZones(cameraId).map((zone) => ({
      id: String(zone.id),
      name: String(zone.name),
      purpose: String(zone.purpose),
      polygon: JSON.parse(String(zone.polygon_json)) as number[][],
    })),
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
      if (previous !== undefined && Date.now() - previous < 5000) return;
      lastZoneEnter.set(key, Date.now());
      db.insertEvent({ camera_id: cameraId, type: "zone_enter", payload_json: payload });
      return;
    }
    const started = lastZoneEnter.get(key);
    lastZoneEnter.delete(key);
    db.insertEvent({
      camera_id: cameraId,
      type: "zone_exit",
      duration_ms: started === undefined ? null : Date.now() - started,
      payload_json: payload,
    });
    // Правило, а не классификатор действия: длительное присутствие в рабочей зоне.
    if (started !== undefined && Date.now() - started >= DWELL_RULE_MS) {
      db.insertEvent({
        camera_id: cameraId,
        type: "zone_dwell",
        duration_ms: Date.now() - started,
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
