"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Download, Loader2, Sparkles } from "lucide-react";
import {
  exportStrip,
  formatStripTimestamp,
  FRAME_THEME_LIST,
  getFrameTheme,
  renderPhotostrip,
  type CapturedPhoto,
  type FilterId,
  type FrameColorId,
  type PhotoboothTemplate,
} from "@/lib/photobooth";

export interface StripPreviewPanelProps {
  template: PhotoboothTemplate;
  photos: Array<CapturedPhoto | null>;
  frameColor: FrameColorId;
  onFrameColorChange: (color: FrameColorId) => void;
  filterId: FilterId;
  filmGrain: boolean;
  onFilmGrainChange: (enabled: boolean) => void;
  caption: string;
  onCaptionChange: (caption: string) => void;
  showDateStamp: boolean;
  onShowDateStampChange: (show: boolean) => void;
  sessionTimestamp: Date | null;
}

export function StripPreviewPanel({
  template,
  photos,
  frameColor,
  onFrameColorChange,
  filterId,
  filmGrain,
  onFilmGrainChange,
  caption,
  onCaptionChange,
  showDateStamp,
  onShowDateStampChange,
  sessionTimestamp,
}: StripPreviewPanelProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const capturedCount = photos.filter(Boolean).length;
  const isComplete = capturedCount >= template.slotCount;
  const activeTheme = getFrameTheme(frameColor);

  // Render scaled crisp live preview whenever strip state changes
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    const previewScale = template.id === "grid-2x2" ? 0.34 : 0.36;
    renderPhotostrip(canvas, {
      template,
      photos,
      frameColor,
      filter: filterId,
      filmGrain,
      caption,
      timestamp: sessionTimestamp ?? new Date(2026, 0, 1, 12, 0),
      showDateStamp,
      scale: previewScale,
    });
  }, [
    caption,
    filmGrain,
    filterId,
    frameColor,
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
      renderPhotostrip(exportCanvas, {
        template,
        photos,
        frameColor,
        filter: filterId,
        filmGrain,
        caption,
        timestamp: sessionTimestamp ?? new Date(),
        showDateStamp,
        scale: 1,
      });

      await exportStrip(exportCanvas, {
        templateId: template.id,
        frameColor,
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

  const isVerticalStrip = template.id === "strip-4";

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
              aria-label="Live photostrip canvas preview"
              className={`h-auto w-full rounded-[2px] shadow-[0_14px_30px_-14px_rgba(24,24,27,0.28)] ${
                isVerticalStrip ? "max-w-[175px]" : "max-w-[290px]"
              }`}
            />
          </div>

          {/* Customization & Export Controls */}
          <div className="flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              {/* Frame Paper Colors */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wide text-[#18181B] uppercase">
                    Paper Frame
                  </span>
                  <span className="text-xs text-[#6B6B70]">
                    {activeTheme.label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {FRAME_THEME_LIST.map((theme) => {
                    const selected = theme.id === frameColor;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => onFrameColorChange(theme.id)}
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
                  className="w-full rounded-lg border border-[#E5E2DC] bg-white px-3 py-2 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#18181B] focus:outline-none"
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
                    onChange={(e) => onShowDateStampChange(e.target.checked)}
                    className="h-4 w-4 accent-[#18181B]"
                  />
                </label>
              </div>
            </div>

            {/* Download PNG CTA */}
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
