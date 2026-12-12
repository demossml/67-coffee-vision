/** Клиент API v1 — локальный режим */

export type SystemStatus = {
  camera_status: string;
  model_status: string;
  running: boolean;
  people: number;
  src_fps: number;
  proc_fps: number;
  inference_ms: number;
  memory_mb: number;
  load: number;
  host: string;
  port: number;
  pose_overlay: boolean;
  show_points: boolean;
  error?: string | null;
};

export type Source = {
  id: number;
  name: string;
  kind: string;
  enabled: boolean;
  status: string;
  running?: boolean;
  uri_ref: string;
  configured?: boolean;
  last_frame_at?: number | null;
  frame_age_ms?: number | null;
  reconnect_count?: number;
  error?: string | null;
};

export type Zone = {
  id: string;
  camera_id: number;
  name: string;
  purpose?: string | null;
  audio_trigger?: number | boolean;
  polygon_json: string;
  version?: number;
};

export type ActionClass = {
  id: string;
  key: string;
  name_ru: string;
  color: string;
  parent_id?: string | null;
  sort: number;
  archived: boolean;
};

export type Video = {
  id: string;
  filename: string;
  path_key: string;
  duration_ms?: number | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  size_bytes?: number | null;
  status: string;
  synthetic?: number | boolean;
  camera_id?: number | null;
  imported_at: string;
  error?: string | null;
};

export type Annotation = {
  id: string;
  video_id: string;
  class_id: string;
  start_ms: number;
  end_ms: number;
  track_id?: string | null;
  source: string;
  status: string;
  confidence?: number | null;
  created_at: string;
};

export type Dataset = {
  id: string;
  name: string;
  task: string;
  created_at: string;
  stats_json?: string | null;
};

export type Experiment = {
  id: string;
  dataset_id?: string | null;
  algorithm?: string | null;
  status: string;
  metrics_json?: string | null;
  result_model_id?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
};

export type Job = {
  id: string;
  kind: string;
  status: string;
  progress: number;
  message?: string | null;
};

export type RuntimeSettings = {
  analysis_fps: number;
  process_width: number;
  process_height: number;
  stream_jpeg_quality: number;
  stream_max_fps: number;
  retention_video_days: number;
  retention_clip_days: number;
  num_poses: number;
  min_detection: number;
  min_presence: number;
  min_tracking: number;
  num_hands: number;
  hands_enabled: boolean;
  hand_overlay: boolean;
  objects_enabled: boolean;
  object_min_score: number;
  object_every_n: number;
  hand_min_detection: number;
  hand_min_presence: number;
  hand_min_tracking: number;
  delegate: "CPU" | "GPU";
  event_dwell_ms: number;
  event_debounce_ms: number;
  hysteresis_in: number;
  hysteresis_out: number;
  event_cooldown_ms: number;
  event_merge_gap_ms: number;
  pose_overlay: boolean;
  show_points: boolean;
  limits: {
    analysis_fps: [number, number];
    process_width: [number, number];
    process_height: [number, number];
    stream_jpeg_quality: [number, number];
    stream_max_fps: [number, number];
  };
};

export type RuntimeSettingsPatch = Partial<{
  analysis_fps: number;
  process_width: number;
  process_height: number;
  stream_jpeg_quality: number;
  stream_max_fps: number;
  retention_video_days: number;
  retention_clip_days: number;
  num_poses: number;
  min_detection: number;
  min_presence: number;
  min_tracking: number;
  num_hands: number;
  hands_enabled: boolean;
  hand_overlay: boolean;
  objects_enabled: boolean;
  object_min_score: number;
  object_every_n: number;
  hand_min_detection: number;
  hand_min_presence: number;
  hand_min_tracking: number;
  delegate: "CPU" | "GPU";
  event_dwell_ms: number;
  event_debounce_ms: number;
  hysteresis_in: number;
  hysteresis_out: number;
  event_cooldown_ms: number;
  event_merge_gap_ms: number;
  pose_overlay: boolean;
  show_points: boolean;
}>;


export type EventRow = {
  id: string;
  type: string;
  status: "detected" | "uncertain" | "confirmed" | "rejected" | string;
  camera_id?: number | null;
  video_id?: string | null;
  start_ms?: number | null;
  ts_utc?: string | null;
  duration_ms?: number | null;
  confidence?: number | null;
  model_id?: string | null;
  model_version?: string | null;
  payload_json?: string | null;
};

export type ReconciliationRow = {
  id: string;
  receipt_id: string;
  event_id?: string | null;
  status: "matched" | "uncertain" | "unmatched" | "confirmed" | "rejected" | string;
  band: string;
  reason?: string | null;
  external_id?: string | null;
  receipt_ts?: string | null;
  total?: number | null;
  currency?: string | null;
  event_type?: string | null;
  event_ts?: string | null;
};

export type ShiftRow = {
  id: string;
  started_at: string;
  ended_at?: string | null;
  note?: string | null;
  source?: string;
};

export type AlertRow = {
  id: string;
  kind: string;
  severity: string;
  message: string;
  status: string;
  created_at: string;
  acked_at?: string | null;
};

export type ReceiptRow = {
  id: string;
  external_id: string;
  ts_utc: string;
  total: number;
  currency: string;
  source: string;
  imported_at: string;
};

export type ClipRow = {
  id: string;
  event_id?: string | null;
  video_id: string;
  start_ms: number;
  end_ms: number;
  created_at: string;
};

export type AssistantMetric = { label: string; value: string | number };

export type AssistantEvidence = {
  kind: string;
  id: string;
  label: string;
  video_id?: string;
  start_ms?: number;
  end_ms?: number;
};

export type AssistantAnswer = {
  intent: string;
  answer: string;
  period: { from: string; to: string; label: string };
  metrics: AssistantMetric[];
  evidence: AssistantEvidence[];
  confidence: "high" | "medium" | "low";
  limitations: string[];
};

let apiBase = "";

export async function loadConfig(): Promise<void> {
  try {
    const r = await fetch("/config.json");
    if (r.ok) {
      const j = await r.json();
      if (typeof j.apiBase === "string") apiBase = j.apiBase.replace(/\/$/, "");
    }
  } catch {
    /* same-origin */
  }
}

export type AssetRow = {
  id: string;
  name: string;
  sku?: string | null;
  kind: string;
  unit: string;
  critical: number | boolean;
  detector_label?: string | null;
  created_at: string;
};

export type ObjectEventRow = {
  id: string;
  camera_id: number;
  zone_id?: string | null;
  object_track_id?: string | null;
  catalog_id?: string | null;
  label?: string | null;
  type: string;
  ts_ms: number;
  confidence?: number | null;
  status: string;
  fid?: number | null;
  evidence_key?: string | null;
  created_at: string;
};

export type ActivityRow = {
  id: string;
  camera_id: number;
  type: string;
  zone_id?: string | null;
  started_ms: number;
  ended_ms?: number | null;
  duration_ms?: number | null;
  confidence?: number | null;
  status: string;
  created_at: string;
};

export type AudioSessionRow = {
  id: string;
  source_id: string;
  camera_id?: number | null;
  zone_id?: string | null;
  t0_wall_ms: number;
  t1_wall_ms?: number | null;
  wav_key?: string | null;
  duration_ms?: number | null;
  bytes?: number | null;
  status: string;
  created_at: string;
};

export type TranscriptSegmentRow = {
  id: string;
  transcript_id: string;
  start_ms: number;
  end_ms: number;
  text: string;
  speaker?: string | null;
  confidence?: number | null;
};

export type DialogueRow = {
  id: string;
  session_id: string;
  summary: string;
  metrics_json?: string | null;
  evidence_json?: string | null;
  created_at: string;
};

export type LiveObjectAnnotationRow = {
  id: string;
  camera_id: number;
  fid: number;
  wall_ms: number;
  ts_ms?: number | null;
  bbox: [number, number, number, number];
  class_id: string;
  catalog_id?: string | null;
  track_id?: string | null;
  note?: string | null;
  status: string;
  frame_key?: string | null;
  capture_id?: string | null;
  created_at: string;
};

export type LiveActionAnnotationRow = {
  id: string;
  camera_id: number;
  start_wall_ms: number;
  end_wall_ms: number;
  start_fid?: number | null;
  end_fid?: number | null;
  action_class_id: string;
  object_annotation_id?: string | null;
  note?: string | null;
  status: string;
  capture_id?: string | null;
  created_at: string;
};

export type CameraLogRow = {
  id: string;
  at: string;
  source_id?: number | null;
  level: "debug" | "info" | "warn" | "error" | string;
  event: string;
  message: string;
  meta_json?: string | null;
};

export type ProjectRow = {
  id: string;
  name: string;
  settings_json?: string | null;
  created_at: string;
  updated_at: string;
};

export type TimelineTrackRow = {
  id: string;
  project_id: string;
  kind: string;
  name: string;
  sort: number;
};

export type TimelineItemRow = {
  id: string;
  track_id: string;
  source_kind: string;
  source_id: string;
  in_ms: number;
  out_ms?: number | null;
  start_ms: number;
  text?: string | null;
};

export type RenderRow = {
  id: string;
  project_id: string;
  status: string;
  path_key?: string | null;
  sha256?: string | null;
  duration_ms?: number | null;
  error?: string | null;
  created_at: string;
};

export type ObjectAnnotationRow = {
  id: string;
  video_id: string;
  frame_ms: number;
  class_id: string;
  bbox_json: string;
  status: string;
  created_at: string;
};

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${apiBase}${path}`, {
    headers: { Accept: "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!r.ok) {
    let msg = r.statusText;
    try {
      const j = await r.json();
      msg = j?.error?.message || j?.detail || msg;
      if (typeof msg === "object") msg = JSON.stringify(msg);
    } catch {
      /* ignore */
    }
    throw new Error(String(msg) || `HTTP ${r.status}`);
  }
  return r.json() as Promise<T>;
}

export const api = {
  login: (pin: string) =>
    req<{ ok: boolean; role: string }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ pin }),
    }),
  health: () =>
    req<{ status: string; version: string; product: string }>("/api/v1/health"),
  system: () => req<SystemStatus>("/api/v1/system"),
  sources: () => req<Source[]>("/api/v1/sources"),
  startSource: (id: number) =>
    req<{ ok: boolean }>(`/api/v1/sources/${id}/start`, { method: "POST" }),
  focusSource: (id: number) =>
    req<{ ok: boolean; source_id: number; profile: string }>(`/api/v1/sources/${id}/focus`, { method: "POST" }),
  stopSource: (id: number) =>
    req<{ ok: boolean }>(`/api/v1/sources/${id}/stop`, { method: "POST" }),
  restartSource: (id: number) =>
    req<{ ok: boolean }>(`/api/v1/sources/${id}/restart`, { method: "POST" }),
  createSource: (body: { name: string; url_ref: string }) =>
    req<Source>("/api/v1/sources", { method: "POST", body: JSON.stringify(body) }),
  patchSource: (id: number, body: { name?: string; enabled?: boolean }) =>
    req<Source>(`/api/v1/sources/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteSource: (id: number) => req<{ ok: boolean }>(`/api/v1/sources/${id}`, { method: "DELETE" }),
  classes: () => req<ActionClass[]>("/api/v1/classes"),
  models: () => req<{ items: any[]; total: number }>("/api/v1/models"),
  vlmModels: () =>
    req<{
      items: {
        ok?: boolean;
        installed?: boolean;
        provider?: string;
        model?: string;
        version?: string;
        cache_dir?: string;
        cache_mb?: number;
        weights?: string[];
        capabilities?: string[];
        enabled?: boolean;
        observations?: number;
        last_at?: number | null;
        last_inference_ms?: number | null;
        error?: string;
      }[];
      total: number;
    }>("/api/v1/vlm-models"),
  cameraLogs: (params: { source_id?: number; level?: string; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.source_id !== undefined) q.set("source_id", String(params.source_id));
    if (params.level) q.set("level", params.level);
    if (params.limit) q.set("limit", String(params.limit));
    return req<{ items: CameraLogRow[]; total: number }>(`/api/v1/logs/cameras?${q.toString()}`);
  },
  projects: () => req<{ items: ProjectRow[]; total: number }>("/api/v1/projects"),
  createProject: (body: { name: string; settings?: Record<string, unknown> }) =>
    req<ProjectRow>("/api/v1/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  project: (id: string) =>
    req<ProjectRow & { tracks: TimelineTrackRow[]; items: TimelineItemRow[]; renders: RenderRow[] }>(
      `/api/v1/projects/${id}`,
    ),
  createTrack: (projectId: string, body: { name: string; kind?: string; sort?: number }) =>
    req<TimelineTrackRow>(`/api/v1/projects/${projectId}/tracks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  createTimelineItem: (
    projectId: string,
    body: {
      track_id: string;
      source_kind: "video" | "clip" | "capture";
      source_id: string;
      in_ms?: number;
      out_ms?: number | null;
      start_ms?: number;
      sort?: number;
    },
  ) =>
    req<TimelineItemRow>(`/api/v1/projects/${projectId}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  deleteTimelineItem: (projectId: string, itemId: string) =>
    req<{ ok: boolean }>(`/api/v1/projects/${projectId}/items/${itemId}`, { method: "DELETE" }),
  renderProject: (projectId: string) =>
    req<{ render: RenderRow; job: unknown }>(`/api/v1/projects/${projectId}/render`, { method: "POST" }),
  renderFileUrl: (id: string) => `${apiBase}/api/v1/renders/${id}/file`,
  audioStatus: () =>
    req<{ enabled: boolean; running: boolean; active_session_id: string | null; error: string | null }>(
      "/api/v1/audio/status",
    ),
  audioSessions: () => req<{ items: AudioSessionRow[]; total: number }>("/api/v1/audio/sessions"),
  triggerAudio: (cameraId = 1, zoneId?: string) =>
    req<{ ok: boolean; session_id: string }>("/api/v1/audio/trigger", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ camera_id: cameraId, zone_id: zoneId }),
    }),
  transcribeAudio: (sessionId: string) =>
    req<unknown>(`/api/v1/audio/sessions/${sessionId}/transcribe`, { method: "POST" }),
  transcript: (sessionId: string) =>
    req<{
      transcript: { id: string; text: string; language?: string | null; model?: string | null } | null;
      segments: TranscriptSegmentRow[];
      dialogue: DialogueRow | null;
    }>(`/api/v1/transcripts?session_id=${encodeURIComponent(sessionId)}`),
  dialogues: () => req<{ items: DialogueRow[] }>("/api/v1/dialogues"),
  assets: () => req<{ items: AssetRow[]; total: number }>("/api/v1/assets"),
  createAsset: (body: {
    name: string;
    sku?: string;
    kind?: string;
    unit?: string;
    critical?: boolean;
    detector_label?: string;
  }) =>
    req<AssetRow>("/api/v1/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  assetEvents: (params: { camera_id?: number; catalog_id?: string; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.camera_id !== undefined) q.set("camera_id", String(params.camera_id));
    if (params.catalog_id) q.set("catalog_id", params.catalog_id);
    if (params.limit) q.set("limit", String(params.limit));
    return req<{ items: ObjectEventRow[] }>(`/api/v1/assets/events?${q.toString()}`);
  },
  assetHistory: (id: string) =>
    req<{ asset: AssetRow; items: ObjectEventRow[] }>(`/api/v1/assets/${id}/history`),
  activities: (params: { camera_id?: number; type?: string; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.camera_id !== undefined) q.set("camera_id", String(params.camera_id));
    if (params.type) q.set("type", params.type);
    if (params.limit) q.set("limit", String(params.limit));
    return req<{ items: ActivityRow[] }>(`/api/v1/activities?${q.toString()}`);
  },
  objectAnnotations: (videoId: string) =>
    req<{ items: ObjectAnnotationRow[]; total: number }>(`/api/v1/videos/${videoId}/object-annotations`),
  createObjectAnnotation: (
    videoId: string,
    body: { class_id: string; frame_ms: number; bbox: [number, number, number, number]; source?: string },
  ) =>
    req<ObjectAnnotationRow>(`/api/v1/videos/${videoId}/object-annotations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  videos: () => req<{ items: Video[]; total: number }>("/api/v1/videos"),
  getVideo: (id: string) => req<Video>(`/api/v1/videos/${id}`),
  uploadVideo: async (file: File, cameraId?: number) => {
    const fd = new FormData();
    fd.append("file", file);
    const q = cameraId != null ? `?camera_id=${cameraId}` : "";
    const r = await fetch(`${apiBase}/api/v1/videos${q}`, { method: "POST", body: fd });
    if (!r.ok) throw new Error(await r.text());
    return r.json() as Promise<Video>;
  },
  analyzeVideo: (id: string) =>
    req<{ job: Job }>(`/api/v1/videos/${id}/analyze`, { method: "POST" }),
  deleteVideo: (id: string) =>
    req<{ ok: boolean }>(`/api/v1/videos/${id}`, { method: "DELETE" }),
  videoFileUrl: (id: string) => `${apiBase}/api/v1/videos/${id}/file`,
  videoThumbUrl: (id: string) => `${apiBase}/api/v1/videos/${id}/thumbnail`,
  poses: (id: string) =>
    req<{ items: any[]; total: number }>(`/api/v1/videos/${id}/poses`),
  annotations: (videoId: string) =>
    req<{ items: Annotation[]; total: number }>(`/api/v1/videos/${videoId}/annotations`),
  createAnnotation: (videoId: string, body: Omit<Annotation, "id" | "created_at"> & { class_id: string }) =>
    req<Annotation>(`/api/v1/videos/${videoId}/annotations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  deleteAnnotation: (id: string) =>
    req<{ ok: boolean }>(`/api/v1/annotations/${id}`, { method: "DELETE" }),
  datasets: () => req<{ items: Dataset[]; total: number }>("/api/v1/datasets"),
  createDataset: (body: { name: string; annotation_ids?: string[]; val_ratio?: number }) =>
    req<Dataset>("/api/v1/datasets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getDataset: (id: string) => req<Dataset & { items: any[] }>(`/api/v1/datasets/${id}`),
  experiments: () => req<{ items: Experiment[]; total: number }>("/api/v1/experiments"),
  datasetCoverage: (id: string) =>
    req<{
      dataset_id: string;
      total: number;
      coverage: { counts: Record<string, number>; missing: string[]; imbalance: number | null };
      by_split: { train: number; val: number };
    }>(`/api/v1/datasets/${id}/coverage`),
  activeLearning: (limit = 50) =>
    req<{
      items: {
        kind: "event" | "annotation";
        id: string;
        label: string;
        ts_utc?: string | null;
        status?: string;
        video_id?: string | null;
        start_ms?: number | null;
        end_ms?: number | null;
      }[];
      total: number;
    }>(`/api/v1/active-learning?limit=${limit}`),
  createExperiment: (body: { dataset_id: string; algorithm?: string }) =>
    req<{ experiment: Experiment; job: Job }>("/api/v1/experiments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getExperiment: (id: string) => req<Experiment>(`/api/v1/experiments/${id}`),
  analytics: () =>
    req<{ videos: number; annotations: number; events: number; message?: string }>(
      "/api/v1/analytics/summary"
    ),
  jobs: () => req<{ items: Job[]; total: number }>("/api/v1/jobs"),
  zones: (cameraId?: number) =>
    req<{ items: Zone[]; total: number }>(
      cameraId != null ? `/api/v1/zones?camera_id=${cameraId}` : "/api/v1/zones"
    ),
  retention: (dryRun: boolean) =>
    req<{
      dry_run: boolean;
      candidates: { videos: number; clips: number };
      deleted: { videos: string[]; clips: string[] };
      skipped: { id: string; reason: string }[];
      policy: { video_days: number; clip_days: number };
    }>("/api/v1/maintenance/retention", { method: "POST", body: JSON.stringify({ dry_run: dryRun }) }),
  patchSettings: (body: RuntimeSettingsPatch) =>
    req<RuntimeSettings>("/api/v1/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  settings: () => req<RuntimeSettings>("/api/v1/settings"),
  streamUrl: (sourceId: number) => `${apiBase}/api/v1/sources/${sourceId}/stream`,
  bufferFrameUrl: (sourceId: number, fid: number) =>
    `${apiBase}/api/v1/sources/${sourceId}/buffer/frame/${fid}`,
  interactionHistory: (sourceId: number, limit = 50) =>
    req<{
      items: Array<{ id: string; type: string; label: string; status: string; confidence?: number | null; ts_ms: number }>;
      total: number;
    }>(`/api/v1/interactions/history?camera_id=${sourceId}&limit=${limit}`),
  story: (sourceId: number, minutes = 10) =>
    req<{
      items: { ts: string; kind: string; text: string; confidence: string }[];
      text: string;
      people: number;
    }>(`/api/v1/sources/${sourceId}/story?minutes=${minutes}`),
  mirage: (
    sourceId: number,
    body: { sections?: string[]; fields?: string[]; max_objects?: number; max_text_lines?: number } = {},
  ) =>
    req<{
      ok: boolean;
      id: string;
      camera_id: number;
      fid: number | null;
      ts_ms: number;
      inference_ms: number | null;
      init_ms: number | null;
      sections: string[];
      result: Record<string, unknown>;
    }>(`/api/v1/sources/${sourceId}/mirage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  liveInfo: (sourceId: number) =>
    req<{ camera_id: number; running: boolean; buffer: { frames: number; bytes: number; seconds: number }; latest_fid: number | null }>(
      `/api/v1/sources/${sourceId}/live`,
    ),
  createMarker: (sourceId: number, body: { fid?: number; kind: string; note?: string }) =>
    req<{ id: string }>(`/api/v1/sources/${sourceId}/markers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  createCapture: (sourceId: number, seconds = 20) =>
    req<{ id: string; frame_count: number }>(`/api/v1/sources/${sourceId}/captures`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seconds }),
    }),
  createCaptureRange: (
    sourceId: number,
    body: { from_fid?: number; to_fid?: number; from_ms?: number; to_ms?: number; annotation_ids?: string[] },
  ) =>
    req<{ id: string; frame_count: number; t0_ms: number; t1_ms: number }>(
      `/api/v1/sources/${sourceId}/captures`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    ),
  pinBuffer: (sourceId: number, fromMs: number, ttlMs = 600000) =>
    req<{ ok: boolean; pinned_from: number; ttl_ms: number }>(
      `/api/v1/sources/${sourceId}/buffer/pin`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from_ms: fromMs, ttl_ms: ttlMs }),
      },
    ),
  bufferMeta: (sourceId: number, fid: number) =>
    req<{ fid: number; wall_ms: number; ts_ms: number; meta?: unknown }>(
      `/api/v1/sources/${sourceId}/buffer/meta/${fid}`,
    ),
  createLiveObject: (
    sourceId: number,
    body: {
      fid: number;
      bbox: [number, number, number, number];
      class_id: string;
      catalog_id?: string | null;
      track_id?: string | null;
      note?: string | null;
    },
  ) =>
    req<LiveObjectAnnotationRow>(`/api/v1/sources/${sourceId}/live-annotations/objects`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  createLiveAction: (
    sourceId: number,
    body: {
      start_wall_ms: number;
      end_wall_ms: number;
      start_fid?: number | null;
      end_fid?: number | null;
      action_class_id: string;
      object_annotation_id?: string | null;
      note?: string | null;
    },
  ) =>
    req<LiveActionAnnotationRow>(`/api/v1/sources/${sourceId}/live-annotations/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  liveAnnotations: (sourceId: number, kind: "object" | "action" | "all" = "all") =>
    req<{ objects: LiveObjectAnnotationRow[]; actions: LiveActionAnnotationRow[] }>(
      `/api/v1/sources/${sourceId}/live-annotations?kind=${kind}`,
    ),
  liveToDataset: (kind: "object" | "action", id: string, datasetId: string, split = "train") =>
    req<{ ok: boolean; item: unknown }>(`/api/v1/live-annotations/${kind}/${id}/to-dataset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataset_id: datasetId, split }),
    }),
  snapshotUrl: (sourceId: number) => `${apiBase}/api/v1/sources/${sourceId}/snapshot`,
  saveZone: (body: {
    id?: string;
    camera_id: number;
    name: string;
    purpose?: string | null;
    audio_trigger?: boolean;
    polygon: number[][];
  }) => req<Zone>("/api/v1/zones", { method: "PUT", body: JSON.stringify(body) }),
  deleteZone: (id: string) => req<{ ok: boolean }>(`/api/v1/zones/${id}`, { method: "DELETE" }),
  events: (videoId?: string) =>
    req<{ items: EventRow[]; total: number }>(
      videoId ? `/api/v1/events?video_id=${encodeURIComponent(videoId)}` : "/api/v1/events"
    ),
  eventHistory: (id: string) =>
    req<{ items: { id: number; status: string; note?: string | null; changed_at: string }[]; total: number }>(
      `/api/v1/events/${id}/history`,
    ),
  batchEvents: (ids: string[], status: string) =>
    req<{ ok: boolean; updated: string[]; missing: string[] }>("/api/v1/events/batch", {
      method: "POST",
      body: JSON.stringify({ ids, status }),
    }),
  eventsCsvUrl: () => `${apiBase}/api/v1/events/export.csv`,
  clips: (eventId: string) =>
    req<{ items: ClipRow[]; total: number }>(`/api/v1/clips?event_id=${encodeURIComponent(eventId)}`),
  createClip: (eventId: string) =>
    req<ClipRow>(`/api/v1/events/${eventId}/clip`, { method: "POST" }),
  clipFileUrl: (id: string) => `${apiBase}/api/v1/clips/${id}/file`,
  shifts: () => req<{ items: ShiftRow[]; total: number }>("/api/v1/shifts"),
  createShift: (body: { note?: string } = {}) =>
    req<ShiftRow>("/api/v1/shifts", { method: "POST", body: JSON.stringify(body) }),
  closeShift: (id: string) =>
    req<ShiftRow>(`/api/v1/shifts/${id}`, { method: "PATCH", body: JSON.stringify({}) }),
  shiftSummary: (id: string) =>
    req<{
      shift: ShiftRow;
      window: { start: string; end: string };
      events: Record<string, number>;
      event_total: number;
      receipts: { count: number; total: number };
      reconciliation: Record<string, number>;
      tracks: number;
    }>(`/api/v1/shifts/${id}/summary`),
  alerts: (status?: string) =>
    req<{ items: AlertRow[]; total: number }>(
      status ? `/api/v1/alerts?status=${encodeURIComponent(status)}` : "/api/v1/alerts",
    ),
  runAlerts: () =>
    req<{ ok: boolean; created: number; items: AlertRow[] }>("/api/v1/alerts/run", { method: "POST" }),
  ackAlert: (id: string) => req<AlertRow>(`/api/v1/alerts/${id}/ack`, { method: "PATCH" }),
  receipts: () => req<{ items: ReceiptRow[]; total: number }>("/api/v1/receipts"),
  reconciliations: () =>
    req<{ items: ReconciliationRow[]; total: number }>("/api/v1/reconciliations"),
  runReconciliation: () =>
    req<{ ok: boolean; receipts: number; matched: number; uncertain: number; unmatched: number }>(
      "/api/v1/reconciliations/run",
      { method: "POST" },
    ),
  reconciliationReport: () =>
    req<{
      summary: {
        total: number;
        byStatus: Record<string, number>;
        presence: { count: number; medianMs: number | null; p90Ms: number | null };
        receiptToPresenceStart: { count: number; medianMs: number | null; p90Ms: number | null };
        note: string;
      };
      unmatched: ReconciliationRow[];
    }>("/api/v1/reports/reconciliation"),
  patchReconciliation: (id: string, status: "confirmed" | "rejected") =>
    req<ReconciliationRow>(`/api/v1/reconciliations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  importReceipts: (payload: unknown) =>
    req<{ ok: boolean; imported: number; skipped: number; items: ReceiptRow[] }>("/api/v1/pos/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  patchEvent: (id: string, status: string) =>
    req<EventRow>(`/api/v1/events/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }),
  assistant: (question: string) =>
    req<AssistantAnswer>("/api/v1/assistant/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    }),
};
