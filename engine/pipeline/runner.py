"""Фоновый цикл обработки: камера → кадры → поза → аннотация → JPEG/метрики."""
import json
import os
import threading
import time
from datetime import datetime, timezone

import cv2

from engine.sources.camera import Camera
from engine.pipeline.overlay import PoseDetector, draw_pose
from engine.telemetry import cpu_load, memory_mb

# Сколько ждать завершения фонового потока при остановке, секунд.
STOP_JOIN_TIMEOUT = 5.0


class VideoProcessor:
    """Потокобезопасный процессор. Один фоновый поток, один RTSP-источник."""

    def __init__(self, settings) -> None:
        self.settings = settings
        self.detector = PoseDetector(settings)
        self.camera: Camera | None = None
        self.camera_id = 1

        self.running = False
        self._thread: threading.Thread | None = None
        self._lock = threading.Lock()
        # Runtime-настройки (FPS, разрешение, качество JPEG) читаются из
        # фонового потока и меняются из API — нужен замок.
        self._settings_lock = threading.Lock()
        # Управляющие вызовы (start/stop/switch_camera) сериализуются между собой.
        # Захват камеры трогает ТОЛЬКО фоновый поток: освобождение cv2.VideoCapture
        # из другого потока во время read() приводит к SIGSEGV.
        self._ctl_lock = threading.Lock()
        # Камера, с которой реально читаются кадры (обновляется в фоновом потоке).
        self._active_camera_id = self.camera_id

        # разделяемое состояние (читается веб-слоем)
        self.latest_jpeg: bytes | None = None
        self.people_count = 0
        self.src_fps = 0.0
        self.proc_fps = 0.0
        self.inference_ms = 0.0
        self.camera_status = "stopped"
        self.model_status = "loaded"
        self.memory_mb = 0.0
        self.load = 0.0
        self.error = None

        # внутренние счётчики
        self._src_win_t = time.time()
        self._src_n = 0
        self._proc_win_t = time.time()
        self._proc_n = 0
        self._last_proc = 0.0

        os.makedirs(os.path.dirname(settings.landmarks_file), exist_ok=True)

    # ---- управление ---------------------------------------------------------

    def start(self, camera_id: int | None = None) -> None:
        with self._ctl_lock:
            if camera_id is not None:
                self.camera_id = camera_id
            if self._thread is not None and self._thread.is_alive():
                # поток уже работает — просто не даём ему завершиться
                self.running = True
                return
            self.running = True
            self.camera_status = "starting"
            self._thread = threading.Thread(
                target=self._loop, daemon=True, name="video-loop"
            )
            self._thread.start()

    def stop(self) -> None:
        with self._ctl_lock:
            thread = self._thread
            self.running = False
        if thread is not None and thread is not threading.current_thread():
            thread.join(timeout=STOP_JOIN_TIMEOUT)
        with self._ctl_lock:
            if thread is not None and thread.is_alive():
                # поток ещё внутри read(); освобождать захват снаружи нельзя
                self.camera_status = "stopping"
                return
            self._thread = None
        self.camera_status = "stopped"

    def switch_camera(self, camera_id: int) -> None:
        if camera_id not in self.settings.camera_urls:
            return
        # Только меняем желаемую камеру; переподключением занимается фоновый поток,
        # когда текущий read() вернётся.
        self.camera_id = camera_id

    def update_runtime_settings(self, **values) -> None:
        """Применяет настройки на лету: цикл читает их из self.settings.

        Перезапуск потока камеры не нужен — значения подхватываются на
        следующем кадре/итерации. Захват камеры не трогаем.
        """
        with self._settings_lock:
            for key, value in values.items():
                if hasattr(self.settings, key):
                    setattr(self.settings, key, value)

    def _analysis_interval(self) -> float:
        with self._settings_lock:
            fps = self.settings.analysis_fps
        return 1.0 / fps if fps > 0 else 0.5

    def _analysis_threshold(self) -> float:
        """Порог троттлинга с допуском на дрожание таймера источника.

        Жёсткое `>= interval` при FPS камеры, близком к целевому, отбрасывает
        каждый второй кадр (5 кадр/с вместо 10). Допуск в полкадра источника
        не даёт proc_fps падать вдвое; при target >= FPS камеры обрабатываются
        все кадры.
        """
        interval = self._analysis_interval()
        src = self.src_fps
        if src > 0:
            return max(0.0, interval - 0.5 / src)
        return interval

    def close(self) -> None:
        self.stop()
        if self._thread is not None and self._thread.is_alive():
            # поток всё ещё читает кадр — детектор не закрываем, иначе SIGSEGV
            print("video-loop не завершился, детектор не закрыт", flush=True)
            return
        self.detector.close()

    # ---- цикл ---------------------------------------------------------------

    def _loop(self) -> None:
        try:
            while self.running:
                interval = self._analysis_interval()
                url = self.settings.camera_urls.get(self.camera_id)
                if url is None:
                    self.camera_status = f"no url for camera {self.camera_id}"
                    time.sleep(2)
                    continue

                # Переключение камеры или потеря потока: закрываем захват здесь же,
                # в потоке-владельце, а не из веб-слоя.
                if self.camera is not None and (
                    self.camera.url != url or not self.camera.is_open
                ):
                    self.camera.release()
                    self.camera = None

                if self.camera is None:
                    self.camera_status = "connecting"
                    camera = Camera(url)
                    if not camera.open():
                        self.camera_status = "connect failed, retrying"
                        camera.release()
                        time.sleep(3)
                        continue
                    self.camera = camera
                    self._active_camera_id = self.camera_id
                    self.camera_status = "connected"
                    self._src_win_t = time.time()
                    self._src_n = 0
                    self._proc_win_t = time.time()
                    self._proc_n = 0
                    self._last_proc = 0.0

                ok, frame = self.camera.read()
                if not ok or frame is None:
                    self.camera_status = "stream dropped, reconnecting"
                    self.camera.release()
                    self.camera = None
                    time.sleep(2)
                    continue

                now = time.time()
                self._src_n += 1
                if now - self._src_win_t >= 1.0:
                    self.src_fps = self._src_n / (now - self._src_win_t)
                    self._src_win_t = now
                    self._src_n = 0

                # троттлинг инференса до analysis_fps (с допуском на дрожание)
                if now - self._last_proc >= self._analysis_threshold():
                    try:
                        self._process(frame, interval)
                        self._last_proc = now
                        self._proc_n += 1
                        if now - self._proc_win_t >= 1.0:
                            self.proc_fps = self._proc_n / (now - self._proc_win_t)
                            self._proc_win_t = now
                            self._proc_n = 0
                        self.memory_mb = memory_mb()
                        self.load = cpu_load()
                        self.error = None
                    except Exception as exc:  # не роняем цикл
                        self.error = str(exc)
                        self.model_status = f"error: {exc}"
                else:
                    time.sleep(0.05)
        finally:
            if self.camera is not None:
                self.camera.release()
                self.camera = None
            self.camera_status = "stopped"

    def _process(self, frame, interval: float) -> None:
        with self._settings_lock:
            w = self.settings.process_width
            h = self.settings.process_height
            jpeg_quality = self.settings.stream_jpeg_quality
            pose_overlay = self.settings.pose_overlay
            show_points = self.settings.show_points
        t0 = time.time()
        small = cv2.resize(frame, (w, h), interpolation=cv2.INTER_AREA)
        rgb = cv2.cvtColor(small, cv2.COLOR_BGR2RGB)
        result = self.detector.detect(rgb, int(interval * 1000))
        self.inference_ms = (time.time() - t0) * 1000

        out = small.copy()
        count = 0
        if result.pose_landmarks:
            count = len(result.pose_landmarks)
            if pose_overlay:
                for lm in result.pose_landmarks:
                    draw_pose(out, lm, w, h, show_points=show_points)
            if self.settings.save_landmarks:
                self._save_landmarks(result, count)
        self.people_count = count

        ok, buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, jpeg_quality])
        if ok:
            with self._lock:
                self.latest_jpeg = buf.tobytes()

    def _save_landmarks(self, result, count: int) -> None:
        """Экспериментальные координаты в JSONL. person_id пока НЕ присваивается
        (нет надёжного трекера) — это не идентификация сотрудника."""
        for lm_list in result.pose_landmarks:
            record = {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "camera_id": self._active_camera_id,
                "person_id": None,
                "landmarks": [
                    {"x": round(p.x, 4), "y": round(p.y, 4), "z": round(p.z, 4),
                     "visibility": round(p.visibility, 4)}
                    for p in lm_list
                ],
                "num_people": count,
                "inference_ms": round(self.inference_ms, 1),
            }
            try:
                with open(self.settings.landmarks_file, "a", encoding="utf-8") as f:
                    f.write(json.dumps(record, ensure_ascii=False) + "\n")
            except OSError:
                pass

    # ---- доступ для веб-слоя -------------------------------------------------

    def get_status(self) -> dict:
        return {
            "camera_id": self.camera_id,
            "camera_status": self.camera_status,
            "model_status": self.model_status,
            "running": self.running,
            "people": self.people_count,
            "src_fps": round(self.src_fps, 1),
            "proc_fps": round(self.proc_fps, 1),
            "inference_ms": round(self.inference_ms, 1),
            "memory_mb": round(self.memory_mb, 1),
            "load": round(self.load, 2),
            "pose_overlay": self.settings.pose_overlay,
            "show_points": self.settings.show_points,
            "error": self.error,
        }

    def get_jpeg(self) -> bytes | None:
        with self._lock:
            return self.latest_jpeg
