import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  api,
  type ActionClass,
  type AssetRow,
  type Dataset,
  type LiveObjectAnnotationRow,
  type LiveActionAnnotationRow,
} from "@/lib/api";
import { Button } from "@/components/ui";

type Box = [number, number, number, number];

interface Props {
  sourceId: number;
  streamSrc: string;
  bufferSrc: string;
  paused: boolean;
  fid: number | null;
  onPause: () => void;
  onFidChange?: (fid: number) => void;
  noFrames?: boolean;
}

function contentRect(stage: DOMRect, natural: { w: number; h: number }) {
  const scale = Math.min(stage.width / Math.max(1, natural.w), stage.height / Math.max(1, natural.h));
  const w = natural.w * scale;
  const h = natural.h * scale;
  return { x: (stage.width - w) / 2, y: (stage.height - h) / 2, w, h };
}

function pointInBox(px: number, py: number, box: Box): boolean {
  return px >= box[0] && py >= box[1] && px <= box[2] && py <= box[3];
}

export default function LiveStage({ sourceId, streamSrc, bufferSrc, paused, fid, onPause, onFidChange, noFrames = false }: Props) {
  const qc = useQueryClient();
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const draftStart = useRef<{ x: number; y: number } | null>(null);
  const longPress = useRef<number | null>(null);
  const draftRef = useRef<Box | null>(null);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const [natural, setNatural] = useState({ w: 1280, h: 720 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panMode, setPanMode] = useState(false);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [selected, setSelected] = useState<Box | null>(null);
  const [draft, setDraft] = useState<Box | null>(null);
  const [imageError, setImageError] = useState(false);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [objectLabel, setObjectLabel] = useState("");
  const [catalogId, setCatalogId] = useState("");
  const [actionClass, setActionClass] = useState("");
  const [note, setNote] = useState("");
  const [inFid, setInFid] = useState<number | null>(null);
  const [outFid, setOutFid] = useState<number | null>(null);
  const [savedObject, setSavedObject] = useState<LiveObjectAnnotationRow | null>(null);
  const [savedAction, setSavedAction] = useState<LiveActionAnnotationRow | null>(null);
  const [datasetId, setDatasetId] = useState("");

  const assets = useQuery({ queryKey: ["assets"], queryFn: api.assets });
  const classes = useQuery({ queryKey: ["classes"], queryFn: api.classes });
  const datasets = useQuery({ queryKey: ["datasets"], queryFn: api.datasets });
  const annotations = useQuery({
    queryKey: ["live-annotations", sourceId],
    queryFn: () => api.liveAnnotations(sourceId),
    refetchInterval: paused ? false : 5000,
  });

  const objectRows = annotations.data?.objects ?? [];
  const actionRows = annotations.data?.actions ?? [];

  useEffect(() => {
    if (paused && fid) {
      api.bufferMeta(sourceId, fid).then((meta) => api.pinBuffer(sourceId, meta.wall_ms)).catch(() => undefined);
    }
  }, [paused, fid, sourceId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;
      if (event.code === "Space") {
        event.preventDefault();
        onPause();
        return;
      }
      if (event.key === "Escape") {
        setMenuAt(null);
        return;
      }
      if (!paused || fid == null) return;
      if (event.key === "+" || event.key === "=") zoomBy(1.25);
      if (event.key === "-") zoomBy(0.8);
      if (event.key === "i" || event.key === "I") setInFid(fid);
      if (event.key === "o" || event.key === "O") setOutFid(fid);
      if (event.key === "ArrowLeft") onFidChange?.(Math.max(1, fid - 1));
      if (event.key === "ArrowRight") onFidChange?.(fid + 1);
      if (event.key === "l" || event.key === "L" || event.key === "b" || event.key === "B") {
        openMenu(window.innerWidth / 2 - 160, 120);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (paused && fid) {
      setBoxes(objectRows.filter((row) => row.fid === fid).map((row) => row.bbox));
    } else {
      setBoxes([]);
      setSelected(null);
    }
  }, [paused, fid, objectRows]);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    canvas.width = stage.clientWidth;
    canvas.height = stage.clientHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const rect = contentRect(stage.getBoundingClientRect(), natural);
    const toCanvas = (box: Box): Box => [
      rect.x + box[0] * rect.w,
      rect.y + box[1] * rect.h,
      rect.x + box[2] * rect.w,
      rect.y + box[3] * rect.h,
    ];
    const drawBox = (box: Box, color: string, width: number) => {
      const [x1, y1, x2, y2] = toCanvas(box);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      ctx.fillStyle = color;
      ctx.fillRect(x1 - 3, y1 - 3, 6, 6);
      ctx.fillRect(x2 - 3, y2 - 3, 6, 6);
    };
    boxes.forEach((box) => drawBox(box, "#22c55e", 2));
    if (draft) drawBox(draft, "#f59e0b", 2);
    if (selected) drawBox(selected, "#3b82f6", 3);
  }, [boxes, draft, selected, natural, zoom, pan]);

  const setDraftBox = (box: Box | null) => {
    draftRef.current = box;
    setDraft(box);
  };

  const toNormalized = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    const x = (clientX - rect.left - pan.x) / zoom;
    const y = (clientY - rect.top - pan.y) / zoom;
    const content = contentRect(rect, natural);
    const nx = (x - content.x) / content.w;
    const ny = (y - content.y) / content.h;
    if (nx < 0 || ny < 0 || nx > 1 || ny > 1) return null;
    return { x: nx, y: ny };
  };

  const openMenu = (x: number, y: number) => {
    setMenuAt({ x: Math.min(window.innerWidth - 340, Math.max(8, x)), y: Math.min(window.innerHeight - 420, Math.max(8, y)) });
  };

  const hitBox = (x: number, y: number): Box | null => {
    for (let i = boxes.length - 1; i >= 0; i -= 1) if (pointInBox(x, y, boxes[i])) return boxes[i];
    return null;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!paused) return;
    const p = toNormalized(e.clientX, e.clientY);
    if (!p) return;
    if (e.button === 1 || panMode) {
      drag.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const hit = hitBox(p.x, p.y);
    if (hit) {
      setSelected(hit);
      const x = e.clientX;
      const y = e.clientY;
      longPress.current = window.setTimeout(() => {
        longPress.current = null;
        openMenu(x, y);
      }, 550);
      return;
    }
    draftStart.current = p;
    setDraftBox([p.x, p.y, p.x, p.y]);
    setSelected(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    longPress.current = window.setTimeout(() => {
      longPress.current = null;
      openMenu(e.clientX, e.clientY);
    }, 550);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drag.current) {
      const dx = e.clientX - drag.current.x;
      const dy = e.clientY - drag.current.y;
      drag.current.moved = drag.current.moved || Math.abs(dx) + Math.abs(dy) > 3;
      setPan({ x: drag.current.panX + dx, y: drag.current.panY + dy });
      return;
    }
    if (!draftStart.current) return;
    if (longPress.current) {
      window.clearTimeout(longPress.current);
      longPress.current = null;
    }
    const p = toNormalized(e.clientX, e.clientY);
    if (!p) return;
    const s = draftStart.current;
    setDraftBox([Math.min(s.x, p.x), Math.min(s.y, p.y), Math.max(s.x, p.x), Math.max(s.y, p.y)]);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (longPress.current) {
      window.clearTimeout(longPress.current);
      longPress.current = null;
    }
    if (drag.current) {
      drag.current = null;
      return;
    }
    if (!draftStart.current) return;
    draftStart.current = null;
    const box = draftRef.current ?? draft;
    setDraftBox(null);
    if (box && box[2] - box[0] > 0.01 && box[3] - box[1] > 0.01) {
      setSelected(box);
      setMenuAt(null);
      openMenu(e.clientX, e.clientY);
    }
  };

  const onContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!paused) return;
    const p = toNormalized(e.clientX, e.clientY);
    if (!p) return;
    const hit = hitBox(p.x, p.y);
    if (hit) {
      setSelected(hit);
      openMenu(e.clientX, e.clientY);
    }
  };

  const zoomBy = (factor: number) => {
    setZoom((value) => Math.max(1, Math.min(6, value * factor)));
    if (zoom * factor <= 1) setPan({ x: 0, y: 0 });
  };

  const frame = async (at: number | null) => {
    if (at == null) return null;
    try {
      return await api.bufferMeta(sourceId, at);
    } catch {
      return null;
    }
  };

  const saveObject = async () => {
    if (!selected || !fid) return;
    const catalog = (assets.data?.items ?? []).find((item) => item.id === catalogId);
    const classId = catalog?.id ?? objectLabel.trim();
    if (!classId) {
      toast.error("Укажите класс предмета");
      return;
    }
    try {
      const row = await api.createLiveObject(sourceId, {
        fid,
        bbox: selected,
        class_id: classId,
        catalog_id: catalog?.id ?? null,
        note: note.trim() || null,
      });
      setSavedObject(row);
      setBoxes((items) => [...items, selected]);
      setMenuAt(null);
      qc.invalidateQueries({ queryKey: ["live-annotations", sourceId] });
      toast.success("Объект сохранён");
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const saveAction = async () => {
    if (!actionClass) {
      toast.error("Выберите действие");
      return;
    }
    const startFid = inFid ?? fid;
    const endFid = outFid ?? fid;
    if (startFid == null || endFid == null || endFid < startFid) {
      toast.error("Проверьте in/out");
      return;
    }
    const start = await frame(startFid);
    const end = await frame(endFid);
    try {
      const row = await api.createLiveAction(sourceId, {
        start_wall_ms: start?.wall_ms ?? Date.now(),
        end_wall_ms: end?.wall_ms ?? Date.now(),
        start_fid: startFid,
        end_fid: endFid,
        action_class_id: actionClass,
        object_annotation_id: savedObject?.id ?? null,
        note: note.trim() || null,
      });
      setSavedAction(row);
      qc.invalidateQueries({ queryKey: ["live-annotations", sourceId] });
      toast.success("Действие сохранено");
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const makeClip = async () => {
    const from = inFid ?? fid;
    const to = outFid ?? fid;
    if (from == null || to == null || to <= from) {
      toast.error("Поставьте in и out");
      return;
    }
    try {
      const ids = [savedObject?.id, savedAction?.id].filter((id): id is string => Boolean(id));
      await api.createCaptureRange(sourceId, { from_fid: from, to_fid: to, annotation_ids: ids });
      toast.success(`Клип ${from}–${to} создан`);
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const sendToDataset = async () => {
    if (!datasetId || (!savedObject && !savedAction)) {
      toast.error("Сначала сохраните аннотацию и выберите датасет");
      return;
    }
    try {
      if (savedObject) await api.liveToDataset("object", savedObject.id, datasetId);
      if (savedAction) await api.liveToDataset("action", savedAction.id, datasetId);
      toast.success("Добавлено в датасет");
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const currentActions = useMemo(
    () => actionRows.filter((row) => row.start_fid === fid || row.end_fid === fid),
    [actionRows, fid],
  );

  return (
    <div className="relative">
      <div
        ref={stageRef}
        className="relative aspect-video overflow-hidden rounded-xl border border-black/10 bg-black shadow-sm"
        style={{ touchAction: "none" }}
        onWheel={(e) => {
          e.preventDefault();
          zoomBy(e.deltaY < 0 ? 1.1 : 0.9);
        }}
        onTouchStart={(e) => {
          if (e.touches.length !== 2) return;
          const [a, b] = [e.touches[0], e.touches[1]];
          pinch.current = { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), zoom };
        }}
        onTouchMove={(e) => {
          if (e.touches.length !== 2 || !pinch.current) return;
          e.preventDefault();
          const [a, b] = [e.touches[0], e.touches[1]];
          const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
          setZoom(Math.max(1, Math.min(6, pinch.current.zoom * (distance / Math.max(1, pinch.current.distance)))));
        }}
        onTouchEnd={() => {
          pinch.current = null;
        }}
      >
        <div
          className="absolute inset-0 origin-top-left"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        >
          <img
            src={paused ? bufferSrc : streamSrc}
            alt="Live"
            className="h-full w-full object-contain select-none"
            draggable={false}
            onLoad={(e) => {
              setImageError(false);
              setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
            }}
            onError={() => setImageError(true)}
          />
          <canvas
            ref={canvasRef}
            className="absolute inset-0 h-full w-full"
            style={{ cursor: panMode ? "grab" : "crosshair" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onContextMenu={onContextMenu}
          />
        </div>
        {!paused ? (
          <div className="pointer-events-none absolute left-3 top-3 rounded bg-black/60 px-2 py-1 text-xs text-white">
            live · нажмите «Пауза» для разметки
          </div>
        ) : null}
        {noFrames || imageError ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/60 px-4 text-center text-sm text-white/80">
            <span className="font-medium">{imageError ? "Кадр недоступен" : "Нет кадров от камеры"}</span>
            <span className="text-xs text-white/60">
              {imageError ? "нажмите «К live» или повторите паузу" : "проверьте поток go2rtc / Wi-Fi камеры"}
            </span>
          </div>
        ) : null}
        <div className="absolute bottom-2 right-2 flex gap-1">
          <Button size="sm" variant="secondary" onClick={() => zoomBy(0.8)}>−</Button>
          <Button size="sm" variant="secondary" onClick={() => zoomBy(1.25)}>+</Button>
          <Button size="sm" variant="secondary" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Fit</Button>
          <Button size="sm" variant={panMode ? "primary" : "secondary"} onClick={() => setPanMode((v) => !v)}>
            Рука
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              try {
                await api.focusSource(sourceId);
                toast.success("Full-профиль включён");
              } catch (err) {
                toast.error((err as Error).message);
              }
            }}
            title="Включить полный MediaPipe-профиль для этой камеры"
          >
            Full
          </Button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <Button size="sm" variant={paused ? "primary" : "secondary"} onClick={onPause}>
          {paused ? "К live" : "Пауза"}
        </Button>
        <Button size="sm" variant="secondary" disabled={!paused || fid == null} onClick={() => setInFid(fid)}>
          In {inFid ?? "—"}
        </Button>
        <Button size="sm" variant="secondary" disabled={!paused || fid == null} onClick={() => setOutFid(fid)}>
          Out {outFid ?? "—"}
        </Button>
        <Button size="sm" variant="secondary" disabled={!paused} onClick={makeClip}>
          Клип
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={!paused}
          onClick={() => openMenu(window.innerWidth / 2 - 160, 120)}
        >
          Действие
        </Button>
        <span className="text-muted-foreground">
          {selected ? "bbox выбран" : "выделите предмет на паузе"} · zoom {Math.round(zoom * 100)}%
        </span>
      </div>

      {paused && currentActions.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
          {currentActions.map((row) => (
            <span key={row.id} className="rounded bg-secondary px-2 py-1">
              action: {row.action_class_id}
            </span>
          ))}
        </div>
      ) : null}

      {menuAt ? (
        <div
          className="fixed z-50 w-[320px] max-w-[calc(100vw-16px)] rounded-xl border bg-card p-3 shadow-xl"
          style={{ left: menuAt.x, top: menuAt.y }}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium">Что это / что происходит</span>
            <button className="text-muted-foreground" onClick={() => setMenuAt(null)}>×</button>
          </div>
          <label className="text-xs text-muted-foreground">Предмет</label>
          <select
            className="mb-2 h-9 w-full rounded-md border bg-background px-2 text-sm"
            value={catalogId}
            onChange={(e) => { setCatalogId(e.target.value); setObjectLabel(""); }}
          >
            <option value="">— выберите каталог —</option>
            {(assets.data?.items ?? []).map((item: AssetRow) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
          <input
            className="mb-2 h-9 w-full rounded-md border bg-background px-2 text-sm"
            placeholder="или новый класс, например holder"
            value={objectLabel}
            onChange={(e) => { setObjectLabel(e.target.value); setCatalogId(""); }}
          />
          <label className="text-xs text-muted-foreground">Действие</label>
          <select
            className="mb-2 h-9 w-full rounded-md border bg-background px-2 text-sm"
            value={actionClass}
            onChange={(e) => setActionClass(e.target.value)}
          >
            <option value="">— без действия —</option>
            {(classes.data ?? []).map((item: ActionClass) => (
              <option key={item.id} value={item.id}>{item.name_ru}</option>
            ))}
          </select>
          <input
            className="mb-2 h-9 w-full rounded-md border bg-background px-2 text-sm"
            placeholder="заметка"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={saveObject} disabled={!selected}>Объект</Button>
            <Button size="sm" variant="secondary" onClick={saveAction} disabled={!actionClass}>Действие</Button>
            <Button size="sm" variant="secondary" onClick={makeClip}>Клип</Button>
          </div>
          <div className="mt-2 flex gap-2">
            <select
              className="h-8 min-w-0 flex-1 rounded-md border bg-background px-1 text-xs"
              value={datasetId}
              onChange={(e) => setDatasetId(e.target.value)}
            >
              <option value="">датасет…</option>
              {(datasets.data?.items ?? []).map((item: Dataset) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
            <Button size="sm" variant="secondary" onClick={sendToDataset} disabled={!datasetId}>
              В датасет
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
