import json
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from protocol import (Commands, decode_frame, decode_frame_v2, encode_frame, encode_frame_v2, point_in_polygon, read_stdin, zones_present)


def test_encode_frame_prefixes_length():
    payload = b"\xff\xd8jpeg\xff\xd9"
    frame = encode_frame(payload)
    assert len(frame) == len(payload) + 4
    assert struct.unpack(">I", frame[:4])[0] == len(payload)
    assert frame[4:] == payload


def test_commands_apply_changes():
    cmds = Commands()
    cmds.apply({"analysis_fps": 12, "process_width": 960, "jpeg_quality": 90})
    snap = cmds.snapshot()
    assert snap["analysis_fps"] == 12
    assert snap["process_width"] == 960
    assert snap["jpeg_quality"] == 90


def test_commands_stop():
    cmds = Commands()
    assert cmds.stopped() is False
    cmds.apply({"stop": True})
    assert cmds.stopped() is True


def test_read_stdin_ignores_garbage():
    cmds = Commands()
    lines = ["not json\n", json.dumps({"analysis_fps": 9}) + "\n"]
    read_stdin(cmds, lines)
    assert cmds.get("analysis_fps") == 9


def test_point_in_polygon():
    square = [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5], [0.1, 0.5]]
    assert point_in_polygon(0.3, 0.3, square)
    assert not point_in_polygon(0.7, 0.7, square)
    assert not point_in_polygon(0.3, 0.3, [[0, 0], [1, 0]])


def test_zones_present_uses_hip_midpoint():
    class P:
        def __init__(self, x, y, visibility=0.9):
            self.x, self.y, self.visibility = x, y, visibility

    landmarks = [P(0, 0, 0.0) for _ in range(33)]
    landmarks[23] = P(0.3, 0.6)
    landmarks[24] = P(0.4, 0.6)
    zone = {"id": "z1", "polygon": [[0.2, 0.5], [0.5, 0.5], [0.5, 0.8], [0.2, 0.8]]}
    assert zones_present([landmarks], [zone]) == ["z1"]
    assert zones_present([landmarks], [{"id": "z2", "polygon": [[0.7, 0.7], [0.9, 0.7], [0.9, 0.9]]}]) == []


def test_encode_frame_v2_roundtrip():
    header = {"ts_ms": 123, "tracks": [{"id": "t1", "bbox": [0.1, 0.2, 0.3, 0.4]}]}
    frame = encode_frame(b"\xff\xd8jpeg\xff\xd9", header)
    assert struct.unpack(">I", frame[:4])[0] == len(frame) - 4
    decoded_header, jpeg = decode_frame(frame[4:])
    assert decoded_header == header
    assert jpeg == b"\xff\xd8jpeg\xff\xd9"


def test_decode_frame_v1_fallback():
    jpeg = b"\xff\xd8old\xff\xd9"
    header, payload = decode_frame(encode_frame(jpeg)[4:])
    assert header is None
    assert payload == jpeg


def test_encode_frame_v2_clean_and_burned():
    header = {"fid": 7, "ts_ms": 1, "wall_ms": 2, "w": 960, "h": 540,
              "poses": [{"tid": "t1", "kp": [0, 0, 900]}], "tracks": [], "zones": []}
    frame = encode_frame_v2(b"CLEAN", header, b"BURNED")
    total = struct.unpack(">I", frame[:4])[0]
    decoded, clean, burned = decode_frame_v2(frame[4:])
    assert total == len(frame) - 4
    assert decoded["v"] == 2 and decoded["sizes"] == {"clean": 5, "burned": 6}
    assert clean == b"CLEAN" and burned == b"BURNED"


def test_decode_frame_v2_falls_back_to_v1():
    header, clean, burned = decode_frame_v2(encode_frame(b"OLD")[4:])
    assert header is None and clean == b"OLD" and burned is None
