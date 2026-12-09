/** Сплит датасета по видео: одна запись целиком попадает в train или val. */
export interface SplitItem {
  id: string;
  video_id: string;
}

export interface SplitAssignment {
  id: string;
  split: "train" | "val";
}

export interface SplitResult {
  assignments: SplitAssignment[];
  stats: {
    n_items: number;
    train: number;
    val: number;
    train_videos: number;
    val_videos: number;
  };
  warnings: string[];
}

export function splitByVideo(items: SplitItem[], valRatio = 0.2): SplitResult {
  const byVideo = new Map<string, string[]>();
  for (const item of items) {
    const list = byVideo.get(item.video_id) ?? [];
    list.push(item.id);
    byVideo.set(item.video_id, list);
  }
  const videos = [...byVideo.keys()].sort();
  const valCount = videos.length > 1 ? Math.max(1, Math.floor(videos.length * valRatio)) : 0;
  const valVideos = new Set(videos.slice(0, valCount));

  const assignments: SplitAssignment[] = [];
  for (const [videoId, ids] of byVideo) {
    const split: "train" | "val" = valVideos.has(videoId) ? "val" : "train";
    for (const id of ids) assignments.push({ id, split });
  }

  const warnings: string[] = [];
  if (videos.length === 1) {
    warnings.push("В датасете одно видео: val-часть пуста, оценка будет нестабильной.");
  }
  if (videos.length > 1 && valCount === 0) {
    warnings.push("Слишком мало видео для val-части.");
  }
  if (items.length > 0 && assignments.length !== items.length) {
    warnings.push("Часть аннотаций потерялась при сплите.");
  }

  return {
    assignments,
    stats: {
      n_items: assignments.length,
      train: assignments.filter((a) => a.split === "train").length,
      val: assignments.filter((a) => a.split === "val").length,
      train_videos: videos.length - valVideos.size,
      val_videos: valVideos.size,
    },
    warnings,
  };
}

export interface CoverageItem {
  class_id: string;
}

export interface ClassCoverage {
  counts: Record<string, number>;
  missing: string[];
  imbalance: number | null;
}

export function classCoverage(items: CoverageItem[], classIds: string[]): ClassCoverage {
  const counts: Record<string, number> = {};
  for (const id of classIds) counts[id] = 0;
  for (const item of items) counts[item.class_id] = (counts[item.class_id] ?? 0) + 1;
  const values = Object.values(counts);
  const nonZero = values.filter((v) => v > 0);
  return {
    counts,
    missing: classIds.filter((id) => (counts[id] ?? 0) === 0),
    imbalance: nonZero.length > 0 ? Math.max(...values) / Math.min(...nonZero) : null,
  };
}
