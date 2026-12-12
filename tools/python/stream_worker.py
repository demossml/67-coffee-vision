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
import subprocess
import sys
import threading
import time

# go2rtc отдаёт RTP по UDP, но в этой сети UDP-путь до RTSP-сервера
# периодически «зависает» (read udp i/o timeout). TCP стабильнее.
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")

import cv2

from pose import PoseDetector, HandDetector, FaceDetector, draw_pose, draw_hand, draw_face, pose_bbox
from objects import ObjectDetector
from protocol import zones_present
from protocol import Commands, encode_frame_v2, env_num, read_stdin
from tracker import IouTracker


def log_meta(**fields) -> None:
    try:
        print("#META#" + json.dumps(fields, ensure_ascii=False), file=sys.stderr, flush=True)
    except (BrokenPipeError, OSError):
        pass




def emit_frame(jpeg: bytes, header: dict | None = None, burned: bytes | None = None) -> None:
    try:
        sys.stdout.buffer.write(encode_frame_v2(jpeg, header or {}, burned) if header else encode_frame(jpeg))
        sys.stdout.buffer.flush()
    except (BrokenPipeError, OSError):
        pass


def current_rss_mb() -> float:
    """Текущий RSS, не пик (ru_maxrss не уменьшается и вызывает ложные рестарты)."""
    try:
        if sys.platform == "linux":
            with open("/proc/self/statm", "r", encoding="ascii") as fh:
                pages = int(fh.read().split()[1])
            return pages * os.sysconf("SC_PAGE_SIZE") / (1024 * 1024)
        out = subprocess.check_output(
            ["ps", "-o", "rss=", "-p", str(os.getpid())],
            text=True,
            timeout=2,
        ).strip()
        return float(out) / 1024.0
    except Exception:
        value = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return value / (1024 * 1024) if sys.platform == "darwin" else value / 1024


def main() -> None:
    commands = Commands()
    tracker = IouTracker()
    fid = 0
    proc_frame = 0
    objects_every = max(1, env_num("OBJECT_EVERY_N", 5, int))
    last_objects = []
    objects_detector = None
    object_path = os.environ.get("OBJECT_MODEL_PATH", "models/efficientdet_lite0.tflite")
    if os.environ.get("OBJECTS_ENABLED", "0") == "1" and os.path.exists(object_path):
        try:
            objects_detector = ObjectDetector(
                model_path=object_path,
                max_results=env_num("OBJECT_MAX_RESULTS", 10, int),
                min_score=env_num("OBJECT_MIN_SCORE", 0.3),
                delegate=os.environ.get("MP_DELEGATE", "CPU"),
            )
            log_meta(objects="loaded", objects_model=object_path)
        except Exception as exc:  # noqa: BLE001
            log_meta(objects_error=str(exc))
    hands_detector = None
    hand_path = os.environ.get("HAND_MODEL_PATH", "models/hand_landmarker.task")
    if os.environ.get("HANDS_ENABLED", "0") == "1" and os.path.exists(hand_path):
        try:
            hands_detector = HandDetector(
                model_path=hand_path,
                num_hands=env_num("NUM_HANDS", 2, int),
                min_detection=env_num("HAND_MIN_DETECTION_CONFIDENCE", 0.5),
                min_presence=env_num("HAND_MIN_PRESENCE_CONFIDENCE", 0.5),
                min_tracking=env_num("HAND_MIN_TRACKING_CONFIDENCE", 0.5),
                delegate=os.environ.get("MP_DELEGATE", "CPU"),
            )
            log_meta(hands="loaded", hands_delegate=hands_detector.delegate)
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
                        min_detection=env_num("MIN_DETECTION", 0.5),
                        min_presence=env_num("MIN_PRESENCE", 0.5),
                        min_tracking=env_num("MIN_TRACKING", 0.5),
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
                objects_payload = last_objects
                if objects_detector is not None and proc_frame % objects_every == 0:
                    try:
                        objects_payload = objects_detector.detect(rgb, int(now * 1000))
                        last_objects = objects_payload
                    except Exception as exc:  # noqa: BLE001
                        log_meta(objects_error=str(exc))
                hands_payload = []
                if hands_detector is not None:
                    try:
                        hand_result = hands_detector.detect(rgb, int(now * 1000))
                        for hand in hand_result.hand_landmarks or []:
                            if snapshot.get("hand_overlay", True):
                                draw_hand(out, hand, width, height)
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
                for obj in objects_payload:
                    x, y, w, h = obj.get("bbox") or [0, 0, 0, 0]
                    x1, y1 = int(x * width), int(y * height)
                    x2, y2 = int((x + w) * width), int((y + h) * height)
                    cv2.rectangle(out, (x1, y1), (x2, y2), (0, 200, 255), 1)
                    cv2.putText(
                        out,
                        f"{obj.get('label')} {float(obj.get('score') or 0):.2f}",
                        (x1, max(12, y1 - 4)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.4,
                        (0, 200, 255),
                        1,
                        cv2.LINE_AA,
                    )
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
                            "objects": objects_payload,
                            "detectors": {
                                "pose_count": people,
                                "hand_count": len(hands_payload),
                                "object_count": len(objects_payload),
                            },
                            "tracks": [track.as_dict() for track in tracks],
                            "zones": zone_ids,
                        },
                        burned_buf.tobytes() if ok_burned and snapshot["pose_overlay"] else None,
                    )

                proc_frame += 1
                proc_n += 1
                if now - proc_t >= 1.0:
                    proc_fps = proc_n / (now - proc_t)
                    proc_t = now
                    proc_n = 0

                rss_mb = current_rss_mb()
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
        if objects_detector is not None:
            objects_detector.close()
        log_meta(status="stopped", camera_id=current_camera, people=0,
                 src_fps=0.0, proc_fps=0.0, inference_ms=0.0)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
