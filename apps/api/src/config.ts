/** Конфигурация Engine (TypeScript): env + runtime-настройки. */
import { DEFAULTS, SETTING_RANGES } from "@edgevision/shared";

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

function envFloat(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

function envBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
}

export interface RuntimeSettings {
  analysisFps: number;
  streamJpegQuality: number;
  processWidth: number;
  processHeight: number;
  streamMaxFps: number;
  numPoses: number;
  minDetection: number;
  minPresence: number;
  minTracking: number;
  numHands: number;
  handsEnabled: boolean;
  handOverlay: boolean;
  objectsEnabled: boolean;
  objectMinScore: number;
  objectEveryN: number;
  handMinDetection: number;
  handMinPresence: number;
  handMinTracking: number;
  delegate: "CPU" | "GPU";
  eventDwellMs: number;
  eventDebounceMs: number;
  hysteresisIn: number;
  hysteresisOut: number;
  eventCooldownMs: number;
  eventMergeGapMs: number;
  videoRetentionDays: number;
  clipRetentionDays: number;
  poseOverlay: boolean;
  showPoints: boolean;
}

export class Config {
  readonly host = process.env.HOST ?? "127.0.0.1";
  readonly siteId = process.env.SITE_ID ?? "main";
  readonly port = envInt("PORT", 8000);
  readonly modelPath = process.env.MODEL_PATH ?? "models/pose_landmarker_lite.task";
  readonly numPoses = envInt("NUM_POSES", 2);
  readonly maxWorkerRssMb = envInt("WORKER_MAX_RSS_MB", 1500);
  readonly ringSeconds = Math.min(120, Math.max(30, envInt("RING_SECONDS", DEFAULTS.ring_seconds)));
  readonly ringMaxMb = Math.min(512, Math.max(32, envInt("RING_MAX_MB", DEFAULTS.ring_max_mb)));
  readonly ringTotalMb = Math.min(2048, Math.max(64, envInt("RING_TOTAL_MB", 256)));
  readonly minDetection = envFloat("MIN_POSE_DETECTION_CONFIDENCE", 0.5);
  readonly minPresence = envFloat("MIN_POSE_PRESENCE_CONFIDENCE", 0.5);
  readonly minTracking = envFloat("MIN_TRACKING_CONFIDENCE", 0.5);
  readonly saveLandmarks = envBool("SAVE_LANDMARKS", true);
  readonly landmarksFile = process.env.LANDMARKS_FILE ?? "data/landmarks/poses.jsonl";

  readonly cameraUrls: Record<number, string> = {
    1: process.env.CAMERA1_URL ?? "rtsp://127.0.0.1:8554/camera1",
    2: process.env.CAMERA2_URL ?? "rtsp://127.0.0.1:8554/camera2",
    3: process.env.CAMERA3_URL ?? "rtsp://127.0.0.1:8554/camera3",
  };

  settings: RuntimeSettings = {
    analysisFps: envFloat("ANALYSIS_FPS", DEFAULTS.analysis_fps),
    streamJpegQuality: envInt("STREAM_JPEG_QUALITY", DEFAULTS.stream_jpeg_quality),
    processWidth: envInt("PROCESS_WIDTH", DEFAULTS.process_width),
    processHeight: envInt("PROCESS_HEIGHT", DEFAULTS.process_height),
    streamMaxFps: envFloat("STREAM_MAX_FPS", DEFAULTS.stream_max_fps),
    numPoses: envInt("NUM_POSES", 2),
    minDetection: envFloat("MIN_POSE_DETECTION_CONFIDENCE", 0.5),
    minPresence: envFloat("MIN_POSE_PRESENCE_CONFIDENCE", 0.5),
    minTracking: envFloat("MIN_TRACKING_CONFIDENCE", 0.5),
    numHands: envInt("NUM_HANDS", 2),
    handsEnabled: envBool("HANDS_ENABLED", DEFAULTS.hands_enabled),
    handOverlay: envBool("HAND_OVERLAY", DEFAULTS.hand_overlay),
    objectsEnabled: envBool("OBJECTS_ENABLED", DEFAULTS.object_enabled),
    objectMinScore: envFloat("OBJECT_MIN_SCORE", DEFAULTS.object_min_score),
    objectEveryN: envInt("OBJECT_EVERY_N", DEFAULTS.object_every_n),
    handMinDetection: envFloat("HAND_MIN_DETECTION_CONFIDENCE", 0.5),
    handMinPresence: envFloat("HAND_MIN_PRESENCE_CONFIDENCE", 0.5),
    handMinTracking: envFloat("HAND_MIN_TRACKING_CONFIDENCE", 0.5),
    delegate: (process.env.MP_DELEGATE === "GPU" ? "GPU" : "CPU") as "CPU" | "GPU",
    eventDwellMs: envInt("EVENT_DWELL_MS", 60_000),
    eventDebounceMs: envInt("EVENT_DEBOUNCE_MS", 5_000),
    hysteresisIn: envInt("EVENT_HYSTERESIS_IN", 2),
    hysteresisOut: envInt("EVENT_HYSTERESIS_OUT", 4),
    eventCooldownMs: envInt("EVENT_COOLDOWN_MS", 0),
    eventMergeGapMs: envInt("EVENT_MERGE_GAP_MS", 0),
    videoRetentionDays: envInt("RETENTION_VIDEO_DAYS", DEFAULTS.retention_video_days),
    clipRetentionDays: envInt("RETENTION_CLIP_DAYS", DEFAULTS.retention_clip_days),
    poseOverlay: DEFAULTS.pose_overlay,
    showPoints: DEFAULTS.show_points,
  };

  applyPersisted(values: Record<string, string>): void {
    const set = (
      key: keyof RuntimeSettings,
      storageKey: string,
      cast: (v: string) => number | boolean,
    ) => {
      const raw = values[storageKey];
      if (raw === undefined) return;
      const parsed = cast(raw);
      if (typeof parsed === "number" && !Number.isFinite(parsed)) return;
      (this.settings[key] as number | boolean) = parsed;
    };
    const parseBool = (v: string) => ["1", "true", "yes", "on"].includes(v.toLowerCase());
    const clamp = (key: keyof typeof SETTING_RANGES, value: number) => {
      const { min, max } = SETTING_RANGES[key];
      return Math.min(max, Math.max(min, value));
    };
    if (values.analysis_fps !== undefined) {
      this.settings.analysisFps = clamp("analysis_fps", Number(values.analysis_fps));
    }
    if (values.stream_jpeg_quality !== undefined) {
      this.settings.streamJpegQuality = Math.round(
        clamp("stream_jpeg_quality", Number(values.stream_jpeg_quality)),
      );
    }
    if (values.process_width !== undefined) {
      this.settings.processWidth = Math.round(
        clamp("process_width", Number(values.process_width)),
      );
    }
    if (values.process_height !== undefined) {
      this.settings.processHeight = Math.round(
        clamp("process_height", Number(values.process_height)),
      );
    }
    if (values.stream_max_fps !== undefined) {
      this.settings.streamMaxFps = clamp("stream_max_fps", Number(values.stream_max_fps));
    }
    if (values.retention_video_days !== undefined) {
      this.settings.videoRetentionDays = Math.round(
        clamp("retention_video_days", Number(values.retention_video_days)),
      );
    }
    if (values.retention_clip_days !== undefined) {
      this.settings.clipRetentionDays = Math.round(
        clamp("retention_clip_days", Number(values.retention_clip_days)),
      );
    }
    if (values.num_poses !== undefined) this.settings.numPoses = Math.round(Number(values.num_poses));
    if (values.min_detection !== undefined) this.settings.minDetection = Number(values.min_detection);
    if (values.min_presence !== undefined) this.settings.minPresence = Number(values.min_presence);
    if (values.min_tracking !== undefined) this.settings.minTracking = Number(values.min_tracking);
    if (values.num_hands !== undefined) this.settings.numHands = Math.round(Number(values.num_hands));
    set("handsEnabled", "hands_enabled", parseBool);
    set("handOverlay", "hand_overlay", parseBool);
    set("objectsEnabled", "objects_enabled", parseBool);
    if (values.object_min_score !== undefined) {
      this.settings.objectMinScore = clamp("object_min_score", Number(values.object_min_score));
    }
    if (values.object_every_n !== undefined) {
      this.settings.objectEveryN = Math.round(clamp("object_every_n", Number(values.object_every_n)));
    }
    if (values.hand_min_detection !== undefined) this.settings.handMinDetection = Number(values.hand_min_detection);
    if (values.hand_min_presence !== undefined) this.settings.handMinPresence = Number(values.hand_min_presence);
    if (values.hand_min_tracking !== undefined) this.settings.handMinTracking = Number(values.hand_min_tracking);
    if (values.delegate === "GPU" || values.delegate === "CPU") this.settings.delegate = values.delegate;
    set("poseOverlay", "pose_overlay", parseBool);
    set("showPoints", "show_points", parseBool);
  }
}
