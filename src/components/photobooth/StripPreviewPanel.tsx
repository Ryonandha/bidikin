"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Download,
  FileDown,
  Film,
  FlipHorizontal2,
  Images,
  Loader2,
  Printer,
  RotateCcw,
  Share2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  buildAnimatedGifFilename,
  buildSlotGuideFilename,
  canAnimateStripGif,
  canNativeShareFiles,
  downloadPNG,
  ensureOverlayImage,
  exportStrip,
  FILTER_PRESET_LIST,
  formatStripTimestamp,
  generateAnimatedStripGifBlob,
  generateSlotGuideCanvas,
  getFilterPreset,
  getFrameTheme,
  GRAPHIC_THEME_LIST,
  listOverlayThemes,
  loadPhotoFromFile,
  renderPhotostrip,
  renderPhotostripAsync,
  resolveThemeOverlayUrl,
  shareStripPng,
  SOLID_THEME_LIST,
  triggerBlobDownload,
  type CandidPhoto,
  type CapturedPhoto,
  type FilterId,
  type FrameTheme,
  type FrameThemeId,
  type OverlayLoadStatus,
  type PhotoboothTemplate,
  type TemplateId,
} from "@/lib/photobooth";

const subscribeNoop = () => () => {};

export interface StripPreviewPanelProps {
  templates: PhotoboothTemplate[];
  template: PhotoboothTemplate;
  onTemplateChange: (templateId: TemplateId) => void;
  photos: Array<CapturedPhoto | null>;
  candidPhotos: CandidPhoto[];
  frameTheme: FrameThemeId;
  recentFrames: FrameThemeId[];
  onFrameThemeChange: (themeId: FrameThemeId) => void;
  filterId: FilterId;
  onFilterChange: (filterId: FilterId) => void;
  filmGrain: boolean;
  onFilmGrainChange: (enabled: boolean) => void;
  caption: string;
  onCaptionChange: (caption: string) => void;
  showDateStamp: boolean;
  onShowDateStampChange: (show: boolean) => void;
  hideOverlayText: boolean;
  onHideOverlayTextChange: (hide: boolean) => void;
  customOverlayUrl: string | null;
  customOverlayName: string | null;
  onUploadCustomOverlay: (file: File) => void;
  onClearCustomOverlay: () => void;
  onFlipSlot: (slotIndex: number) => void;
  onSwapSlots: (indexA: number, indexB: number) => void;
  onReplaceSlotPhoto: (slotIndex: number, photo: CapturedPhoto) => void;
  onRetakeSlotInBooth: (slotIndex: number) => void;
  onBackToBooth: () => void;
  onOpenGallery: () => void;
  onStartNewSession: () => void;
  onOpenCandidModal: () => void;
  onAutoSaveStrip: (exportCanvas: HTMLCanvasElement) => Promise<void>;
  onSaveStripGif?: (gifBlob: Blob) => Promise<void>;
  galleryToast: string | null;
  printRevealKey: number;
  sessionTimestamp: Date | null;
}

function DesignThumbnail({
  template,
  theme,
}: {
  template: PhotoboothTemplate;
  theme: FrameTheme;
}) {
  const thumbRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = thumbRef.current;
    if (!canvas) return;
    renderPhotostrip(canvas, {
      template,
      photos: Array.from({ length: template.slotCount }, () => null),
      frameTheme: theme.id,
      filter: "original",
      filmGrain: false,
      caption: "",
      timestamp: new Date(2026, 11, 3, 12, 0),
      showDateStamp: false,
      scale: 0.14,
    });
  }, [template, theme.id]);

  return (
    <canvas
      ref={thumbRef}
      aria-hidden="true"
      className={`shrink-0 rounded-[2px] border border-[var(--studio-border)] ${
        template.id === "polaroid"
          ? "h-12 w-10"
          : template.id === "grid-2x2"
            ? "h-12 w-9"
            : "h-14 w-[19px]"
      }`}
    />
  );
}

export function StripPreviewPanel({
  templates,
  template,
  onTemplateChange,
  photos,
  candidPhotos,
  frameTheme,
  recentFrames,
  onFrameThemeChange,
  filterId,
  onFilterChange,
  filmGrain,
  onFilmGrainChange,
  caption,
  onCaptionChange,
  showDateStamp,
  onShowDateStampChange,
  hideOverlayText,
  onHideOverlayTextChange,
  customOverlayUrl,
  customOverlayName,
  onUploadCustomOverlay,
  onClearCustomOverlay,
  onFlipSlot,
  onSwapSlots,
  onReplaceSlotPhoto,
  onRetakeSlotInBooth,
  onBackToBooth,
  onOpenGallery,
  onStartNewSession,
  onOpenCandidModal,
  onAutoSaveStrip,
  onSaveStripGif,
  galleryToast,
  printRevealKey,
  sessionTimestamp,
}: StripPreviewPanelProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayFileInputRef = useRef<HTMLInputElement | null>(null);
  const slotReplaceInputRef = useRef<HTMLInputElement | null>(null);
  const slotReplaceTargetRef = useRef<number>(0);

  const activeTheme = getFrameTheme(frameTheme);
  const activeFilter = getFilterPreset(filterId);

  const [previewMode, setPreviewMode] = useState<"foto" | "gif">("foto");
  const [frameTab, setFrameTab] = useState<"color" | "design">(
    activeTheme.kind === "solid" ? "color" : "design"
  );
  const [designFilter, setDesignFilter] = useState<"all" | "graphic" | "overlay">(
    "all"
  );
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingGif, setIsExportingGif] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [gifSuccess, setGifSuccess] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [printImageUrl, setPrintImageUrl] = useState<string | null>(null);
  const [gifPreviewState, setGifPreviewState] = useState<{
    url: string | null;
    loading: boolean;
  }>({ url: null, loading: false });
  const [loadedOverlay, setLoadedOverlay] = useState<{
    url: string;
    ok: boolean;
  } | null>(null);

  const canShare = useSyncExternalStore(
    subscribeNoop,
    () => canNativeShareFiles("image/png"),
    () => false
  );

  const visiblePhotos = useMemo(
    () => photos.slice(0, template.slotCount),
    [photos, template.slotCount]
  );
  const capturedCount = visiblePhotos.filter(Boolean).length;
  const isComplete = capturedCount >= template.slotCount;
  const canAnimateGif = useMemo(
    () => isComplete && canAnimateStripGif(template, visiblePhotos),
    [isComplete, template, visiblePhotos]
  );
  const effectivePreviewMode = canAnimateGif ? previewMode : "foto";
  const overlayThemes = useMemo(() => listOverlayThemes(), []);

  const activeOverlayUrl = resolveThemeOverlayUrl(
    activeTheme,
    template.id,
    customOverlayUrl
  );

  const overlayStatus: OverlayLoadStatus = !activeOverlayUrl
    ? "idle"
    : loadedOverlay?.url !== activeOverlayUrl
      ? "loading"
      : loadedOverlay.ok
        ? "loaded"
        : "error";

  useEffect(() => {
    if (!activeOverlayUrl) return;
    let cancelled = false;

    void ensureOverlayImage(activeOverlayUrl).then((img) => {
      if (cancelled) return;
      setLoadedOverlay({ url: activeOverlayUrl, ok: Boolean(img) });
    });

    return () => {
      cancelled = true;
    };
  }, [activeOverlayUrl]);

  const effectiveHideTypography =
    activeTheme.kind === "overlay" ? hideOverlayText : false;

  // Render scaled crisp live preview in Foto mode
  useEffect(() => {
    if (effectivePreviewMode !== "foto") return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    const previewScale =
      template.id === "polaroid"
        ? 0.44
        : template.id === "grid-2x2"
          ? 0.34
          : 0.36;

    renderPhotostrip(canvas, {
      template,
      photos: visiblePhotos,
      frameTheme,
      filter: filterId,
      filmGrain,
      caption,
      timestamp: sessionTimestamp ?? new Date(2026, 0, 1, 12, 0),
      showDateStamp,
      hideTypography: effectiveHideTypography,
      customOverlayUrl,
      scale: previewScale,
    });
  }, [
    caption,
    customOverlayUrl,
    effectiveHideTypography,
    effectivePreviewMode,
    filmGrain,
    filterId,
    frameTheme,
    loadedOverlay,
    sessionTimestamp,
    showDateStamp,
    template,
    visiblePhotos,
  ]);

  // Auto-save completed strip/polaroid into local IndexedDB gallery (debounced & deduplicated per session)
  const onAutoSaveRef = useRef(onAutoSaveStrip);
  useEffect(() => {
    onAutoSaveRef.current = onAutoSaveStrip;
  }, [onAutoSaveStrip]);

  useEffect(() => {
    if (!isComplete) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      const exportCanvas = document.createElement("canvas");
      void renderPhotostripAsync(exportCanvas, {
        template,
        photos: visiblePhotos,
        frameTheme,
        filter: filterId,
        filmGrain,
        caption,
        timestamp: sessionTimestamp ?? new Date(),
        showDateStamp,
        hideTypography: effectiveHideTypography,
        customOverlayUrl,
        scale: 1,
      }).then(() => {
        if (!cancelled) {
          void onAutoSaveRef.current(exportCanvas);
        }
      });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    caption,
    customOverlayUrl,
    effectiveHideTypography,
    filmGrain,
    filterId,
    frameTheme,
    isComplete,
    loadedOverlay,
    sessionTimestamp,
    showDateStamp,
    template,
    visiblePhotos,
  ]);

  // Generate & revoke animated GIF preview URL when GIF preview tab is active
  useEffect(() => {
    if (effectivePreviewMode !== "gif" || !canAnimateGif) return;
    let cancelled = false;
    let createdUrl: string | null = null;

    queueMicrotask(() => {
      if (!cancelled) {
        setGifPreviewState((prev) => ({ ...prev, loading: true }));
      }
    });

    void generateAnimatedStripGifBlob({
      template,
      photos: visiblePhotos,
      frameTheme,
      filter: filterId,
      filmGrain,
      caption,
      timestamp: sessionTimestamp ?? new Date(2026, 0, 1, 12, 0),
      showDateStamp,
      hideTypography: effectiveHideTypography,
      customOverlayUrl,
    })
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setGifPreviewState({ url: createdUrl, loading: false });
      })
      .catch(() => {
        if (!cancelled) {
          setGifPreviewState({ url: null, loading: false });
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [
    canAnimateGif,
    caption,
    customOverlayUrl,
    effectiveHideTypography,
    effectivePreviewMode,
    filmGrain,
    filterId,
    frameTheme,
    loadedOverlay,
    sessionTimestamp,
    showDateStamp,
    template,
    visiblePhotos,
  ]);

  const renderMasterExportCanvas = async (): Promise<HTMLCanvasElement> => {
    const exportCanvas = document.createElement("canvas");
    await renderPhotostripAsync(exportCanvas, {
      template,
      photos: visiblePhotos,
      frameTheme,
      filter: filterId,
      filmGrain,
      caption,
      timestamp: sessionTimestamp ?? new Date(),
      showDateStamp,
      hideTypography: effectiveHideTypography,
      customOverlayUrl,
      scale: 1,
    });
    return exportCanvas;
  };

  const handleDownloadPng = async () => {
    if (!isComplete || isExporting) return;

    setIsExporting(true);
    setExportError(null);

    try {
      const exportCanvas = await renderMasterExportCanvas();
      await onAutoSaveStrip(exportCanvas);
      await exportStrip(exportCanvas, {
        templateId: template.id,
        frameTheme,
        filter: filterId,
        download: true,
      });

      setExportSuccess(true);
      window.setTimeout(() => setExportSuccess(false), 2200);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Gagal mengekspor PNG."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrintDirect = async () => {
    if (!isComplete || isPrinting) return;

    setIsPrinting(true);
    setExportError(null);

    try {
      const exportCanvas = await renderMasterExportCanvas();
      const dataUrl = exportCanvas.toDataURL("image/png");
      setPrintImageUrl(dataUrl);

      await new Promise<void>((resolve) => {
        const probe = new Image();
        probe.onload = () => resolve();
        probe.onerror = () => resolve();
        probe.src = dataUrl;
      });

      window.setTimeout(() => {
        window.print();
      }, 60);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Gagal menyiapkan cetak strip."
      );
    } finally {
      setIsPrinting(false);
    }
  };

  const handleDownloadGif = async () => {
    if (!isComplete || !canAnimateGif || isExportingGif) return;

    setIsExportingGif(true);
    setExportError(null);

    try {
      const gifBlob = await generateAnimatedStripGifBlob({
        template,
        photos: visiblePhotos,
        frameTheme,
        filter: filterId,
        filmGrain,
        caption,
        timestamp: sessionTimestamp ?? new Date(),
        showDateStamp,
        hideTypography: effectiveHideTypography,
        customOverlayUrl,
      });

      await onSaveStripGif?.(gifBlob);
      triggerBlobDownload(gifBlob, buildAnimatedGifFilename(template.id));
      setGifSuccess(true);
      window.setTimeout(() => setGifSuccess(false), 2200);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Gagal membuat Animated GIF."
      );
    } finally {
      setIsExportingGif(false);
    }
  };

  const handleShareStrip = async () => {
    if (!isComplete || isSharing) return;

    setIsSharing(true);
    setExportError(null);

    try {
      const exportCanvas = await renderMasterExportCanvas();
      await shareStripPng(exportCanvas, {
        templateId: template.id,
        title: "Bidikin Photostrip",
      });
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Gagal membuka menu berbagi."
      );
    } finally {
      setIsSharing(false);
    }
  };

  const handleDownloadSlotGuide = async () => {
    try {
      const guideCanvas = generateSlotGuideCanvas(template);
      await downloadPNG(guideCanvas, buildSlotGuideFilename(template.id));
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Gagal mengekspor slot guide."
      );
    }
  };

  const handleOverlayFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onUploadCustomOverlay(file);
    setFrameTab("design");
    e.target.value = "";
  };

  const handleSlotReplaceFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const photo = await loadPhotoFromFile(file, slotReplaceTargetRef.current);
      onReplaceSlotPhoto(slotReplaceTargetRef.current, photo);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Gagal mengganti foto slot."
      );
    }
  };

  const isVerticalStrip = template.id === "strip-3" || template.id === "strip-4";
  const expectedDimText = `${template.dimensions.width}×${template.dimensions.height} PNG transparent`;
  const recentThemeObjects = recentFrames
    .map((id) => getFrameTheme(id))
    .filter((t) => t.id !== "custom-upload");

  return (
    <>
      {/* Dedicated Print-Only Full-Resolution Strip Sheet */}
      {printImageUrl && (
        <div className="print-only-sheet" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={printImageUrl}
            alt="Bidikin print output"
            className="max-h-[90vh] w-auto object-contain"
          />
        </div>
      )}

      <div className="no-print flex min-h-dvh flex-col bg-[var(--studio-bg)] text-[var(--studio-ink)]">
        <input
          ref={slotReplaceInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleSlotReplaceFileChange(e)}
          className="sr-only"
          aria-label="Ganti foto slot dari perangkat"
        />

        {/* Stage 3 Top Bar */}
        <header className="border-b border-[var(--studio-border)] bg-[var(--studio-bg)]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={onBackToBooth}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--studio-muted)] transition-colors hover:bg-[var(--studio-well)] hover:text-[var(--studio-ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali ke Kamera</span>
            </button>

            <div
              role="group"
              aria-label="Layout cetak"
              className="order-3 flex w-full items-center justify-center gap-1 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] p-0.5 sm:order-2 sm:w-auto"
            >
              {templates.map((item) => {
                const active = item.id === template.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onTemplateChange(item.id)}
                    aria-pressed={active}
                    className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors sm:flex-initial ${
                      active
                        ? "bg-[var(--studio-elevated)] text-[var(--studio-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                        : "text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                    }`}
                  >
                    {item.name}
                  </button>
                );
              })}
            </div>

            <div className="order-2 flex items-center gap-1.5 sm:order-3">
              <button
                type="button"
                onClick={onOpenGallery}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)]"
              >
                <Images className="h-3.5 w-3.5 text-[var(--studio-muted)]" />
                <span>Galeri</span>
              </button>

              <button
                type="button"
                onClick={onStartNewSession}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[var(--studio-muted)]" />
                <span className="hidden sm:inline">Sesi Baru</span>
              </button>
            </div>
          </div>
        </header>

        {/* Stage 3 Two-Column Studio */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(360px,1.05fr)]">
            {/* LEFT COLUMN: Print Preview & Export Actions */}
            <section
              aria-label="Pratinjau dan ekspor hasil"
              className="flex flex-col gap-4 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs font-semibold tracking-wide uppercase">
                      Hasil Cetak Studio
                    </h2>
                    {galleryToast && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2 py-0.5 font-mono text-[10px] font-medium">
                        <Check className="h-3 w-3 text-emerald-500" />
                        <span>{galleryToast}</span>
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[11px] text-[var(--studio-muted)]">
                    {template.name} · {template.dimensions.width} ×{" "}
                    {template.dimensions.height} PX
                  </p>
                </div>

                {/* Foto | GIF Preview Switcher */}
                <div
                  role="tablist"
                  aria-label="Mode pratinjau"
                  className="inline-flex rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectivePreviewMode === "foto"}
                    onClick={() => setPreviewMode("foto")}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      effectivePreviewMode === "foto"
                        ? "bg-[var(--studio-elevated)] text-[var(--studio-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                        : "text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                    }`}
                  >
                    Foto
                  </button>
                  <button
                    type="button"
                    role="tab"
                    disabled={!canAnimateGif}
                    aria-selected={effectivePreviewMode === "gif"}
                    title={
                      canAnimateGif
                        ? "Pratinjau animasi GIF"
                        : "Live GIF untuk Polaroid butuh jepretan kamera"
                    }
                    onClick={() => setPreviewMode("gif")}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      effectivePreviewMode === "gif"
                        ? "bg-[var(--studio-elevated)] text-[var(--studio-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                        : "text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                    }`}
                  >
                    GIF
                  </button>
                </div>
              </div>

              {/* Paper Print Reveal Stage */}
              <div className="flex min-h-[340px] items-center justify-center overflow-hidden rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] p-5">
                <div key={printRevealKey} className="print-slide-reveal">
                  {effectivePreviewMode === "foto" ? (
                    <canvas
                      ref={previewCanvasRef}
                      aria-label="Bidikin live photostrip canvas preview"
                      className={`h-auto w-full rounded-[2px] shadow-[0_18px_38px_-16px_rgba(0,0,0,0.42)] ${
                        isVerticalStrip
                          ? "max-w-[205px]"
                          : template.id === "polaroid"
                            ? "max-w-[280px]"
                            : "max-w-[300px]"
                      }`}
                    />
                  ) : gifPreviewState.loading ? (
                    <div className="flex flex-col items-center gap-2 py-16 text-xs text-[var(--studio-muted)]">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>Menyusun animasi GIF…</span>
                    </div>
                  ) : gifPreviewState.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={gifPreviewState.url}
                      alt="Bidikin animated GIF preview"
                      className={`h-auto w-full rounded-[2px] shadow-[0_18px_38px_-16px_rgba(0,0,0,0.42)] ${
                        isVerticalStrip
                          ? "max-w-[205px]"
                          : template.id === "polaroid"
                            ? "max-w-[280px]"
                            : "max-w-[300px]"
                      }`}
                    />
                  ) : (
                    <p className="text-xs text-[var(--studio-muted)]">
                      Pratinjau GIF tidak tersedia.
                    </p>
                  )}
                </div>
              </div>

              {/* Behind the Scenes (Candid) Entry */}
              {candidPhotos.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenCandidModal}
                  className="inline-flex items-center justify-between rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3.5 py-2.5 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Film className="h-3.5 w-3.5 text-[var(--studio-accent)]" />
                    <span>Behind the Scenes (Candid)</span>
                  </span>
                  <span className="rounded bg-[var(--studio-btn-bg)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--studio-btn-ink)]">
                    {candidPhotos.length}
                  </span>
                </button>
              )}

              {/* Primary Export & Print Actions */}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={!isComplete || isExporting}
                  onClick={() => void handleDownloadPng()}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--studio-btn-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--studio-btn-ink)] transition-colors hover:bg-[var(--studio-btn-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isExporting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Merender {template.subtitle}…</span>
                    </>
                  ) : exportSuccess ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" />
                      <span>PNG Tersimpan</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" />
                      <span>Download PNG</span>
                    </>
                  )}
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!isComplete || isPrinting}
                    onClick={() => void handlePrintDirect()}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-2 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print Langsung</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isComplete || !canAnimateGif || isExportingGif}
                    title={
                      !isComplete || canAnimateGif
                        ? "Unduh dan simpan Animated GIF ke Galeri"
                        : "Live GIF butuh jepretan langsung dari kamera"
                    }
                    onClick={() => void handleDownloadGif()}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-2 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isExportingGif ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Membuat GIF…</span>
                      </>
                    ) : gifSuccess ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        <span>GIF Tersimpan</span>
                      </>
                    ) : (
                      <>
                        <Film className="h-3.5 w-3.5" />
                        <span>Export Animated GIF</span>
                      </>
                    )}
                  </button>
                </div>

                <div
                  className={`grid gap-2 ${
                    canShare ? "grid-cols-2" : "grid-cols-1"
                  }`}
                >
                  {canShare && (
                    <button
                      type="button"
                      disabled={!isComplete || isSharing}
                      onClick={() => void handleShareStrip()}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-2 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Share PNG</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onStartNewSession}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] px-3 py-2 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well-alt)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Sesi Baru / Foto Ulang</span>
                  </button>
                </div>

                {!isComplete ? (
                  <p className="text-center text-[11px] text-[var(--studio-muted)]">
                    Lengkapi {template.slotCount - capturedCount} slot tersisa
                    untuk mengaktifkan ekspor penuh.
                  </p>
                ) : (
                  !canAnimateGif && (
                    <p className="text-center text-[11px] text-[var(--studio-muted)]">
                      Live GIF butuh jepretan kamera (Polaroid dari galeri hanya statis).
                    </p>
                  )
                )}

                {exportError && (
                  <p
                    role="alert"
                    className="rounded border border-[#D94826]/30 bg-[#D94826]/10 px-2.5 py-1.5 text-xs text-[var(--studio-accent)]"
                  >
                    {exportError}
                  </p>
                )}
              </div>
            </section>

            {/* RIGHT COLUMN: Customization & Slot Controls */}
            <section
              aria-label="Kustomisasi frame dan slot foto"
              className="flex flex-col gap-4"
            >
              {/* Frame Selector Card */}
              <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4">
                {recentThemeObjects.length > 0 && (
                  <div className="mb-3.5 border-b border-[var(--studio-border)] pb-3">
                    <span className="mb-2 block font-mono text-[10px] font-semibold tracking-wider text-[var(--studio-muted)] uppercase">
                      Terakhir Dipakai
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {recentThemeObjects.map((item) => {
                        const active = item.id === frameTheme;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onFrameThemeChange(item.id)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              active
                                ? "border-[var(--studio-btn-bg)] bg-[var(--studio-btn-bg)] text-[var(--studio-btn-ink)]"
                                : "border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)]"
                            }`}
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-black/20"
                              style={{ backgroundColor: item.swatchHex }}
                            />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold tracking-wide uppercase">
                      Frame
                    </span>
                    <p className="text-[11px] text-[var(--studio-muted)]">
                      {activeTheme.label}
                    </p>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Mode frame"
                    className="inline-flex rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={frameTab === "color"}
                      onClick={() => setFrameTab("color")}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        frameTab === "color"
                          ? "bg-[var(--studio-elevated)] text-[var(--studio-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                          : "text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                      }`}
                    >
                      Color
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={frameTab === "design"}
                      onClick={() => setFrameTab("design")}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        frameTab === "design"
                          ? "bg-[var(--studio-elevated)] text-[var(--studio-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                          : "text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                      }`}
                    >
                      Design
                    </button>
                  </div>
                </div>

                {frameTab === "color" ? (
                  <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                    {SOLID_THEME_LIST.map((theme) => {
                      const selected = theme.id === frameTheme;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => onFrameThemeChange(theme.id)}
                          aria-label={`Warna frame: ${theme.label}`}
                          aria-pressed={selected}
                          title={theme.label}
                          className={`relative h-8 w-8 rounded-full border transition-transform ${
                            selected
                              ? "scale-105 border-[var(--studio-ink)] ring-2 ring-[var(--studio-ink)] ring-offset-2 ring-offset-[var(--studio-surface)]"
                              : "border-[var(--studio-border-strong)] hover:scale-105"
                          }`}
                          style={{ backgroundColor: theme.swatchHex }}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: "all", label: "Semua" },
                          { id: "graphic", label: "Grafis" },
                          { id: "overlay", label: "Overlay PNG" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setDesignFilter(tab.id)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            designFilter === tab.id
                              ? "bg-[var(--studio-btn-bg)] text-[var(--studio-btn-ink)]"
                              : "bg-[var(--studio-well)] text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {designFilter !== "overlay" && (
                      <div className="grid grid-cols-2 gap-2">
                        {GRAPHIC_THEME_LIST.map((theme) => {
                          const selected = theme.id === frameTheme;
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              onClick={() => onFrameThemeChange(theme.id)}
                              aria-pressed={selected}
                              className={`flex items-center gap-2 rounded-lg border p-2 text-left transition-colors ${
                                selected
                                  ? "border-[var(--studio-ink)] bg-[var(--studio-elevated)] ring-1 ring-[var(--studio-ink)]"
                                  : "border-[var(--studio-border)] bg-[var(--studio-elevated)] hover:bg-[var(--studio-well)]"
                              }`}
                            >
                              <DesignThumbnail
                                template={template}
                                theme={theme}
                              />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold">
                                  {theme.label}
                                </div>
                                <div className="line-clamp-2 text-[10px] leading-tight text-[var(--studio-muted)]">
                                  {theme.description}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {designFilter !== "graphic" && overlayThemes.length > 0 && (
                      <div className="grid grid-cols-2 gap-2">
                        {overlayThemes.map((theme) => {
                          const selected = theme.id === frameTheme;
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              onClick={() => onFrameThemeChange(theme.id)}
                              aria-pressed={selected}
                              className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                                selected
                                  ? "border-[var(--studio-btn-bg)] bg-[var(--studio-btn-bg)] text-[var(--studio-btn-ink)]"
                                  : "border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)]"
                              }`}
                            >
                              <span className="truncate">{theme.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {designFilter !== "graphic" && (
                      <div className="rounded-lg border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-elevated)] p-2.5">
                        <input
                          ref={overlayFileInputRef}
                          type="file"
                          accept="image/png"
                          onChange={handleOverlayFileChange}
                          className="sr-only"
                          aria-label="Upload frame PNG transparan"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => overlayFileInputRef.current?.click()}
                            title={`Ukuran: ${expectedDimText}`}
                            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--studio-border)] bg-[var(--studio-bg)] px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--studio-well)]"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>Upload Frame (.PNG)</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleDownloadSlotGuide()}
                            title="Unduh panduan posisi slot PNG transparan untuk Figma/Canva"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--studio-muted)] underline decoration-[var(--studio-border-strong)] underline-offset-2 transition-colors hover:text-[var(--studio-ink)]"
                          >
                            <FileDown className="h-3 w-3" />
                            <span>Download Slot Guide</span>
                          </button>
                        </div>

                        <p className="mt-1.5 font-mono text-[10px] text-[var(--studio-muted)]">
                          {expectedDimText}
                        </p>

                        {customOverlayUrl && (
                          <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-[var(--studio-border)] bg-[var(--studio-bg)] px-2.5 py-1.5">
                            <button
                              type="button"
                              onClick={() => onFrameThemeChange("custom-upload")}
                              className="min-w-0 flex-1 truncate text-left text-[11px] font-medium"
                            >
                              {frameTheme === "custom-upload" ? "Aktif: " : ""}
                              {customOverlayName ?? "bidikin-frame.png"}
                            </button>
                            <button
                              type="button"
                              onClick={onClearCustomOverlay}
                              aria-label="Hapus overlay kustom"
                              title="Hapus overlay kustom"
                              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--studio-muted)] transition-colors hover:bg-[var(--studio-well)] hover:text-[var(--studio-ink)]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        {overlayStatus === "error" && (
                          <p className="mt-1.5 text-[11px] text-[var(--studio-accent)]">
                            Gagal memuat PNG overlay. Kembali ke frame dasar.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Strip Details Card */}
              <div className="flex flex-col gap-3.5 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4">
                <span className="text-xs font-semibold tracking-wide uppercase">
                  Detail Strip &amp; Filter
                </span>

                <div className="flex flex-wrap gap-1.5">
                  {FILTER_PRESET_LIST.map((preset) => {
                    const active = preset.id === filterId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onFilterChange(preset.id)}
                        aria-pressed={active}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? "border-[var(--studio-btn-bg)] bg-[var(--studio-btn-bg)] text-[var(--studio-btn-ink)]"
                            : "border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="strip-caption-input"
                      className="text-xs font-medium"
                    >
                      Caption Strip
                    </label>
                    <span className="font-mono text-[10px] text-[var(--studio-muted)]">
                      {caption.length}/32
                    </span>
                  </div>
                  <input
                    id="strip-caption-input"
                    type="text"
                    maxLength={32}
                    value={caption}
                    onChange={(e) => onCaptionChange(e.target.value)}
                    placeholder={template.defaultCaption}
                    disabled={effectiveHideTypography}
                    className="w-full rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-2 text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-muted)] focus:border-[var(--studio-ink)] focus:outline-none disabled:opacity-55"
                  />
                </div>

                <div className="flex flex-col gap-2 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] p-3">
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-[var(--studio-muted)]" />
                      <span className="text-xs font-medium">
                        Subtle film grain
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={filmGrain}
                      onChange={(e) => onFilmGrainChange(e.target.checked)}
                      className="h-4 w-4 accent-[var(--studio-ink)]"
                    />
                  </label>

                  <div className="h-px bg-[var(--studio-border)]" />

                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <div className="flex flex-col">
                      <span className="text-xs font-medium">Date stamp</span>
                      <span className="font-mono text-[10px] text-[var(--studio-muted)]">
                        {sessionTimestamp
                          ? formatStripTimestamp(sessionTimestamp)
                          : "----.--.-- · --:--"}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={showDateStamp}
                      disabled={effectiveHideTypography}
                      onChange={(e) => onShowDateStampChange(e.target.checked)}
                      className="h-4 w-4 accent-[var(--studio-ink)] disabled:opacity-50"
                    />
                  </label>

                  {activeTheme.kind === "overlay" && (
                    <>
                      <div className="h-px bg-[var(--studio-border)]" />
                      <label className="flex cursor-pointer items-center justify-between gap-3">
                        <div className="flex flex-col">
                          <span className="text-xs font-medium">
                            Sembunyikan teks strip
                          </span>
                          <span className="text-[10px] text-[var(--studio-muted)]">
                            Aktifkan jika overlay PNG sudah memiliki teks
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={hideOverlayText}
                          onChange={(e) =>
                            onHideOverlayTextChange(e.target.checked)
                          }
                          className="h-4 w-4 accent-[var(--studio-ink)]"
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>

              {/* Photo Slot Controls Card (FOTO) */}
              <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wide uppercase">
                    FOTO
                  </span>
                  <span className="font-mono text-[11px] text-[var(--studio-muted)]">
                    {capturedCount} / {template.slotCount} terisi
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  {template.slots.map((slot) => {
                    const photo = visiblePhotos[slot.index] ?? null;
                    const canMoveUp = slot.index > 0 && template.slotCount > 1;
                    const canMoveDown =
                      slot.index < template.slotCount - 1 &&
                      template.slotCount > 1;

                    return (
                      <div
                        key={slot.index}
                        className="flex items-center justify-between gap-2.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] p-2"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="relative h-11 w-14 shrink-0 overflow-hidden rounded border border-[var(--studio-border)] bg-[var(--studio-well)]">
                            {photo ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={photo.thumbnailUrl}
                                alt={`Bidikin slot ${slot.index + 1}`}
                                className="h-full w-full object-cover"
                                style={{
                                  transform: photo.flipped
                                    ? "scaleX(-1)"
                                    : "none",
                                  filter: activeFilter.cssFilter,
                                }}
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center font-mono text-[11px] text-[var(--studio-muted)]">
                                {String(slot.index + 1).padStart(2, "0")}
                              </div>
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="font-mono text-xs font-semibold">
                              Slot {String(slot.index + 1).padStart(2, "0")}
                            </div>
                            <div className="text-[11px] text-[var(--studio-muted)]">
                              {photo
                                ? photo.flipped
                                  ? "Terbalik horizontal"
                                  : "Siap cetak"
                                : "Belum terisi"}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {photo && (
                            <button
                              type="button"
                              onClick={() => onFlipSlot(slot.index)}
                              aria-pressed={Boolean(photo.flipped)}
                              title="Flip horizontal slot ini"
                              aria-label={`Flip horizontal slot ${slot.index + 1}`}
                              className={`inline-flex h-7 w-7 items-center justify-center rounded border text-xs transition-colors ${
                                photo.flipped
                                  ? "border-[var(--studio-btn-bg)] bg-[var(--studio-btn-bg)] text-[var(--studio-btn-ink)]"
                                  : "border-[var(--studio-border)] bg-[var(--studio-bg)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)]"
                              }`}
                            >
                              <FlipHorizontal2 className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {template.slotCount > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={!canMoveUp}
                                onClick={() =>
                                  onSwapSlots(slot.index, slot.index - 1)
                                }
                                title="Naikkan urutan"
                                aria-label={`Naikkan slot ${slot.index + 1}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--studio-border)] bg-[var(--studio-bg)] text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={!canMoveDown}
                                onClick={() =>
                                  onSwapSlots(slot.index, slot.index + 1)
                                }
                                title="Turunkan urutan"
                                aria-label={`Turunkan slot ${slot.index + 1}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--studio-border)] bg-[var(--studio-bg)] text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => onRetakeSlotInBooth(slot.index)}
                            title="Bidik ulang dengan kamera"
                            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--studio-border)] bg-[var(--studio-bg)] px-2 text-[11px] font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span className="hidden sm:inline">Retake</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              slotReplaceTargetRef.current = slot.index;
                              slotReplaceInputRef.current?.click();
                            }}
                            title="Ganti foto dari galeri"
                            aria-label={`Upload foto pengganti slot ${slot.index + 1}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--studio-border)] bg-[var(--studio-bg)] text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)]"
                          >
                            <Upload className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        </main>
      </div>
    </>
  );
}

export { StripPreviewPanel as PrintStudio };
