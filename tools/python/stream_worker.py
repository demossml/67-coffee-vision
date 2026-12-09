"""Воркер камеры: RTSP → MediaPipe → JPEG (stdout) + метрики (stderr).

Протокол:
- stdout: 4 байта big-endian длины + JPEG-кадр (повторяется)
- stderr: строки "#META#<json>" с метриками/статусом
- stdin: JSON-команды (analysis_fps, process_width, process_height,
  jpeg_quality, pose_overlay, show_points, camera_id, stop)
"""
from __future__ import annotations

import json
import os
import resource
import sys
import threading
import time

import cv2

from pose import PoseDetector, draw_pose
from protocol import zones_present
from protocol import Commands, encode_frame_v2, env_num, read_stdin
from tracker import IouTracker


def log_meta(**fields) -> None:
    try:
        print("#META#" + json.dumps(fields, ensure_ascii=False), file=sys.stderr, flush=True)
    except (BrokenPipeError, OSError):
        pass


def pose_bbox(landmarks, min_visibility: float = 0.3):
    points = [p for p in landmarks if getattr(p, "visibility", 0.0) >= min_visibility]
    if not points:
        return None
    xs = [max(0.0, min(1.0, p.x)) for p in points]
    ys = [max(0.0, min(1.0, p.y)) for p in points]
    return (min(xs), min(ys), max(xs), max(ys))


def emit_frame(jpeg: bytes, header: dict | None = None, burned: bytes | None = None) -> None:
    try:
        sys.stdout.buffer.write(encode_frame_v2(jpeg, header or {}, burned) if header else encode_frame(jpeg))
        sys.stdout.buffer.flush()
    except (BrokenPipeError, OSError):
        pass


def main() -> None:
    commands = Commands()
    tracker = IouTracker()
    fid = 0
    hands_detector = None
    hand_path = os.environ.get("HAND_MODEL_PATH", "models/hand_landmarker.task")
    if os.environ.get("HANDS_ENABLED", "0") == "1" and os.path.exists(hand_path):
        try:
            import mediapipe as mp
            from mediapipe.tasks import python as mp_python
            from mediapipe.tasks.python import vision

            hands_detector = vision.HandLandmarker.create_from_options(
                vision.HandLandmarkerOptions(
                    base_options=mp_python.BaseOptions(model_asset_path=hand_path),
                    num_hands=2,
                    running_mode=vision.RunningMode.VIDEO,
                )
            )
            log_meta(hands="loaded")
        except Exception as exc:  # noqa: BLE001
            log_meta(hands_error=str(exc))
    threading.Thread(target=read_stdin, args=(commands,), daemon=True).start()

    model_path = os.environ.get("MODEL_PATH", "models/pose_landmarker_lite.task")
    num_poses = env_num("NUM_POSES", 2, int)
    min_detection = env_num("MIN_DETECTION", 0.5)
    min_presence = env_num("MIN_PRESENCE", 0.5)
    min_tracking = env_num("MIN_TRACKING", 0.5)
    camera_urls = json.loads(os.environ.get("CAMERA_URLS", "{}"))

    detector = PoseDetector(
        model_path,
        num_poses=num_poses,
        min_detection=min_detection,
        min_presence=min_presence,
        min_tracking=min_tracking,
    )

    cap = None
    current_url = None
    current_camera = commands.get("camera_id")
    current_model = model_path
    src_n = 0
    src_t = time.monotonic()
    proc_n = 0
    proc_t = time.monotonic()
    src_fps = 0.0
    proc_fps = 0.0
    inference_ms = 0.0
    last_proc = 0.0
    people = 0
    error = None
    status = "connecting"

    try:
        while not commands.stopped():
            snapshot = commands.snapshot()
            wanted_model = str(snapshot.get("model_path") or current_model)
            if wanted_model != current_model and os.path.exists(wanted_model):
                try:
                    detector.close()
                    detector = PoseDetector(
                        model_path=wanted_model,
                        num_poses=num_poses,
                        min_detection=env_num("MIN_POSE_DETECTION_CONFIDENCE", 0.5),
                        min_presence=env_num("MIN_POSE_PRESENCE_CONFIDENCE", 0.5),
                        min_tracking=env_num("MIN_TRACKING_CONFIDENCE", 0.5),
                    )
                    current_model = wanted_model
                    log_meta(status="connected", model_switched=wanted_model, camera_id=current_camera)
                except Exception as exc:  # noqa: BLE001
                    log_meta(error=f"model switch failed: {exc}", camera_id=current_camera)
            camera_id = snapshot["camera_id"]
            url = camera_urls.get(str(camera_id))
            if url is None:
                log_meta(status=f"no url for camera {camera_id}", camera_id=camera_id,
                         people=people, src_fps=src_fps, proc_fps=proc_fps,
                         inference_ms=inference_ms, error=error)
                time.sleep(2)
                continue

            if cap is not None and (url != current_url or not cap.isOpened()):
                cap.release()
                cap = None

            if cap is None:
                status = "connecting"
                log_meta(status=status, camera_id=camera_id)
                cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
                if not cap.isOpened():
                    cap.release()
                    cap = None
                    status = "connect failed, retrying"
                    log_meta(status=status, camera_id=camera_id, error=error)
                    time.sleep(3)
                    continue
                cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                current_url = url
                current_camera = camera_id
                src_n = 0
                src_t = time.monotonic()
                proc_n = 0
                proc_t = time.monotonic()
                last_proc = 0.0
                status = "connected"
                log_meta(status=status, camera_id=camera_id)

            ok, frame = cap.read()
            if not ok or frame is None:
                cap.release()
                cap = None
                status = "stream dropped, reconnecting"
                log_meta(status=status, camera_id=camera_id)
                time.sleep(2)
                continue

            now = time.monotonic()
            src_n += 1
            if now - src_t >= 1.0:
                src_fps = src_n / (now - src_t)
                src_t = now
                src_n = 0

            interval = 1.0 / max(0.1, float(snapshot["analysis_fps"]))
            threshold = interval
            if src_fps > 0:
                threshold = max(0.0, interval - 0.5 / src_fps)

            if now - last_proc >= threshold:
                last_proc = now
                width = int(snapshot["process_width"])
                height = int(snapshot["process_height"])
                t0 = time.monotonic()
                small = cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA)
                rgb = cv2.cvtColor(small, cv2.COLOR_BGR2RGB)
                result = detector.detect(rgb, int(now * 1000))
                inference_ms = (time.monotonic() - t0) * 1000

                out = small.copy()
                clean = small.copy()
                people = len(result.pose_landmarks) if result.pose_landmarks else 0
                zone_ids = zones_present(result.pose_landmarks, snapshot.get("zones") or [])
                hands_payload = []
                if hands_detector is not None:
                    try:
                        import mediapipe as mp

                        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
                        hand_result = hands_detector.detect_for_video(mp_image, int(now * 1000))
                        for hand in hand_result.hand_landmarks or []:
                            kp = []
                            for lm in hand:
                                kp.extend([int(lm.x * 1000), int(lm.y * 1000), int(lm.z * 1000)])
                            hands_payload.append({"kp": kp})
                    except Exception as exc:  # noqa: BLE001
                        log_meta(hands_error=str(exc))
                boxes = [
                    box
                    for box in (pose_bbox(landmarks) for landmarks in result.pose_landmarks or [])
                    if box is not None
                ]
                tracks = tracker.update(boxes, int(now * 1000))
                if result.pose_landmarks and snapshot["pose_overlay"]:
                    for landmarks in result.pose_landmarks:
                        draw_pose(out, landmarks, width, height,
                                  show_points=bool(snapshot["show_points"]))
                for track in tracks:
                    x1, y1, _, _ = track.bbox
                    cv2.putText(
                        out,
                        f"ID {track.key}",
                        (max(2, int(x1 * width)), max(14, int(y1 * height) - 4)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.45,
                        (0, 47, 167),
                        1,
                        cv2.LINE_AA,
                    )
                quality = int(snapshot["jpeg_quality"])
                poses = []
                for landmarks in result.pose_landmarks or []:
                    box = pose_bbox(landmarks)
                    tid = None
                    for track in tracks:
                        if box and all(abs(a - b) < 0.02 for a, b in zip(box, track.bbox)):
                            tid = track.key
                            break
                    kp = []
                    for lm in landmarks:
                        kp.extend([int(lm.x * 1000), int(lm.y * 1000), int(getattr(lm, "visibility", 0) * 1000)])
                    poses.append({"tid": tid, "kp": kp})
                review_w = max(320, int(snapshot.get("review_width") or width))
                review_h = max(180, int(snapshot.get("review_height") or height))
                review_q = int(snapshot.get("review_jpeg_quality") or 70)
                clean_review = cv2.resize(clean, (review_w, review_h), interpolation=cv2.INTER_AREA)
                ok_clean, clean_buf = cv2.imencode(".jpg", clean_review, [cv2.IMWRITE_JPEG_QUALITY, review_q])
                ok_burned, burned_buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, quality])
                if ok_clean:
                    fid += 1
                    emit_frame(
                        clean_buf.tobytes(),
                        {
                            "fid": fid,
                            "ts_ms": int(now * 1000),
                            "wall_ms": int(time.time() * 1000),
                            "w": review_w,
                            "h": review_h,
                            "poses": poses,
                            "hands": hands_payload,
                            "tracks": [track.as_dict() for track in tracks],
                            "zones": zone_ids,
                        },
                        burned_buf.tobytes() if ok_burned and snapshot["pose_overlay"] else None,
                    )

                proc_n += 1
                if now - proc_t >= 1.0:
                    proc_fps = proc_n / (now - proc_t)
                    proc_t = now
                    proc_n = 0

                rss_mb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
                rss_mb = rss_mb / (1024 * 1024) if sys.platform == "darwin" else rss_mb / 1024
                log_meta(
                    status=status,
                    camera_id=current_camera,
                    people=people,
                    src_fps=round(src_fps, 1),
                    proc_fps=round(proc_fps, 1),
                    inference_ms=round(inference_ms, 1),
                    rss_mb=round(rss_mb, 1),
                    zones=zone_ids,
                    tracks=len([t for t in tracks if t.confirmed]),
                    error=error,
                )
            else:
                time.sleep(0.01)
    finally:
        if cap is not None:
            cap.release()
        detector.close()
        if hands_detector is not None:
            hands_detector.close()
        log_meta(status="stopped", camera_id=current_camera, people=0,
                 src_fps=0.0, proc_fps=0.0, inference_ms=0.0)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
