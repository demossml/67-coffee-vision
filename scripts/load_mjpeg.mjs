#!/usr/bin/env node
// Нагрузка MJPEG: N клиентов читают поток заданное время, считаем кадры и байты.
const url = process.argv[2] ?? "http://127.0.0.1:8000/api/v1/sources/1/stream";
const clients = Number(process.argv[3] ?? 3);
const seconds = Number(process.argv[4] ?? 10);
const BOUNDARY = Buffer.from("--frame");

async function runClient(index) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), seconds * 1000);
  let bytes = 0;
  let frames = 0;
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      let from = 0;
      while (true) {
        const idx = Buffer.from(value).indexOf(BOUNDARY, from);
        if (idx < 0) break;
        frames += 1;
        from = idx + BOUNDARY.length;
      }
    }
  } catch (err) {
    if (err?.name !== "AbortError") console.error(`client ${index}: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }
  return { bytes, frames };
}

const started = Date.now();
const results = await Promise.all(Array.from({ length: clients }, (_, i) => runClient(i + 1)));
const elapsed = (Date.now() - started) / 1000;
const totalBytes = results.reduce((s, r) => s + r.bytes, 0);
const totalFrames = results.reduce((s, r) => s + r.frames, 0);
console.log(JSON.stringify({
  url,
  clients,
  seconds: Number(elapsed.toFixed(1)),
  frames_total: totalFrames,
  frames_per_client_s: Number((totalFrames / clients / elapsed).toFixed(2)),
  mb_per_s: Number((totalBytes / 1024 / 1024 / elapsed).toFixed(2)),
  per_client: results.map((r) => ({ frames: r.frames, mb: Number((r.bytes / 1024 / 1024).toFixed(2)) })),
}, null, 2));
