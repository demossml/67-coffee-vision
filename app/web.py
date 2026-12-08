"""Веб-слой: страница, MJPEG-поток, статус и управление (FastAPI, только 127.0.0.1)."""
import time

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, StreamingResponse

from .video_processor import VideoProcessor

INDEX_HTML = """<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>6.7 COFFEE VISION</title>
<style>
:root{
  --blue:#002FA7; --dark-blue:#001F6B; --light-blue:#E6ECFF;
  --white:#FFFFFF; --neutral:#F6F3EE; --text:#1B1A17; --muted:#6b655c;
}
*{box-sizing:border-box; margin:0; padding:0;}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
  background:var(--neutral); color:var(--text);}
header{background:var(--blue); color:var(--white); padding:14px 20px;}
header h1{font-size:20px; font-weight:600; letter-spacing:.5px;}
header .sub{font-size:12px; color:var(--light-blue); margin-top:2px;}
.toolbar{display:flex; flex-wrap:wrap; gap:8px; align-items:center;
  padding:12px 20px; background:var(--white); border-bottom:1px solid #e3ded6;}
button{font:inherit; font-size:13px; padding:7px 14px; border:1px solid var(--blue);
  background:var(--white); color:var(--blue); border-radius:5px; cursor:pointer;}
button:hover{background:var(--light-blue);}
button.active{background:var(--blue); color:var(--white);}
button.danger{border-color:#a33; color:#a33;}
button.danger:hover{background:#f6e6e6;}
.spacer{flex:1;}
.toggle{display:flex; align-items:center; gap:6px; font-size:13px;}
.toggle input{width:16px; height:16px;}
main{display:flex; gap:16px; padding:16px 20px; flex-wrap:wrap;}
.video{flex:1; min-width:320px; background:var(--white); border-radius:8px;
  overflow:hidden; box-shadow:0 1px 3px rgba(0,0,0,.08);}
.video img{width:100%; display:block; aspect-ratio:16/9; background:#000; object-fit:contain;}
.side{width:260px; background:var(--white); border-radius:8px;
  box-shadow:0 1px 3px rgba(0,0,0,.08); padding:16px;}
.side h2{font-size:14px; color:var(--dark-blue); margin-bottom:12px;
  text-transform:uppercase; letter-spacing:.5px;}
.metric{display:flex; justify-content:space-between; padding:6px 0;
  border-bottom:1px solid #f0ece5; font-size:13px;}
.metric:last-child{border-bottom:none;}
.metric .k{color:var(--muted);}
.metric .v{font-weight:600; font-variant-numeric:tabular-nums;}
.badge{display:inline-block; padding:2px 8px; border-radius:10px;
  font-size:11px; font-weight:600;}
.badge.ok{background:#e3f2e3; color:#1c6b1c;}
.badge.err{background:#f6e6e6; color:#a33;}
.badge.warn{background:#fbf3e0; color:#8a6d1a;}
footer{padding:10px 20px; font-size:12px; color:var(--muted);}
</style>
</head>
<body>
<header>
  <h1>6.7 COFFEE VISION</h1>
  <div class="sub">Local pose detection · MediaPipe Pose Landmarker Lite</div>
</header>
<div class="toolbar">
  <button id="btn-cam1" class="active" onclick="setCamera(1)">Camera 1</button>
  <button id="btn-cam2" onclick="setCamera(2)">Camera 2</button>
  <span class="spacer"></span>
  <button id="btn-start" onclick="startProc()">Start</button>
  <button id="btn-stop" class="danger" onclick="stopProc()">Stop</button>
  <label class="toggle"><input type="checkbox" id="chk-overlay" checked onchange="toggleOverlay()"> Pose overlay</label>
  <label class="toggle"><input type="checkbox" id="chk-points" checked onchange="togglePoints()"> Points</label>
</div>
<main>
  <div class="video"><img id="video" src="/stream" alt="camera stream"></div>
  <div class="side">
    <h2>Status</h2>
    <div class="metric"><span class="k">Camera</span><span class="v" id="m-camera">-</span></div>
    <div class="metric"><span class="k">Connection</span><span class="v"><span class="badge warn" id="m-conn">-</span></span></div>
    <div class="metric"><span class="k">Model</span><span class="v"><span class="badge" id="m-model">-</span></span></div>
    <div class="metric"><span class="k">People</span><span class="v" id="m-people">0</span></div>
    <div class="metric"><span class="k">Source FPS</span><span class="v" id="m-srcfps">-</span></div>
    <div class="metric"><span class="k">Process FPS</span><span class="v" id="m-procfps">-</span></div>
    <div class="metric"><span class="k">Inference</span><span class="v" id="m-inf">-</span></div>
    <div class="metric"><span class="k">Memory</span><span class="v" id="m-mem">-</span></div>
    <div class="metric"><span class="k">CPU load</span><span class="v" id="m-load">-</span></div>
  </div>
</main>
<footer>Local only — video is processed in memory, nothing is sent outside this machine.</footer>
<script>
async function post(url, body){ await fetch(url, {method:"POST", headers:{"Content-Type":"application/json"}, body: body?JSON.stringify(body):"{}"}).catch(()=>{}); refresh(); }
function setCamera(id){ document.getElementById("btn-cam1").classList.toggle("active", id===1); document.getElementById("btn-cam2").classList.toggle("active", id===2); post("/api/camera/"+id); }
function startProc(){ post("/api/start"); }
function stopProc(){ post("/api/stop"); }
function toggleOverlay(){ post("/api/settings", {pose_overlay: document.getElementById("chk-overlay").checked}); }
function togglePoints(){ post("/api/settings", {show_points: document.getElementById("chk-points").checked}); }
function set(id, txt, cls){ const el=document.getElementById(id); el.textContent=txt; if(cls!==undefined) el.className=cls; }
function badge(id, txt, kind){ const el=document.getElementById(id); el.textContent=txt; el.className="badge "+(kind||""); }
async function refresh(){
  try{
    const r=await fetch("/api/status"); const s=await r.json();
    set("m-camera","camera "+s.camera_id);
    const ok = s.camera_status==="connected";
    badge("m-conn", s.camera_status, ok?"ok":(s.camera_status==="stopped"?"warn":"err"));
    badge("m-model", s.model_status, s.model_status==="loaded"?"ok":"err");
    set("m-people", s.people);
    set("m-srcfps", s.src_fps.toFixed(1)+" fps");
    set("m-procfps", s.proc_fps.toFixed(1)+" fps");
    set("m-inf", s.inference_ms.toFixed(0)+" ms");
    set("m-mem", s.memory_mb.toFixed(0)+" MB");
    set("m-load", s.load.toFixed(2));
    document.getElementById("btn-start").classList.toggle("active", s.running);
    if(s.error){ set("m-model", s.error.slice(0,40)); }
  }catch(e){}
}
refresh(); setInterval(refresh, 1000);
</script>
</body>
</html>
"""


def create_app(processor: VideoProcessor) -> FastAPI:
    app = FastAPI(title="6.7 COFFEE VISION")

    @app.get("/", response_class=HTMLResponse)
    async def index():
        return INDEX_HTML

    @app.get("/stream")
    async def stream():
        def gen():
            last = None
            while True:
                jpeg = processor.get_jpeg()
                if jpeg is not None and jpeg != last:
                    last = jpeg
                    yield (b"--frame\r\nContent-Type: image/jpeg\r\n\r\n"
                           + jpeg + b"\r\n")
                time.sleep(0.05)

        return StreamingResponse(
            gen(), media_type="multipart/x-mixed-replace; boundary=frame"
        )

    @app.get("/api/status")
    async def status():
        return JSONResponse(processor.get_status())

    @app.post("/api/start")
    async def start():
        processor.start()
        return {"ok": True}

    @app.post("/api/stop")
    async def stop():
        processor.stop()
        return {"ok": True}

    @app.post("/api/camera/{camera_id}")
    async def set_camera(camera_id: int):
        processor.switch_camera(camera_id)
        return {"ok": True, "camera_id": camera_id}

    @app.post("/api/settings")
    async def settings(request: Request):
        payload = await request.json()
        if "pose_overlay" in payload:
            processor.settings.pose_overlay = bool(payload["pose_overlay"])
        if "show_points" in payload:
            processor.settings.show_points = bool(payload["show_points"])
        return {"ok": True}

    return app
