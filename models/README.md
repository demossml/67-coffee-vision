# MediaPipe models for EdgeVision Studio

Place official MediaPipe Tasks models here:

| File | Purpose | Required |
|------|---------|----------|
| `pose_landmarker_lite.task` | Pose (33 landmarks) | Yes |
| `hand_landmarker.task` | Hands | Recommended |
| `face_landmarker.task` | Face landmarks | Optional |

Download links (Google):
- Pose Lite: https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task
- Hand: https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
- Face: https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task

`scripts/setup.sh` downloads the required ones automatically when missing.
