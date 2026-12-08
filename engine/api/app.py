"""FastAPI-приложение: API v1 + раздача Studio + legacy MJPEG. Только локально."""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from engine.api.v1.routes import make_analyze_handler, make_train_handler, router as v1_router


def create_app(settings, processor, meta, blob, job_runner) -> FastAPI:
    app = FastAPI(
        title="6.7 COFFEE VISION STUDIO",
        version="0.3.0",
        docs_url="/api/docs",
        redoc_url=None,
    )
    app.state.settings = settings
    app.state.processor = processor
    app.state.meta = meta
    app.state.blob = blob
    app.state.jobs = job_runner

    job_runner.set_context(settings=settings, meta=meta, blob=blob)
    job_runner.register("analyze_video", make_analyze_handler(app.state))
    job_runner.register("train_baseline", make_train_handler(app.state))

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:8000",
            "http://localhost:8000",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(v1_router)

    @app.get("/api/status")
    def legacy_status():
        return processor.get_status()

    @app.post("/api/start")
    async def legacy_start(request: Request):
        body = {}
        try:
            body = await request.json()
        except Exception:
            pass
        cam = body.get("camera_id") if isinstance(body, dict) else None
        import asyncio

        await asyncio.to_thread(processor.start, cam)
        return processor.get_status()

    @app.post("/api/stop")
    async def legacy_stop():
        import asyncio

        await asyncio.to_thread(processor.stop)
        return processor.get_status()

    @app.get("/stream")
    async def legacy_stream(request: Request):
        import asyncio

        from fastapi.responses import StreamingResponse

        async def generate():
            while not await request.is_disconnected():
                jpeg = processor.get_jpeg()
                if jpeg:
                    yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpeg + b"\r\n"
                fps = max(1.0, float(settings.stream_max_fps))
                await asyncio.sleep(1.0 / fps)

        return StreamingResponse(generate(), media_type="multipart/x-mixed-replace; boundary=frame")

    studio_dist = Path(__file__).resolve().parent.parent.parent / "studio" / "dist"
    if studio_dist.is_dir():
        assets = studio_dist / "assets"
        if assets.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets)), name="assets")

        @app.get("/")
        def index():
            return FileResponse(studio_dist / "index.html")

        @app.get("/{full_path:path}")
        def spa_fallback(full_path: str):
            if full_path.startswith("api/") or full_path in ("stream", "docs"):
                return JSONResponse({"error": "not found"}, status_code=404)
            candidate = studio_dist / full_path
            if candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(studio_dist / "index.html")
    else:

        @app.get("/")
        def index_dev():
            return JSONResponse(
                {
                    "product": "6.7 COFFEE VISION STUDIO",
                    "mode": "local",
                    "message": "Studio: cd studio && npm install && npm run dev (или npm run build)",
                    "api": "/api/v1/health",
                    "docs": "/api/docs",
                    "stream": "/stream",
                }
            )

    return app
