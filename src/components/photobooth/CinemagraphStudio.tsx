"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowLeft,
  Brush,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Images,
  Loader2,
  RotateCcw,
  Share2,
  Trash2,
  Undo2,
} from "lucide-react";
import {
  buildCinemagraphFilename,
  buildCinemagraphSequence,
  canNativeShareFiles,
  CINEMAGRAPH_SIZE,
  compositeCinemagraphFrame,
  generateCinemagraphGifBlob,
  hasPaintedMask,
  shareFileBlob,
  triggerBlobDownload,
  type CinemagraphBorderStyle,
  type CinemagraphFrame,
  type CinemagraphLoopMode,
} from "@/lib/photobooth";

const subscribeNoop = () => () => {};
const MAX_UNDO_STEPS = 10;

const BORDER_OPTIONS: Array<{
  id: CinemagraphBorderStyle;
  label: string;
}> = [
  { id: "borderless", label: "Tanpa Bingkai" },
  { id: "warm-paper", label: "Warm Paper" },
  { id: "charcoal", label: "Charcoal" },
];

function stampSoftBrushDab(
  maskCtx: CanvasRenderingContext2D,
  x: number,
  y: number,
  brushDiameter: number,
  tool: "paint" | "erase"
): void {
  const radius = Math.max(4, brushDiameter / 2);
  const grad = maskCtx.createRadialGradient(x, y, radius * 0.25, x, y, radius);

  if (tool === "paint") {
    maskCtx.globalCompositeOperation = "source-over";
    grad.addColorStop(0, "rgba(255, 255, 255, 0.94)");
    grad.addColorStop(0.6, "rgba(255, 255, 255, 0.56)");
    grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  } else {
    maskCtx.globalCompositeOperation = "destination-out";
    grad.addColorStop(0, "rgba(0, 0, 0, 0.96)");
    grad.addColorStop(0.6, "rgba(0, 0, 0, 0.62)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  }

  maskCtx.fillStyle = grad;
  maskCtx.beginPath();
  maskCtx.arc(x, y, radius, 0, Math.PI * 2);
  maskCtx.fill();
  maskCtx.globalCompositeOperation = "source-over";
}

export interface CinemagraphStudioProps {
  frames: CinemagraphFrame[];
  sessionTimestamp: Date | null;
  galleryToast: string | null;
  onRetakeCinemagraph: () => void;
  onBackToBooth: () => void;
  onOpenGallery: () => void;
  onSaveCinemagraphToGallery: (
    gifBlob: Blob,
    options: { borderStyle: CinemagraphBorderStyle; loopMode: CinemagraphLoopMode }
  ) => Promise<void>;
}

export function CinemagraphStudio({
  frames,
  sessionTimestamp,
  galleryToast,
  onRetakeCinemagraph,
  onBackToBooth,
  onOpenGallery,
  onSaveCinemagraphToGallery,
}: CinemagraphStudioProps) {
  const [tool, setTool] = useState<"paint" | "erase">("paint");
  const [brushSize, setBrushSize] = useState<number>(64);
  const [showMask, setShowMask] = useState<boolean>(false);
  const [loopMode, setLoopMode] = useState<CinemagraphLoopMode>("ping-pong");
  const [baseFrameIndex, setBaseFrameIndex] = useState<number>(0);
  const [borderStyle, setBorderStyle] =
    useState<CinemagraphBorderStyle>("warm-paper");

  const [hasMask, setHasMask] = useState<boolean>(false);
  const [undoCount, setUndoCount] = useState<number>(0);
  const [maskRevision, setMaskRevision] = useState<number>(0);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isSharing, setIsSharing] = useState<boolean>(false);
  const [exportSuccess, setExportSuccess] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositeScratchRef = useRef<HTMLCanvasElement | null>(null);
  const maskTintCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const undoStackRef = useRef<ImageData[]>([]);
  const isDrawingRef = useRef<boolean>(false);
  const activePointerIdRef = useRef<number | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const briefTintUntilRef = useRef<number>(0);

  const sequenceStepRef = useRef<number>(0);
  const cachedGifRef = useRef<{ key: string; blob: Blob } | null>(null);
  const savedRevisionKeyRef = useRef<string | null>(null);

  // Live refs read cleanly by rAF playback without tearing down animation loop
  const liveStateRef = useRef({
    frames,
    baseFrameIndex,
    loopMode,
    showMask,
  });
  useEffect(() => {
    liveStateRef.current = {
      frames,
      baseFrameIndex,
      loopMode,
      showMask,
    };
  }, [baseFrameIndex, frames, loopMode, showMask]);

  const canShareGif = useSyncExternalStore(
    subscribeNoop,
    () => canNativeShareFiles("image/gif"),
    () => false
  );

  const ensureOffscreenCanvases = useCallback(() => {
    if (!maskCanvasRef.current) {
      const c = document.createElement("canvas");
      c.width = CINEMAGRAPH_SIZE;
      c.height = CINEMAGRAPH_SIZE;
      maskCanvasRef.current = c;
    }
    if (!compositeScratchRef.current) {
      const c = document.createElement("canvas");
      c.width = CINEMAGRAPH_SIZE;
      c.height = CINEMAGRAPH_SIZE;
      compositeScratchRef.current = c;
    }
    if (!maskTintCanvasRef.current) {
      const c = document.createElement("canvas");
      c.width = CINEMAGRAPH_SIZE;
      c.height = CINEMAGRAPH_SIZE;
      maskTintCanvasRef.current = c;
    }
    return {
      maskCanvas: maskCanvasRef.current,
      compositeScratch: compositeScratchRef.current,
      tintCanvas: maskTintCanvasRef.current,
    };
  }, []);

  const renderPreviewAtStep = useCallback(
    (nowMs?: number) => {
      const previewCanvas = previewCanvasRef.current;
      if (!previewCanvas) return;
      const previewCtx = previewCanvas.getContext("2d");
      if (!previewCtx) return;

      const { frames: curFrames, baseFrameIndex: curBase, loopMode: curLoop, showMask: curShowMask } =
        liveStateRef.current;
      if (curFrames.length === 0) return;

      const { maskCanvas, compositeScratch, tintCanvas } =
        ensureOffscreenCanvases();

      const seq = buildCinemagraphSequence(curFrames.length, curLoop);
      if (seq.length === 0) return;
      const safeStep = sequenceStepRef.current % seq.length;
      const motionIndex = seq[safeStep]?.frameIndex ?? 0;

      const safeBaseIdx = Math.max(0, Math.min(curFrames.length - 1, curBase));
      const baseFrame = curFrames[safeBaseIdx].canvas;
      const motionFrame = curFrames[motionIndex]?.canvas ?? baseFrame;

      compositeCinemagraphFrame({
        baseFrame,
        motionFrame,
        maskCanvas,
        outputCtx: previewCtx,
        width: CINEMAGRAPH_SIZE,
        height: CINEMAGRAPH_SIZE,
        scratchCanvas: compositeScratch,
      });

      const now = nowMs ?? performance.now();
      const shouldTintMask =
        curShowMask || isDrawingRef.current || now < briefTintUntilRef.current;

      if (shouldTintMask) {
        const tintCtx = tintCanvas.getContext("2d");
        if (tintCtx) {
          tintCtx.globalCompositeOperation = "source-over";
          tintCtx.clearRect(0, 0, CINEMAGRAPH_SIZE, CINEMAGRAPH_SIZE);
          tintCtx.drawImage(maskCanvas, 0, 0, CINEMAGRAPH_SIZE, CINEMAGRAPH_SIZE);
          tintCtx.globalCompositeOperation = "source-in";
          tintCtx.fillStyle = "rgba(217, 72, 38, 0.34)";
          tintCtx.fillRect(0, 0, CINEMAGRAPH_SIZE, CINEMAGRAPH_SIZE);
          tintCtx.globalCompositeOperation = "source-over";
          previewCtx.drawImage(
            tintCanvas,
            0,
            0,
            CINEMAGRAPH_SIZE,
            CINEMAGRAPH_SIZE
          );
        }
      }
    },
    [ensureOffscreenCanvases]
  );

  // Clear mask when starting a freshly recorded frame set
  useEffect(() => {
    const { maskCanvas } = ensureOffscreenCanvases();
    const maskCtx = maskCanvas.getContext("2d");
    maskCtx?.clearRect(0, 0, CINEMAGRAPH_SIZE, CINEMAGRAPH_SIZE);
    undoStackRef.current = [];
    cachedGifRef.current = null;
    savedRevisionKeyRef.current = null;
    sequenceStepRef.current = 0;

    queueMicrotask(() => {
      setHasMask(false);
      setUndoCount(0);
      setMaskRevision(0);
      setBaseFrameIndex(0);
    });
  }, [ensureOffscreenCanvases, frames]);

  // Real-time looping playback via requestAnimationFrame (cleanly canceled on unmount)
  useEffect(() => {
    if (frames.length === 0) return;
    ensureOffscreenCanvases();

    let rafId = 0;
    let lastTick = performance.now();

    const tick = (now: number) => {
      const seq = buildCinemagraphSequence(
        liveStateRef.current.frames.length,
        liveStateRef.current.loopMode
      );
      if (seq.length > 0) {
        const currentStep = seq[sequenceStepRef.current % seq.length];
        const frameDurationMs = (currentStep?.delayCs ?? 10) * 10;
        if (now - lastTick >= frameDurationMs) {
          sequenceStepRef.current = (sequenceStepRef.current + 1) % seq.length;
          lastTick = now;
        }
        renderPreviewAtStep(now);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    renderPreviewAtStep(lastTick);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [ensureOffscreenCanvases, frames, renderPreviewAtStep]);

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = CINEMAGRAPH_SIZE / Math.max(1, rect.width);
    const scaleY = CINEMAGRAPH_SIZE / Math.max(1, rect.height);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const pushUndoSnapshot = () => {
    const { maskCanvas } = ensureOffscreenCanvases();
    const ctx = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const snap = ctx.getImageData(0, 0, CINEMAGRAPH_SIZE, CINEMAGRAPH_SIZE);
    undoStackRef.current = [
      ...undoStackRef.current.slice(-(MAX_UNDO_STEPS - 1)),
      snap,
    ];
    setUndoCount(undoStackRef.current.length);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();

    const { maskCanvas } = ensureOffscreenCanvases();
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (!maskCtx) return;

    pushUndoSnapshot();
    e.currentTarget.setPointerCapture(e.pointerId);

    const point = toCanvasCoords(e.clientX, e.clientY);
    isDrawingRef.current = true;
    activePointerIdRef.current = e.pointerId;
    lastPointRef.current = point;
    briefTintUntilRef.current = performance.now() + 250;

    stampSoftBrushDab(maskCtx, point.x, point.y, brushSize, tool);
    if (tool === "paint" && !hasMask) {
      setHasMask(true);
    }
    setActionError(null);
    renderPreviewAtStep();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId) {
      return;
    }
    e.preventDefault();

    const { maskCanvas } = ensureOffscreenCanvases();
    const maskCtx = maskCanvas.getContext("2d");
    if (!maskCtx) return;

    const nextPoint = toCanvasCoords(e.clientX, e.clientY);
    const prevPoint = lastPointRef.current ?? nextPoint;

    const dx = nextPoint.x - prevPoint.x;
    const dy = nextPoint.y - prevPoint.y;
    const distance = Math.hypot(dx, dy);
    const spacing = Math.max(3, brushSize * 0.18);
    const steps = Math.max(1, Math.ceil(distance / spacing));

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      stampSoftBrushDab(
        maskCtx,
        prevPoint.x + dx * t,
        prevPoint.y + dy * t,
        brushSize,
        tool
      );
    }

    lastPointRef.current = nextPoint;
    briefTintUntilRef.current = performance.now() + 250;
    renderPreviewAtStep();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId) {
      return;
    }
    isDrawingRef.current = false;
    activePointerIdRef.current = null;
    lastPointRef.current = null;
    briefTintUntilRef.current = performance.now() + 280;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const { maskCanvas } = ensureOffscreenCanvases();
    setHasMask(hasPaintedMask(maskCanvas));
    setMaskRevision((prev) => prev + 1);
    renderPreviewAtStep();
  };

  const handleUndo = () => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;

    const { maskCanvas } = ensureOffscreenCanvases();
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (!maskCtx) return;

    const previous = stack[stack.length - 1];
    undoStackRef.current = stack.slice(0, -1);
    maskCtx.putImageData(previous, 0, 0);

    setUndoCount(undoStackRef.current.length);
    setHasMask(hasPaintedMask(maskCanvas));
    setMaskRevision((prev) => prev + 1);
    setActionError(null);
    renderPreviewAtStep();
  };

  const handleResetMask = () => {
    const { maskCanvas } = ensureOffscreenCanvases();
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (!maskCtx) return;

    if (hasPaintedMask(maskCanvas)) {
      pushUndoSnapshot();
    }
    maskCtx.clearRect(0, 0, CINEMAGRAPH_SIZE, CINEMAGRAPH_SIZE);
    setHasMask(false);
    setMaskRevision((prev) => prev + 1);
    setActionError(null);
    renderPreviewAtStep();
  };

  const revisionKey = useMemo(
    () => `${maskRevision}|${loopMode}|${baseFrameIndex}|${borderStyle}`,
    [baseFrameIndex, borderStyle, loopMode, maskRevision]
  );

  const produceGifAndSaveIfNew = async (): Promise<Blob> => {
    const { maskCanvas } = ensureOffscreenCanvases();
    if (!hasPaintedMask(maskCanvas)) {
      throw new Error("Lukis minimal satu area gerak sebelum mengekspor GIF.");
    }

    let blob: Blob;
    if (cachedGifRef.current?.key === revisionKey) {
      blob = cachedGifRef.current.blob;
    } else {
      // Allow UI spinner frame to paint before synchronous LZW GIF encoding
      await new Promise<void>((resolve) => window.setTimeout(resolve, 24));
      blob = generateCinemagraphGifBlob({
        frames,
        baseFrameIndex,
        maskCanvas,
        loopMode,
        borderStyle,
        timestamp: sessionTimestamp ?? new Date(),
      });
      cachedGifRef.current = { key: revisionKey, blob };
    }

    if (savedRevisionKeyRef.current !== revisionKey) {
      await onSaveCinemagraphToGallery(blob, { borderStyle, loopMode });
      savedRevisionKeyRef.current = revisionKey;
    }

    return blob;
  };

  const handleDownloadGif = async () => {
    if (!hasMask || frames.length === 0 || isExporting) return;

    setIsExporting(true);
    setActionError(null);
    try {
      const blob = await produceGifAndSaveIfNew();
      triggerBlobDownload(blob, buildCinemagraphFilename());
      setExportSuccess(true);
      window.setTimeout(() => setExportSuccess(false), 2200);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Gagal mengekspor Cinemagraph GIF."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareGif = async () => {
    if (!hasMask || frames.length === 0 || isSharing) return;

    setIsSharing(true);
    setActionError(null);
    try {
      const blob = await produceGifAndSaveIfNew();
      await shareFileBlob(
        blob,
        buildCinemagraphFilename(),
        "Bidikin Cinemagraph"
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Gagal membagikan Cinemagraph GIF."
      );
    } finally {
      setIsSharing(false);
    }
  };

  const frameWrapperClass =
    borderStyle === "warm-paper"
      ? "border-[#DFDBD0] bg-[#F5F2EA] text-[#18181B] p-3.5 pb-6"
      : borderStyle === "charcoal"
        ? "border-[#2E2E33] bg-[#18181B] text-[#F7F6F2] p-3.5 pb-6"
        : "border-transparent bg-transparent p-0";

  const visualBrushDotPx = Math.max(8, Math.round((brushSize / 140) * 32));

  return (
    <div className="no-print flex min-h-dvh flex-col bg-[var(--studio-bg)] text-[var(--studio-ink)]">
      {/* Top Bar */}
      <header className="border-b border-[var(--studio-border)] bg-[var(--studio-bg)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onBackToBooth}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--studio-muted)] transition-colors hover:bg-[var(--studio-well)] hover:text-[var(--studio-ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Kamera</span>
          </button>

          <div className="text-center">
            <h1 className="text-xs font-semibold tracking-wide uppercase">
              Cinemagraph Studio
            </h1>
            <p className="font-mono text-[10px] text-[var(--studio-muted)]">
              540 × 540 GIF · LUKIS AREA GERAK
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenGallery}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)]"
          >
            <Images className="h-3.5 w-3.5" />
            <span>Galeri</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Interactive Paint Stage & Base Frame Strip */}
          <section
            aria-label="Kanvas lukis Cinemagraph"
            className="flex flex-col gap-4 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold tracking-wide uppercase">
                  Kanvas Lukis Gerak
                </span>
                <span className="rounded border border-[var(--studio-border)] bg-[var(--studio-well)] px-2 py-0.5 font-mono text-[10px] text-[var(--studio-muted)]">
                  {loopMode === "ping-pong" ? "PING-PONG" : "LOOP"}
                </span>
              </div>

              {galleryToast && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[var(--studio-ink)]">
                  <Check className="h-3 w-3 text-emerald-500" />
                  <span>{galleryToast}</span>
                </span>
              )}
            </div>

            {/* Canvas Stage with Paper Border Preview */}
            <div className="flex min-h-[340px] items-center justify-center rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] p-4 sm:p-6">
              <div
                className={`relative w-full max-w-[380px] rounded-[2px] border shadow-[0_18px_38px_-16px_rgba(24,24,27,0.38)] transition-colors ${frameWrapperClass}`}
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-[2px] bg-[#141416]">
                  <canvas
                    ref={previewCanvasRef}
                    width={CINEMAGRAPH_SIZE}
                    height={CINEMAGRAPH_SIZE}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishStroke}
                    onPointerCancel={finishStroke}
                    aria-label="Kanvas lukis area gerak Cinemagraph"
                    className="block h-full w-full cursor-crosshair touch-none select-none"
                  />

                  {/* Initial Empty Mask Prompt */}
                  {!hasMask && (
                    <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
                      <span className="rounded-full border border-white/25 bg-[#18181B]/85 px-3.5 py-1.5 text-center text-[11px] font-medium text-[#F7F6F2] shadow-sm">
                        Usap area yang ingin tetap bergerak
                      </span>
                    </div>
                  )}
                </div>

                {borderStyle !== "borderless" && (
                  <div className="mt-2 flex items-center justify-between text-[10px]">
                    <span className="font-bold tracking-wider">BIDIKIN</span>
                    <span className="font-mono opacity-75">CINEMAGRAPH</span>
                  </div>
                )}
              </div>
            </div>

            {/* Base Frozen Frame Selector (Frames 01-10) */}
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold tracking-wider text-[var(--studio-muted)] uppercase">
                  Frame Diam (Latar) · Frame{" "}
                  {String(baseFrameIndex + 1).padStart(2, "0")}–
                  {String(frames.length).padStart(2, "0")}
                </span>

                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={frames.length <= 1}
                    onClick={() =>
                      setBaseFrameIndex((prev) =>
                        prev === 0 ? frames.length - 1 : prev - 1
                      )
                    }
                    aria-label="Frame diam sebelumnya"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={frames.length <= 1}
                    onClick={() =>
                      setBaseFrameIndex((prev) =>
                        (prev + 1) % Math.max(1, frames.length)
                      )
                    }
                    aria-label="Frame diam berikutnya"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)] disabled:opacity-40"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                {frames.map((frame, idx) => {
                  const active = idx === baseFrameIndex;
                  return (
                    <button
                      key={frame.index}
                      type="button"
                      onClick={() => setBaseFrameIndex(idx)}
                      aria-pressed={active}
                      title={`Pilih Frame ${String(idx + 1).padStart(2, "0")} sebagai latar diam`}
                      className={`relative aspect-square overflow-hidden rounded border transition-all ${
                        active
                          ? "border-[var(--studio-accent)] ring-2 ring-[var(--studio-accent)]"
                          : "border-[var(--studio-border)] opacity-80 hover:opacity-100"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={frame.thumbnailUrl}
                        alt={`Frame ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      <span
                        className={`absolute top-0.5 left-0.5 rounded px-1 font-mono text-[8px] font-semibold ${
                          active
                            ? "bg-[var(--studio-accent)] text-[#F7F6F2]"
                            : "bg-black/70 text-white"
                        }`}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Studio Brush, Playback, Border & Export Panel */}
          <section
            aria-label="Kontrol dan ekspor Cinemagraph"
            className="flex flex-col gap-5 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 sm:p-5"
          >
            {/* Tool Switch: Lukis Gerak | Bekukan */}
            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold tracking-wide uppercase">
                Alat Kuas
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTool("paint")}
                  aria-pressed={tool === "paint"}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    tool === "paint"
                      ? "border-[var(--studio-btn-bg)] bg-[var(--studio-btn-bg)] text-[var(--studio-btn-ink)]"
                      : "border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)]"
                  }`}
                >
                  <Brush className="h-3.5 w-3.5" />
                  <span>Lukis Gerak</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTool("erase")}
                  aria-pressed={tool === "erase"}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    tool === "erase"
                      ? "border-[var(--studio-btn-bg)] bg-[var(--studio-btn-bg)] text-[var(--studio-btn-ink)]"
                      : "border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)]"
                  }`}
                >
                  <Eraser className="h-3.5 w-3.5" />
                  <span>Bekukan</span>
                </button>
              </div>
            </div>

            {/* Brush Size Slider */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="cinemagraph-brush-size"
                  className="text-xs font-medium text-[var(--studio-ink)]"
                >
                  Ukuran Kuas
                </label>
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--studio-border)] bg-[var(--studio-well)]"
                  >
                    <span
                      className="rounded-full bg-[var(--studio-accent)] opacity-85"
                      style={{
                        width: `${visualBrushDotPx}px`,
                        height: `${visualBrushDotPx}px`,
                      }}
                    />
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums">
                    {brushSize}px
                  </span>
                </div>
              </div>
              <input
                id="cinemagraph-brush-size"
                type="range"
                min={24}
                max={140}
                step={2}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="h-2 w-full cursor-pointer accent-[var(--studio-accent)]"
              />
            </div>

            {/* Quick Mask Actions */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setShowMask((prev) => !prev)}
                aria-pressed={showMask}
                className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[11px] font-medium transition-colors ${
                  showMask
                    ? "border-[var(--studio-accent)] bg-[var(--studio-accent)]/12 text-[var(--studio-accent)]"
                    : "border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)]"
                }`}
              >
                {showMask ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                <span>Lihat Mask</span>
              </button>

              <button
                type="button"
                disabled={undoCount === 0}
                onClick={handleUndo}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2 py-2 text-[11px] font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Undo</span>
              </button>

              <button
                type="button"
                disabled={!hasMask}
                onClick={handleResetMask}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2 py-2 text-[11px] font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Reset Mask</span>
              </button>
            </div>

            {/* Compact Playback & Border Style Options */}
            <div className="space-y-3 border-t border-[var(--studio-border)] pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--studio-muted)]">
                  Mode Loop
                </span>
                <div
                  role="group"
                  aria-label="Mode playback loop"
                  className="inline-flex rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={loopMode === "ping-pong"}
                    onClick={() => setLoopMode("ping-pong")}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      loopMode === "ping-pong"
                        ? "bg-[var(--studio-elevated)] text-[var(--studio-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                        : "text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                    }`}
                  >
                    Ping-Pong
                  </button>
                  <button
                    type="button"
                    aria-pressed={loopMode === "forward"}
                    onClick={() => setLoopMode("forward")}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      loopMode === "forward"
                        ? "bg-[var(--studio-elevated)] text-[var(--studio-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                        : "text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                    }`}
                  >
                    Loop
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[var(--studio-muted)]">
                  Bingkai Studio
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {BORDER_OPTIONS.map((opt) => {
                    const active = borderStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setBorderStyle(opt.id)}
                        className={`rounded-lg border px-2 py-2 text-center text-[11px] font-medium transition-colors ${
                          active
                            ? "border-[var(--studio-ink)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] ring-1 ring-[var(--studio-ink)]"
                            : "border-[var(--studio-border)] bg-[var(--studio-well)] text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Export & Actions */}
            <div className="flex flex-col gap-2 border-t border-[var(--studio-border)] pt-4">
              <button
                type="button"
                disabled={!hasMask || frames.length === 0 || isExporting}
                onClick={() => void handleDownloadGif()}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--studio-btn-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--studio-btn-ink)] transition-colors hover:bg-[var(--studio-btn-hover)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Merender GIF…</span>
                  </>
                ) : exportSuccess ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" />
                    <span>GIF Tersimpan</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>Download GIF</span>
                  </>
                )}
              </button>

              {!hasMask && (
                <p className="text-center text-[11px] text-[var(--studio-muted)]">
                  Lukis minimal satu area gerak pada kanvas untuk mengaktifkan
                  ekspor GIF.
                </p>
              )}

              {canShareGif && (
                <button
                  type="button"
                  disabled={!hasMask || frames.length === 0 || isSharing}
                  onClick={() => void handleShareGif()}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-4 py-2 text-xs font-semibold text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>{isSharing ? "Membuka share…" : "Share GIF"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onRetakeCinemagraph}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] px-4 py-2 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well-alt)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Ambil Ulang</span>
              </button>

              {actionError && (
                <p
                  role="alert"
                  className="rounded border border-[#D94826]/30 bg-[#D94826]/10 px-2.5 py-1.5 text-xs text-[var(--studio-accent)]"
                >
                  {actionError}
                </p>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
