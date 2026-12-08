"""Захват кадров из RTSP через OpenCV (go2rtc)."""
import cv2


class Camera:
    """Оборачивает cv2.VideoCapture для RTSP-потока."""

    def __init__(self, url: str) -> None:
        self.url = url
        self._cap = None

    def open(self) -> bool:
        self._cap = cv2.VideoCapture(self.url, cv2.CAP_FFMPEG)
        if not self._cap.isOpened():
            self._cap.release()
            self._cap = None
            return False
        # минимальный буфер, чтобы не копить задержку
        self._cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        return True

    def read(self):
        if self._cap is None:
            return False, None
        return self._cap.read()

    def release(self) -> None:
        if self._cap is not None:
            self._cap.release()
            self._cap = None

    @property
    def is_open(self) -> bool:
        return self._cap is not None and self._cap.isOpened()
