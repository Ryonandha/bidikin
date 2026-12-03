"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Check,
  Download,
  FileDown,
  Film,
  Loader2,
  Share2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  buildAnimatedGifFilename,
  buildSlotGuideFilename,
  canNativeShareFiles,
  downloadPNG,
  ensureOverlayImage,
  exportStrip,
  formatStripTimestamp,
  generateAnimatedStripGifBlob,
  generateSlotGuideCanvas,
  getFrameTheme,
  GRAPHIC_THEME_LIST,
  listOverlayThemes,
  renderPhotostrip,
  renderPhotostripAsync,
  resolveThemeOverlayUrl,
  shareStripPng,
  SOLID_THEME_LIST,
  triggerBlobDownload,
  type CapturedPhoto,
  type FilterId,
  type FrameTheme,
  type FrameThemeId,
  type OverlayLoadStatus,
  type PhotoboothTemplate,
} from "@/lib/photobooth";

const subscribeNoop = () => () => {};

export interface StripPreviewPanelProps {
  template: PhotoboothTemplate;
  photos: Array<CapturedPhoto | null>;
  frameTheme: FrameThemeId;
  onFrameThemeChange: (themeId: FrameThemeId) => void;
  filterId: FilterId;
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
      photos: [null, null, null, null],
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
      className={`shrink-0 rounded-[2px] border border-[#E5E2DC] ${
        template.id === "grid-2x2" ? "h-12 w-9" : "h-14 w-[19px]"
      }`}
    />
  );
}

export function StripPreviewPanel({
  template,
  photos,
  frameTheme,
  onFrameThemeChange,
  filterId,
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
  sessionTimestamp,
}: StripPreviewPanelProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeTheme = getFrameTheme(frameTheme);
  const [frameTab, setFrameTab] = useState<"color" | "design">(
    activeTheme.kind === "solid" ? "color" : "design"
  );
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingGif, setIsExportingGif] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [gifSuccess, setGifSuccess] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [loadedOverlay, setLoadedOverlay] = useState<{
    url: string;
    ok: boolean;
  } | null>(null);

  const canShare = useSyncExternalStore(
    subscribeNoop,
    () => canNativeShareFiles(),
    () => false
  );

  const capturedCount = photos.filter(Boolean).length;
  const isComplete = capturedCount >= template.slotCount;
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

  // Preload & decode active PNG overlay asynchronously without synchronous setState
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

  // Render scaled crisp live preview whenever strip state or decoded overlay changes
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    const previewScale = template.id === "grid-2x2" ? 0.34 : 0.36;
    renderPhotostrip(canvas, {
      template,
      photos,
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
    filmGrain,
    filterId,
    frameTheme,
    loadedOverlay,
    photos,
    sessionTimestamp,
    showDateStamp,
    template,
  ]);

  const handleDownloadPng = async () => {
    if (!isComplete || isExporting) return;

    setIsExporting(true);
    setExportError(null);

    try {
      const exportCanvas = document.createElement("canvas");
      await renderPhotostripAsync(exportCanvas, {
        template,
        photos,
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
        err instanceof Error ? err.message : "Unable to export PNG."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadSlotGuide = async () => {
    try {
      const guideCanvas = generateSlotGuideCanvas(template);
      await downloadPNG(guideCanvas, buildSlotGuideFilename(template.id));
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Unable to export slot guide."
      );
    }
  };

  const handleDownloadGif = async () => {
    if (!isComplete || isExportingGif) return;

    setIsExportingGif(true);
    setExportError(null);

    try {
      const gifBlob = await generateAnimatedStripGifBlob({
        template,
        photos,
        frameTheme,
        filter: filterId,
        filmGrain,
        caption,
        timestamp: sessionTimestamp ?? new Date(),
        showDateStamp,
        hideTypography: effectiveHideTypography,
        customOverlayUrl,
      });

      triggerBlobDownload(gifBlob, buildAnimatedGifFilename(template.id));
      setGifSuccess(true);
      window.setTimeout(() => setGifSuccess(false), 2200);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Unable to encode animated GIF."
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
      const exportCanvas = document.createElement("canvas");
      await renderPhotostripAsync(exportCanvas, {
        template,
        photos,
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

      await shareStripPng(exportCanvas, {
        templateId: template.id,
        title: "Bidikin Photostrip",
      });
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Unable to open share sheet."
      );
    } finally {
      setIsSharing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onUploadCustomOverlay(file);
    setFrameTab("design");
    e.target.value = "";
  };

  const isVerticalStrip = template.id !== "grid-2x2";
  const expectedDimText = `${template.dimensions.width}×${template.dimensions.height} PNG transparent`;

  return (
    <aside
      aria-label="Live Strip Preview and Customization"
      className="flex flex-col gap-3.5"
    >
      <div className="rounded-xl border border-[#E5E2DC] bg-[#FBFBF9] p-3.5 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold tracking-wide text-[#18181B] uppercase">
              Print Preview
            </h2>
            <p className="font-mono text-[11px] text-[#6B6B70]">
              {template.dimensions.width} × {template.dimensions.height} PNG
            </p>
          </div>
          <span className="rounded border border-[#E5E2DC] bg-[#F3F1EB] px-2 py-1 font-mono text-[11px] font-medium text-[#18181B]">
            {String(capturedCount).padStart(2, "0")} /{" "}
            {String(template.slotCount).padStart(2, "0")}
          </span>
        </div>

        {/* Adaptive 2-part sublayout: tall strip beside controls on wide screens */}
        <div
          className={`grid gap-4 ${
            isVerticalStrip
              ? "grid-cols-1 sm:grid-cols-[190px_minmax(0,1fr)]"
              : "grid-cols-1"
          }`}
        >
          {/* Live Canvas Preview Stage */}
          <div className="flex items-center justify-center rounded-lg border border-[#E5E2DC] bg-[#EFECE5] p-4">
            <canvas
              ref={previewCanvasRef}
              aria-label="Bidikin live photostrip canvas preview"
              className={`h-auto w-full rounded-[2px] shadow-[0_14px_30px_-14px_rgba(24,24,27,0.28)] ${
                isVerticalStrip ? "max-w-[175px]" : "max-w-[290px]"
              }`}
            />
          </div>

          {/* Customization & Export Controls */}
          <div className="flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              {/* Frame Style Section: Color | Design Segmented Control */}
              <div>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold tracking-wide text-[#18181B] uppercase">
                      Paper Frame
                    </span>
                    <p className="text-[11px] text-[#6B6B70]">
                      {activeTheme.label}
                    </p>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Frame style mode"
                    className="inline-flex rounded-lg border border-[#E5E2DC] bg-[#EFECE5] p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={frameTab === "color"}
                      onClick={() => setFrameTab("color")}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        frameTab === "color"
                          ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(24,24,27,0.06)]"
                          : "text-[#6B6B70] hover:text-[#18181B]"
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
                          ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(24,24,27,0.06)]"
                          : "text-[#6B6B70] hover:text-[#18181B]"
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
                          aria-label={`Frame color: ${theme.label}`}
                          aria-pressed={selected}
                          title={theme.label}
                          className={`relative h-8 w-8 rounded-full border transition-transform ${
                            selected
                              ? "scale-105 border-[#18181B] ring-2 ring-[#18181B] ring-offset-2 ring-offset-[#FBFBF9]"
                              : "border-[#CFCAC0] hover:scale-105"
                          }`}
                          style={{ backgroundColor: theme.swatchHex }}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {/* Built-in Graphic Designs Grid */}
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
                                ? "border-[#18181B] bg-white ring-1 ring-[#18181B]"
                                : "border-[#E5E2DC] bg-white hover:bg-[#F3F1EB]"
                            }`}
                          >
                            <DesignThumbnail
                              template={template}
                              theme={theme}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[#18181B]">
                                {theme.label}
                              </div>
                              <div className="line-clamp-2 text-[10px] leading-tight text-[#6B6B70]">
                                {theme.description}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Registered Static Overlay Themes (if configured in public/frames/) */}
                    {overlayThemes.length > 0 && (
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
                                  ? "border-[#18181B] bg-[#18181B] text-[#F7F6F2]"
                                  : "border-[#E5E2DC] bg-white text-[#18181B] hover:bg-[#F3F1EB]"
                              }`}
                            >
                              <span className="truncate">{theme.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Custom Transparent PNG Overlay Upload + Slot Guide */}
                    <div className="rounded-lg border border-dashed border-[#D5D0C5] bg-white p-2.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png"
                        onChange={handleFileChange}
                        className="sr-only"
                        aria-label="Upload transparent PNG frame overlay"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          title={`Expected size: ${expectedDimText}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E2DC] bg-[#F7F6F2] px-2.5 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#EFECE5]"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>Upload Frame (.PNG)</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDownloadSlotGuide()}
                          title="Export transparent PNG slot box guide for Figma or Canva"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B6B70] underline decoration-[#CFCAC0] underline-offset-2 transition-colors hover:text-[#18181B]"
                        >
                          <FileDown className="h-3 w-3" />
                          <span>Download Slot Guide</span>
                        </button>
                      </div>

                      <p className="mt-1.5 font-mono text-[10px] text-[#6B6B70]">
                        {expectedDimText}
                      </p>

                      {customOverlayUrl && (
                        <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-[#E5E2DC] bg-[#F7F6F2] px-2.5 py-1.5">
                          <button
                            type="button"
                            onClick={() => onFrameThemeChange("custom-upload")}
                            className="min-w-0 flex-1 truncate text-left text-[11px] font-medium text-[#18181B]"
                          >
                            {frameTheme === "custom-upload" ? "Active: " : ""}
                            {customOverlayName ?? "custom-frame.png"}
                          </button>
                          <button
                            type="button"
                            onClick={onClearCustomOverlay}
                            aria-label="Remove custom overlay"
                            title="Remove custom overlay"
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#6B6B70] transition-colors hover:bg-[#E5E2DC] hover:text-[#18181B]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      {overlayStatus === "error" && (
                        <p className="mt-1.5 text-[11px] text-[#D94826]">
                          Could not load overlay PNG. Falling back to base frame.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Caption Input */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="strip-caption-input"
                    className="text-xs font-semibold tracking-wide text-[#18181B] uppercase"
                  >
                    Strip Caption
                  </label>
                  <span className="font-mono text-[10px] text-[#6B6B70]">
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
                  className="w-full rounded-lg border border-[#E5E2DC] bg-white px-3 py-2 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#18181B] focus:outline-none disabled:bg-[#F3F1EB] disabled:opacity-55"
                />
              </div>

              {/* Analog Finishing Switches */}
              <div className="flex flex-col gap-2 rounded-lg border border-[#E5E2DC] bg-white p-3">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-[#6B6B70]" />
                    <span className="text-xs font-medium text-[#18181B]">
                      Subtle film grain
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={filmGrain}
                    onChange={(e) => onFilmGrainChange(e.target.checked)}
                    className="h-4 w-4 accent-[#18181B]"
                  />
                </label>

                <div className="h-px bg-[#EFECE5]" />

                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div className="flex flex-col">
                    <span className="text-xs font-medium text-[#18181B]">
                      Date stamp
                    </span>
                    <span className="font-mono text-[10px] text-[#6B6B70]">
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
                    className="h-4 w-4 accent-[#18181B] disabled:opacity-50"
                  />
                </label>

                {activeTheme.kind === "overlay" && (
                  <>
                    <div className="h-px bg-[#EFECE5]" />
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <div className="flex flex-col">
                        <span className="text-xs font-medium text-[#18181B]">
                          Hide strip text
                        </span>
                        <span className="text-[10px] text-[#6B6B70]">
                          Use when PNG overlay has baked-in text
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={hideOverlayText}
                        onChange={(e) =>
                          onHideOverlayTextChange(e.target.checked)
                        }
                        className="h-4 w-4 accent-[#18181B]"
                      />
                    </label>
                  </>
                )}
              </div>
            </div>

            {/* Download PNG, Animated GIF & Native Share CTAs */}
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={!isComplete || isExporting}
                onClick={() => void handleDownloadPng()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#18181B] px-4 py-2.5 text-sm font-semibold text-[#F7F6F2] transition-colors hover:bg-[#2E2E33] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Rendering {template.subtitle}…</span>
                  </>
                ) : exportSuccess ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" />
                    <span>Downloaded PNG</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>Download PNG</span>
                  </>
                )}
              </button>

              <div
                className={`grid gap-2 ${
                  canShare ? "grid-cols-2" : "grid-cols-1"
                }`}
              >
                <button
                  type="button"
                  disabled={!isComplete || isExportingGif}
                  onClick={() => void handleDownloadGif()}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-white px-3 py-2 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#F3F1EB] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isExportingGif ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Encoding GIF…</span>
                    </>
                  ) : gifSuccess ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Saved GIF</span>
                    </>
                  ) : (
                    <>
                      <Film className="h-3.5 w-3.5" />
                      <span>Export Animated GIF</span>
                    </>
                  )}
                </button>

                {canShare && (
                  <button
                    type="button"
                    disabled={!isComplete || isSharing}
                    onClick={() => void handleShareStrip()}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-white px-3 py-2 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#F3F1EB] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isSharing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Sharing…</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="h-3.5 w-3.5" />
                        <span>Share PNG</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {!isComplete && (
                <p className="text-center text-[11px] text-[#6B6B70]">
                  Capture {template.slotCount - capturedCount} more{" "}
                  {template.slotCount - capturedCount === 1 ? "frame" : "frames"}{" "}
                  to export full-resolution strip.
                </p>
              )}

              {exportError && (
                <p
                  role="alert"
                  className="rounded border border-[#D94826]/30 bg-[#D94826]/10 px-2.5 py-1.5 text-xs text-[#9C2F15]"
                >
                  {exportError}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
