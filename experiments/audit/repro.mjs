// Диагностические воспроизведения для BUG_AUDIT.md. Только :memory: и tmp-файлы. Продуктовый код не меняется.
// Запуск: npm run build && OWNER_PIN=1234 node experiments/audit/repro.mjs
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
const dist = new URL("../../apps/api/dist/", import.meta.url);
const imp = (f) => import(new URL(f, dist).href);
const out = (id, v) => console.log(`${id}: ${JSON.stringify(v)}`);

// R1 FK pragma: свежая БД vs повторное открытие (миграции пропускаются)
const { Db } = await imp("db.js");
const fk = (db) => db.conn.prepare("PRAGMA foreign_keys").get().foreign_keys;
const mem = new Db(":memory:");
const f = join(mkdtempSync(join(tmpdir(), "audit-")), "s.db");
const first = new Db(f); const fk1 = fk(first); first.close();
const second = new Db(f); const fk2 = fk(second);
out("R1_fk", { memory: fk(mem), file_first_open: fk1, file_reopen: fk2 });

// R2 deleteAnnotation меняет собранный датасет
const d = new Db(":memory:");
d.insertVideo({ id: "v1", filename: "a.mp4", path_key: "k" , imported_at: new Date().toISOString(), status: "ready"});
const cls = d.listClasses()[0].id;
const a = d.insertAnnotation({ video_id: "v1", class_id: cls, start_ms: 0, end_ms: 1000 });
const ds = d.insertDataset({ name: "ds" });
d.addDatasetItem(ds.id, a.id, "train");
const before = d.listDatasetItems(ds.id).length;
d.deleteAnnotation(a.id);
out("R2_dataset_items", { before, after: d.listDatasetItems(ds.id).length });

// R3 Zod против SETTING_RANGES
const { SettingsPatchSchema } = await imp("schemas.js");
const shared = await import(new URL("../../packages/shared/dist/index.js", import.meta.url).href);
const R = shared.SETTING_RANGES;
const probe = { analysis_fps: R.analysis_fps.max, process_width: R.process_width.max, process_height: R.process_height.max, stream_jpeg_quality: R.stream_jpeg_quality.min, num_poses: R.pose_num_poses.max };
const res = {};
for (const [k, v] of Object.entries(probe)) res[k] = { ui_limit_value: v, zod_ok: SettingsPatchSchema.safeParse({ [k]: v }).success };
out("R3_ui_limit_vs_zod", res);
const { Config } = await imp("config.js");
const keys = new Set(Object.keys(SettingsPatchSchema.shape));
out("R3_range_keys_not_in_patch", Object.keys(R).filter((k) => !keys.has(k)));

// R4 EventGate: hysteresis/minConfidence не используются
const { EventGate } = await imp("eventgate.js");
out("R4_gate_methods_exist", ["shouldEnter", "shouldExit", "update"].map((m) => typeof EventGate.prototype[m]));

// R5 auth bypass
process.env.OWNER_PIN ??= "1234";
const { createApp } = await imp("app.js");
let stopped = 0, started = 0;
const live = { getStatus: () => ({ ok: 1 }), start: () => { started++; }, stop: () => { stopped++; }, getJpeg: () => null, getSeq: () => 0 };
const cfg = new Config();
const app = createApp({ config: cfg, db: mem, blob: {}, live, jobs: {} });
const g = async (m, p) => (await app.request(p, { method: m })).status;
out("R5_auth", {
  v1_system: await g("GET", "/api/v1/system"),
  api_status: await g("GET", "/api/status"),
  api_stop: await g("POST", "/api/stop"), stop_calls: stopped,
  api_start: await g("POST", "/api/start"), start_calls: started,
});
// R6 PIN: нет rate limit — 200 попыток подряд
let last; for (let i = 0; i < 200; i++) last = (await app.request("/api/v1/auth/login", { method: "POST", body: JSON.stringify({ pin: String(i) }) })).status;
out("R6_login_200_attempts_last_status", last);

// R7 окно клипа: GOP 10 с, запрос 12–17 с; сравниваем первый кадр клипа с кадрами исходника (md5)
import { execFileSync } from "node:child_process";
const { extractClip } = await imp("clips.js");
const dir = mkdtempSync(join(tmpdir(), "clip-"));
const sh = (...a) => execFileSync(a[0], a.slice(1), { cwd: dir, encoding: "utf8" });
sh("ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25,format=yuv420p", "-t", "40", "-c:v", "libx264", "-g", "250", "-keyint_min", "250", "-sc_threshold", "0", "src.mp4");
await extractClip(join(dir, "src.mp4"), join(dir, "clip.mp4"), { startMs: 12000, endMs: 17000 });
const md5 = (f, t) => sh("ffmpeg", "-loglevel", "error", "-ss", String(t), "-i", f, "-frames:v", "1", "-f", "md5", "-").trim();
const clipFirst = md5("clip.mp4", 0);
const match = [10, 12].find((t) => md5("src.mp4", t) === clipFirst);
out("R7_clip", { requested_s: [12, 17], duration_s: Number(sh("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", "clip.mp4")), first_frame_equals_source_s: match });
