"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Aperture, Grid2x2, Rows4, Trash2 } from "lucide-react";
import { CameraStage } from "./CameraStage";
import { StripPreviewPanel } from "./StripPreviewPanel";
import {
  clearOverlayCache,
  DEFAULT_TEMPLATE_ID,
  getTemplate,
  listTemplates,
  type CapturedPhoto,
  type FilterId,
  type FrameThemeId,
  type TemplateId,
} from "@/lib/photobooth";

const subscribeNoop = () => () => {};

export function PhotoboothStudio() {
  const templates = listTemplates();
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const [templateId, setTemplateId] = useState<TemplateId>(DEFAULT_TEMPLATE_ID);
  const [frameTheme, setFrameTheme] = useState<FrameThemeId>("warm-paper");
  const [filterId, setFilterId] = useState<FilterId>("original");
  const [filmGrain, setFilmGrain] = useState<boolean>(true);
  const [caption, setCaption] = useState<string>("");
  const [showDateStamp, setShowDateStamp] = useState<boolean>(true);
  const [hideOverlayText, setHideOverlayText] = useState<boolean>(false);
  const [customOverlayUrl, setCustomOverlayUrl] = useState<string | null>(null);
  const [customOverlayName, setCustomOverlayName] = useState<string | null>(
    null
  );
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [capturedTimestamp, setCapturedTimestamp] = useState<Date | null>(null);

  const activeOverlayUrlRef = useRef<string | null>(null);
  const template = getTemplate(templateId);

  const [photos, setPhotos] = useState<Array<CapturedPhoto | null>>(() =>
    Array.from({ length: template.slotCount }, () => null)
  );

  const sessionTimestamp = useMemo(() => {
    if (capturedTimestamp) return capturedTimestamp;
    return isClient ? new Date() : null;
  }, [capturedTimestamp, isClient]);

  // Clean up any active custom overlay ObjectURL on unmount
  useEffect(() => {
    return () => {
      if (activeOverlayUrlRef.current) {
        clearOverlayCache(activeOverlayUrlRef.current);
        URL.revokeObjectURL(activeOverlayUrlRef.current);
        activeOverlayUrlRef.current = null;
      }
    };
  }, []);

  const handleUploadCustomOverlay = (file: File) => {
    if (activeOverlayUrlRef.current) {
      clearOverlayCache(activeOverlayUrlRef.current);
      URL.revokeObjectURL(activeOverlayUrlRef.current);
    }
    const objectUrl = URL.createObjectURL(file);
    activeOverlayUrlRef.current = objectUrl;
    setCustomOverlayUrl(objectUrl);
    setCustomOverlayName(file.name);
    setFrameTheme("custom-upload");
  };

  const handleClearCustomOverlay = () => {
    if (activeOverlayUrlRef.current) {
      clearOverlayCache(activeOverlayUrlRef.current);
      URL.revokeObjectURL(activeOverlayUrlRef.current);
      activeOverlayUrlRef.current = null;
    }
    setCustomOverlayUrl(null);
    setCustomOverlayName(null);
    setFrameTheme((prev) => (prev === "custom-upload" ? "warm-paper" : prev));
  };

  const handleTemplateChange = useCallback(
    (nextId: TemplateId) => {
      if (isCapturing || nextId === templateId) return;
      const nextTemplate = getTemplate(nextId);
      setTemplateId(nextId);
      setPhotos((prev) => {
        const resized: Array<CapturedPhoto | null> = Array.from(
          { length: nextTemplate.slotCount },
          (_, idx) => prev[idx] ?? null
        );
        return resized;
      });
    },
    [isCapturing, templateId]
  );

  const handlePhotoCaptured = useCallback(
    (slotIndex: number, photo: CapturedPhoto) => {
      setCapturedTimestamp(new Date());
      setPhotos((prev) => {
        const next = [...prev];
        next[slotIndex] = photo;
        return next;
      });
    },
    []
  );

  const handleResetSession = useCallback(() => {
    if (isCapturing) return;
    setPhotos(Array.from({ length: template.slotCount }, () => null));
    setCapturedTimestamp(new Date());
  }, [isCapturing, template.slotCount]);

  const handleSwapPhotos = useCallback(
    (indexA: number, indexB: number) => {
      if (isCapturing) return;
      setPhotos((prev) => {
        if (
          indexA < 0 ||
          indexB < 0 ||
          indexA >= prev.length ||
          indexB >= prev.length ||
          indexA === indexB
        ) {
          return prev;
        }
        const next = [...prev];
        const temp = next[indexA];
        next[indexA] = next[indexB];
        next[indexB] = temp;
        return next;
      });
    },
    [isCapturing]
  );

  const hasAnyPhotos = photos.some(Boolean);

  return (
    <div className="min-h-dvh bg-[#F7F6F2] text-[#18181B]">
      {/* Studio Header */}
      <header className="border-b border-[#E5E2DC] bg-[#F7F6F2]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white text-[#18181B]">
              <Aperture className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-[#18181B]">
                Bidikin
              </h1>
              <p className="font-mono text-[10px] tracking-wider text-[#6B6B70] uppercase">
                ONLINE PHOTOBOOTH · CLIENT-SIDE
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Layout Template Switcher */}
            <div
              role="group"
              aria-label="Photostrip layout template"
              className="inline-flex rounded-lg border border-[#E5E2DC] bg-[#EFECE5] p-0.5"
            >
              {templates.map((item) => {
                const active = item.id === templateId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isCapturing}
                    onClick={() => handleTemplateChange(item.id)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                      active
                        ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(24,24,27,0.06)]"
                        : "text-[#6B6B70] hover:text-[#18181B]"
                    }`}
                  >
                    {item.id === "grid-2x2" ? (
                      <Grid2x2 className="h-3.5 w-3.5" />
                    ) : (
                      <Rows4 className="h-3.5 w-3.5" />
                    )}
                    <span>{item.name}</span>
                  </button>
                );
              })}
            </div>

            {hasAnyPhotos && (
              <button
                type="button"
                disabled={isCapturing}
                onClick={handleResetSession}
                title="Clear all captured frames"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#EFECE5] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5 text-[#6B6B70]" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Responsive Two-Column Workspace */}
      <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6">
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,0.95fr)] xl:grid-cols-[minmax(0,1.25fr)_minmax(440px,1fr)]">
          <CameraStage
            template={template}
            filterId={filterId}
            onFilterChange={setFilterId}
            photos={photos}
            onPhotoCaptured={handlePhotoCaptured}
            onSwapPhotos={handleSwapPhotos}
            onResetSession={handleResetSession}
            onCapturingChange={setIsCapturing}
          />

          <StripPreviewPanel
            template={template}
            photos={photos}
            frameTheme={frameTheme}
            onFrameThemeChange={setFrameTheme}
            filterId={filterId}
            filmGrain={filmGrain}
            onFilmGrainChange={setFilmGrain}
            caption={caption}
            onCaptionChange={setCaption}
            showDateStamp={showDateStamp}
            onShowDateStampChange={setShowDateStamp}
            hideOverlayText={hideOverlayText}
            onHideOverlayTextChange={setHideOverlayText}
            customOverlayUrl={customOverlayUrl}
            customOverlayName={customOverlayName}
            onUploadCustomOverlay={handleUploadCustomOverlay}
            onClearCustomOverlay={handleClearCustomOverlay}
            sessionTimestamp={sessionTimestamp}
          />
        </div>
      </main>
    </div>
  );
}
