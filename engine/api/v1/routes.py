"""REST /api/v1 — полный локальный API без Cloudflare."""
from __future__ import annotations

import asyncio
import json
import time
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field

from engine.api.schemas import (
    ClassOut,
    HealthResponse,
    SettingsPatch,
    SourceOut,
    SystemResponse,
)
from engine.config import (
    ANALYSIS_FPS_RANGE,
    PROCESS_HEIGHT_RANGE,
    PROCESS_WIDTH_RANGE,
    SETTING_RANGES,
    STREAM_JPEG_QUALITY_RANGE,
    STREAM_MAX_FPS_RANGE,
    valid_aspect,
)
from engine.pipeline.offline import analyze_video_file, extract_thumbnail
from engine.storage.sqlite_meta import new_id, now_iso
from engine.training.action_baseline import build_xy_from_dataset, train_baseline

router = APIRouter(prefix="/api/v1")

# Настройки, которые сохраняются в SQLite и переживают перезапуск Engine.
PERSISTED_SETTINGS = set(SETTING_RANGES) | {"pose_overlay", "show_points"}


def proc(request: Request):
    return request.app.state.processor


def settings(request: Request):
    return request.app.state.settings


def meta(request: Request):
    return request.app.state.meta


def blob(request: Request):
    return request.app.state.blob


def jobs(request: Request):
    return request.app.state.jobs


# ---------- system ----------
@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse()


@router.get("/system", response_model=SystemResponse)
def system(request: Request) -> SystemResponse:
    p = proc(request)
    s = settings(request)
    st = p.get_status()
    return SystemResponse(
        camera_status=st["camera_status"],
        model_status=st["model_status"],
        running=st["running"],
        people=st["people"],
        src_fps=st["src_fps"],
        proc_fps=st["proc_fps"],
        inference_ms=st["inference_ms"],
        memory_mb=st["memory_mb"],
        load=st["load"],
        host=s.host,
        port=s.port,
        pose_overlay=st["pose_overlay"],
        show_points=st["show_points"],
        error=st.get("error"),
    )


@router.get("/config/public")
def public_config(request: Request) -> dict[str, Any]:
    s = settings(request)
    return {
        "product": "6.7 COFFEE VISION STUDIO",
        "api_version": "v1",
        "mode": "local",
        "host": s.host,
        "port": s.port,
        "cameras": list(s.camera_urls.keys()),
        "analysis_fps": s.analysis_fps,
        "process_size": [s.process_width, s.process_height],
        "stream_jpeg_quality": s.stream_jpeg_quality,
        "stream_max_fps": s.stream_max_fps,
    }


def _settings_payload(s) -> dict[str, Any]:
    return {
        "analysis_fps": s.analysis_fps,
        "process_width": s.process_width,
        "process_height": s.process_height,
        "stream_jpeg_quality": s.stream_jpeg_quality,
        "stream_max_fps": s.stream_max_fps,
        "pose_overlay": s.pose_overlay,
        "show_points": s.show_points,
        "limits": {
            "analysis_fps": list(ANALYSIS_FPS_RANGE),
            "process_width": list(PROCESS_WIDTH_RANGE),
            "process_height": list(PROCESS_HEIGHT_RANGE),
            "stream_jpeg_quality": list(STREAM_JPEG_QUALITY_RANGE),
            "stream_max_fps": list(STREAM_MAX_FPS_RANGE),
        },
    }


# ---------- sources ----------
@router.get("/sources", response_model=list[SourceOut])
def list_sources(request: Request) -> list[SourceOut]:
    p = proc(request)
    s = settings(request)
    st = p.get_status()
    out: list[SourceOut] = []
    for cam_id in sorted(s.camera_urls.keys()):
        status = st["camera_status"] if cam_id == st["camera_id"] else "idle"
        if not st["running"] and cam_id == st["camera_id"]:
            status = "stopped"
        out.append(
            SourceOut(
                id=cam_id,
                name=f"Камера {cam_id}",
                kind="rtsp",
                enabled=True,
                status=status,
                uri_ref=f"CAMERA{cam_id}_URL",
            )
        )
    return out


@router.post("/sources/{source_id}/start")
async def start_source(source_id: int, request: Request) -> dict[str, Any]:
    p = proc(request)
    s = settings(request)
    if source_id not in s.camera_urls:
        raise HTTPException(404, f"Источник {source_id} не найден")
    await asyncio.to_thread(p.start, source_id)
    return {"ok": True, "source_id": source_id, "status": p.get_status()["camera_status"]}


@router.post("/sources/{source_id}/stop")
async def stop_source(source_id: int, request: Request) -> dict[str, Any]:
    p = proc(request)
    await asyncio.to_thread(p.stop)
    return {"ok": True, "source_id": source_id, "status": "stopped"}


@router.get("/sources/{source_id}/stream")
async def stream_source(source_id: int, request: Request):
    p = proc(request)
    s = settings(request)
    if source_id not in s.camera_urls:
        raise HTTPException(404, f"Источник {source_id} не найден")

    async def generate():
        while not await request.is_disconnected():
            jpeg = p.get_jpeg()
            if jpeg:
                yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpeg + b"\r\n"
            # Ограничение частоты отдачи кадров из Studio → Настройки.
            fps = max(1.0, float(s.stream_max_fps))
            await asyncio.sleep(1.0 / fps)

    return StreamingResponse(generate(), media_type="multipart/x-mixed-replace; boundary=frame")


# ---------- videos ----------
@router.get("/videos")
def list_videos(request: Request) -> dict[str, Any]:
    items = meta(request).list_videos()
    return {"items": items, "total": len(items)}


@router.post("/videos")
async def upload_video(
    request: Request,
    file: UploadFile = File(...),
    camera_id: Optional[int] = Query(None),
) -> dict[str, Any]:
    m = meta(request)
    b = blob(request)
    s = settings(request)
    if not file.filename:
        raise HTTPException(400, "Нет имени файла")
    ext = Path(file.filename).suffix.lower() or ".mp4"
    if ext not in {".mp4", ".mov", ".avi", ".mkv", ".webm"}:
        raise HTTPException(400, f"Формат {ext} не поддерживается")
    vid = new_id("vid_")
    key = f"videos/{vid}{ext}"
    dest, size, sha = b.put_stream(key, file.file)
    # probe via OpenCV
    duration_ms = width = height = None
    fps = None
    try:
        import cv2

        cap = cv2.VideoCapture(str(dest))
        if cap.isOpened():
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 0) or None
            frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0) or None
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0) or None
            if fps and frames:
                duration_ms = int(frames / fps * 1000)
        cap.release()
    except Exception:
        pass
    thumb_key = f"thumbnails/{vid}.jpg"
    try:
        extract_thumbnail(dest, b.path(thumb_key))
    except Exception:
        pass
    row = m.insert_video(
        {
            "id": vid,
            "camera_id": camera_id,
            "filename": file.filename,
            "path_key": key,
            "sha256": sha,
            "duration_ms": duration_ms,
            "width": width,
            "height": height,
            "fps": fps,
            "size_bytes": size,
            "status": "imported",
        }
    )
    return row


@router.get("/videos/{video_id}")
def get_video(video_id: str, request: Request) -> dict[str, Any]:
    row = meta(request).get_video(video_id)
    if not row:
        raise HTTPException(404, "Видео не найдено")
    return row


@router.get("/videos/{video_id}/file")
def video_file(video_id: str, request: Request):
    row = meta(request).get_video(video_id)
    if not row:
        raise HTTPException(404, "Видео не найдено")
    path = blob(request).path(row["path_key"])
    if not path.is_file():
        raise HTTPException(404, "Файл отсутствует на диске")
    return FileResponse(path, filename=row["filename"], media_type="video/mp4")


@router.get("/videos/{video_id}/thumbnail")
def video_thumb(video_id: str, request: Request):
    path = blob(request).path(f"thumbnails/{video_id}.jpg")
    if not path.is_file():
        raise HTTPException(404, "Нет миниатюры")
    return FileResponse(path, media_type="image/jpeg")


@router.post("/videos/{video_id}/analyze")
def analyze_video(video_id: str, request: Request) -> dict[str, Any]:
    m = meta(request)
    row = m.get_video(video_id)
    if not row:
        raise HTTPException(404, "Видео не найдено")
    job = jobs(request).enqueue("analyze_video", {"video_id": video_id})
    m.update_video(video_id, status="analyzing")
    return {"job": job, "video_id": video_id}


@router.get("/videos/{video_id}/poses")
def video_poses(
    video_id: str,
    request: Request,
    from_ms: int = 0,
    to_ms: int = 10**12,
) -> dict[str, Any]:
    path = blob(request).path(f"poses/{video_id}.jsonl")
    if not path.is_file():
        return {"items": [], "total": 0, "message": "Позы ещё не рассчитаны — запустите анализ"}
    items = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            rec = json.loads(line)
            t = rec.get("t_ms", 0)
            if from_ms <= t <= to_ms:
                items.append(rec)
    return {"items": items, "total": len(items)}


@router.delete("/videos/{video_id}")
def delete_video(video_id: str, request: Request) -> dict[str, Any]:
    m = meta(request)
    b = blob(request)
    row = m.get_video(video_id)
    if not row:
        raise HTTPException(404, "Видео не найдено")
    try:
        m.delete_video(video_id)
    except ValueError as e:
        raise HTTPException(409, str(e)) from e
    try:
        b.delete(row["path_key"])
        b.delete(f"poses/{video_id}.jsonl")
        b.delete(f"thumbnails/{video_id}.jpg")
    except Exception:
        pass
    return {"ok": True}


# ---------- annotations ----------
class AnnotationIn(BaseModel):
    video_id: str
    class_id: str
    start_ms: int
    end_ms: int
    track_id: Optional[str] = None
    camera_id: Optional[int] = None
    source: str = "manual"
    confidence: Optional[float] = None
    annotator: Optional[str] = None
    status: str = "confirmed"


class AnnotationPatch(BaseModel):
    class_id: Optional[str] = None
    start_ms: Optional[int] = None
    end_ms: Optional[int] = None
    track_id: Optional[str] = None
    status: Optional[str] = None
    annotator: Optional[str] = None


@router.get("/videos/{video_id}/annotations")
def list_video_annotations(video_id: str, request: Request) -> dict[str, Any]:
    items = meta(request).list_annotations(video_id)
    return {"items": items, "total": len(items)}


@router.post("/videos/{video_id}/annotations")
def create_annotation(video_id: str, body: AnnotationIn, request: Request) -> dict[str, Any]:
    if body.video_id != video_id:
        raise HTTPException(400, "video_id в пути и теле не совпадают")
    if body.end_ms <= body.start_ms:
        raise HTTPException(400, "end_ms должен быть больше start_ms")
    if not meta(request).get_video(video_id):
        raise HTTPException(404, "Видео не найдено")
    return meta(request).insert_annotation(body.model_dump())


@router.patch("/annotations/{ann_id}")
def patch_annotation(ann_id: str, body: AnnotationPatch, request: Request) -> dict[str, Any]:
    fields = {k: v for k, v in body.model_dump().items() if v is not None}
    if "start_ms" in fields or "end_ms" in fields:
        cur = meta(request).get_annotation(ann_id)
        if not cur:
            raise HTTPException(404, "Аннотация не найдена")
        start = fields.get("start_ms", cur["start_ms"])
        end = fields.get("end_ms", cur["end_ms"])
        if end <= start:
            raise HTTPException(400, "end_ms должен быть больше start_ms")
    row = meta(request).update_annotation(ann_id, **fields)
    if not row:
        raise HTTPException(404, "Аннотация не найдена")
    return row


@router.delete("/annotations/{ann_id}")
def delete_annotation(ann_id: str, request: Request) -> dict[str, Any]:
    ok = meta(request).delete_annotation(ann_id)
    if not ok:
        raise HTTPException(404, "Аннотация не найдена")
    return {"ok": True}


@router.get("/annotations/{ann_id}/history")
def annotation_history(ann_id: str, request: Request) -> dict[str, Any]:
    rows = meta(request)._rows(
        "SELECT * FROM annotation_history WHERE annotation_id=? ORDER BY at",
        (ann_id,),
    )
    return {"items": rows, "total": len(rows)}


# ---------- classes ----------
@router.get("/classes", response_model=list[ClassOut])
def list_classes(request: Request) -> list[ClassOut]:
    rows = meta(request).list_classes()
    return [
        ClassOut(
            id=r["id"],
            key=r["key"],
            name_ru=r["name_ru"],
            color=r["color"],
            parent_id=r.get("parent_id"),
            sort=r["sort"],
            archived=bool(r.get("archived")),
        )
        for r in rows
    ]


# ---------- models ----------
@router.get("/models")
def list_models(request: Request) -> dict[str, Any]:
    items = meta(request).list_models()
    return {"items": items, "total": len(items)}


@router.get("/models/{model_id}")
def get_model(model_id: str, request: Request) -> dict[str, Any]:
    row = meta(request).get_model(model_id)
    if not row:
        raise HTTPException(404, "Модель не найдена")
    return row


class ModelImportLocal(BaseModel):
    id: str
    name: str
    task: str
    version: str = "0.0.1"
    format: str = "onnx"
    path_key: Optional[str] = None
    vendor: Optional[str] = None


@router.post("/models/register")
def register_model(body: ModelImportLocal, request: Request) -> dict[str, Any]:
    """Регистрация модели, уже лежащей локально (без скачивания по URL)."""
    return meta(request).upsert_model(body.model_dump())


# ---------- datasets ----------
class DatasetIn(BaseModel):
    name: str
    task: str = "action_recognition"
    annotation_ids: list[str] = Field(default_factory=list)
    val_ratio: float = 0.2


@router.get("/datasets")
def list_datasets(request: Request) -> dict[str, Any]:
    items = meta(request).list_datasets()
    return {"items": items, "total": len(items)}


@router.post("/datasets")
def create_dataset(body: DatasetIn, request: Request) -> dict[str, Any]:
    m = meta(request)
    ds = m.insert_dataset({"name": body.name, "task": body.task})
    # split by annotation index (простой; split по video_id — позже)
    ids = body.annotation_ids
    if not ids:
        ids = [a["id"] for a in m.list_annotations()]
    n_val = max(1, int(len(ids) * body.val_ratio)) if len(ids) > 1 else 0
    for i, aid in enumerate(ids):
        split = "val" if i < n_val else "train"
        if m.get_annotation(aid):
            m.add_dataset_item(ds["id"], aid, split)
    items = m.list_dataset_items(ds["id"])
    stats = {"n_items": len(items), "train": sum(1 for x in items if x["split"] == "train"), "val": sum(1 for x in items if x["split"] == "val")}
    m._exec("UPDATE datasets SET stats_json=? WHERE id=?", (json.dumps(stats), ds["id"]))
    return m.get_dataset(ds["id"])  # type: ignore


@router.get("/datasets/{dataset_id}")
def get_dataset(dataset_id: str, request: Request) -> dict[str, Any]:
    m = meta(request)
    ds = m.get_dataset(dataset_id)
    if not ds:
        raise HTTPException(404, "Датасет не найден")
    items = m.list_dataset_items(dataset_id)
    return {**ds, "items": items}


# ---------- experiments / training ----------
class ExperimentIn(BaseModel):
    dataset_id: str
    algorithm: str = "logistic_regression"
    base_model_id: str = "mediapipe-pose-lite"


@router.get("/experiments")
def list_experiments(request: Request) -> dict[str, Any]:
    items = meta(request).list_experiments()
    return {"items": items, "total": len(items)}


@router.post("/experiments")
def create_experiment(body: ExperimentIn, request: Request) -> dict[str, Any]:
    m = meta(request)
    if not m.get_dataset(body.dataset_id):
        raise HTTPException(404, "Датасет не найден")
    exp = m.insert_experiment(
        {
            "dataset_id": body.dataset_id,
            "base_model_id": body.base_model_id,
            "algorithm": body.algorithm,
            "status": "queued",
            "params_json": json.dumps({"algorithm": body.algorithm}),
        }
    )
    job = jobs(request).enqueue("train_baseline", {"experiment_id": exp["id"]})
    return {"experiment": exp, "job": job}


@router.get("/experiments/{exp_id}")
def get_experiment(exp_id: str, request: Request) -> dict[str, Any]:
    row = meta(request).get_experiment(exp_id)
    if not row:
        raise HTTPException(404, "Эксперимент не найден")
    return row


# ---------- analytics / events / zones ----------
@router.get("/analytics/summary")
def analytics_summary(request: Request) -> dict[str, Any]:
    m = meta(request)
    events = m.list_events()
    anns = m.list_annotations()
    videos = m.list_videos()
    by_status: dict[str, int] = {}
    for e in events:
        by_status[e["status"]] = by_status.get(e["status"], 0) + 1
    return {
        "videos": len(videos),
        "annotations": len(anns),
        "events": len(events),
        "events_by_status": by_status,
        "message": "Локальная аналитика. POS-сопоставление — при импорте чеков.",
    }


@router.get("/events")
def list_events(request: Request, video_id: Optional[str] = None) -> dict[str, Any]:
    items = meta(request).list_events(video_id)
    return {"items": items, "total": len(items)}


class ZoneIn(BaseModel):
    camera_id: int
    name: str
    purpose: Optional[str] = None
    polygon: list[list[float]]  # [[x,y], ...]
    id: Optional[str] = None


@router.get("/zones")
def list_zones(request: Request, camera_id: Optional[int] = None) -> dict[str, Any]:
    items = meta(request).list_zones(camera_id)
    return {"items": items, "total": len(items)}


@router.put("/zones")
def put_zone(body: ZoneIn, request: Request) -> dict[str, Any]:
    return meta(request).upsert_zone(
        {
            "id": body.id,
            "camera_id": body.camera_id,
            "name": body.name,
            "purpose": body.purpose,
            "polygon_json": json.dumps(body.polygon),
        }
    )


# ---------- jobs ----------
@router.get("/jobs")
def list_jobs(request: Request) -> dict[str, Any]:
    items = meta(request).list_jobs()
    return {"items": items, "total": len(items)}


@router.get("/jobs/{job_id}")
def get_job(job_id: str, request: Request) -> dict[str, Any]:
    row = meta(request).get_job(job_id)
    if not row:
        raise HTTPException(404, "Задание не найдено")
    return row


@router.get("/settings")
def get_settings(request: Request) -> dict[str, Any]:
    return _settings_payload(settings(request))


@router.patch("/settings")
def patch_settings(body: SettingsPatch, request: Request) -> dict[str, Any]:
    s = settings(request)
    p = proc(request)
    m = meta(request)

    values = body.model_dump(exclude_none=True)
    if not values:
        return _settings_payload(s)

    width = int(values.get("process_width", s.process_width))
    height = int(values.get("process_height", s.process_height))
    if not valid_aspect(width, height):
        raise HTTPException(
            422,
            "Соотношение сторон кадра должно быть в пределах 4:3 … 21:9 "
            f"(сейчас {width}×{height})",
        )

    # Применяется на лету: VideoProcessor читает значения на каждом кадре.
    p.update_runtime_settings(**values)

    persisted = {
        key: str(value) for key, value in values.items() if key in PERSISTED_SETTINGS
    }
    if persisted:
        m.set_settings(persisted)

    return _settings_payload(s)


# ---------- job handlers (registered from app) ----------
def make_analyze_handler(app_state):
    def handler(payload: dict, ctx: dict) -> dict:
        video_id = payload["video_id"]
        m = app_state.meta
        b = app_state.blob
        s = app_state.settings
        row = m.get_video(video_id)
        if not row:
            raise RuntimeError("video not found")
        video_path = b.path(row["path_key"])
        poses_key = f"poses/{video_id}.jsonl"
        out = b.path(poses_key)
        progress = ctx["progress"]

        def prog(p: float, msg: str = "") -> None:
            progress(p, msg)

        result = analyze_video_file(video_path, s, out, progress=prog, max_fps=s.analysis_fps)
        m.update_video(video_id, status="analyzed", error=None)
        return result

    return handler


def make_train_handler(app_state):
    def handler(payload: dict, ctx: dict) -> dict:
        m = app_state.meta
        b = app_state.blob
        exp_id = payload["experiment_id"]
        exp = m.get_experiment(exp_id)
        if not exp:
            raise RuntimeError("experiment not found")
        m.update_experiment(exp_id, status="running", started_at=now_iso())
        items = m.list_dataset_items(exp["dataset_id"])
        train_items = [i for i in items if i["split"] == "train"]
        val_items = [i for i in items if i["split"] == "val"]
        ctx["progress"](0.2, "Сбор признаков")
        Xtr, ytr, st_tr = build_xy_from_dataset(train_items, m, b)
        Xv, yv, st_val = build_xy_from_dataset(val_items, m, b)
        ctx["progress"](0.6, "Обучение")
        metrics = train_baseline(Xtr, ytr, Xv, yv)
        model_blob = metrics.pop("model_blob", None)
        result_model_id = None
        if metrics.get("ok") and model_blob:
            result_model_id = new_id("mdl_")
            key = f"models/{result_model_id}.json"
            b.put_bytes(key, json.dumps(model_blob, ensure_ascii=False).encode("utf-8"))
            m.upsert_model(
                {
                    "id": result_model_id,
                    "name": f"Action Baseline {result_model_id[-6:]}",
                    "version": "0.1.0",
                    "task": "action_recognition",
                    "format": "json_sklearn_coef",
                    "status": "available",
                    "path_key": key,
                    "metrics_json": json.dumps({k: v for k, v in metrics.items() if k != "report"}),
                }
            )
        m.update_experiment(
            exp_id,
            status="done" if metrics.get("ok") else "error",
            finished_at=now_iso(),
            metrics_json=json.dumps(metrics, ensure_ascii=False),
            result_model_id=result_model_id,
        )
        ctx["progress"](1.0, "Готово")
        return {"metrics": metrics, "stats_train": st_tr, "stats_val": st_val, "result_model_id": result_model_id}

    return handler
