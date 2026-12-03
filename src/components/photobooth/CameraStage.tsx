"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CameraOff,
  FlipHorizontal2,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  Square,
  SwitchCamera,
  Upload,
} from "lucide-react";
import { useCamera } from "@/hooks/useCamera";
import {
  captureCandidDataUrl,
  captureVideoFrame,
  FILTER_PRESET_LIST,
  getFilterPreset,
  loadPhotoFromFile,
  playCountdownTick,
  playShutterClick,
  unlockAudio,
  type CameraSettings,
  type CandidPhoto,
  type CapturedPhoto,
  type FilterId,
  type PhotoboothTemplate,
  type TemplateId,
} from "@/lib/photobooth";

export interface CameraStageProps {
  templates: PhotoboothTemplate[];
  template: PhotoboothTemplate;
  onTemplateChange: (templateId: TemplateId) => void;
  filterId: FilterId;
  onFilterChange: (filterId: FilterId) => void;
  photos: Array<CapturedPhoto | null>;
  settings: CameraSettings;
  onUpdateSettings: (patch: Partial<CameraSettings>) => void;
  onOpenSettings: () => void;
  onBackHome: () => void;
  onGoToStudio: () => void;
  onPhotoCaptured: (slotIndex: number, photo: CapturedPhoto) => void;
  onCandidCaptured: (candid: CandidPhoto) => void;
  onResetSession: () => void;
  onCapturingChange?: (isCapturing: boolean) => void;
  retakeTargetSlot?: number | null;
  onClearRetakeTarget?: () => void;
}

type CapturePhase = "idle" | "counting" | "flashing";

export function CameraStage({
  templates,
  template,
  onTemplateChange,
  filterId,
  onFilterChange,
  photos,
  settings,
  onUpdateSettings,
  onOpenSettings,
  onBackHome,
  onGoToStudio,
  onPhotoCaptured,
  onCandidCaptured,
  onResetSession,
  onCapturingChange,
  retakeTargetSlot = null,
  onClearRetakeTarget,
}: CameraStageProps) {
  const {
    videoRef,
    status,
    error,
    facingMode,
    streamDimensions,
    startCamera,
    toggleFacingMode,
  } = useCamera({
    initialFacingMode: settings.defaultFacingMode,
    autoStart: true,
  });

  const [capturePhase, setCapturePhase] = useState<CapturePhase>("idle");
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [isRetakeMode, setIsRetakeMode] = useState<boolean>(false);
  const [flashKey, setFlashKey] = useState<number>(0);
  const [virtualFlashActive, setVirtualFlashActive] = useState<boolean>(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  const mountedRef = useRef(true);
  const sequenceRunIdRef = useRef(0);
  const activeTimeoutRef = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  const prevDefaultFacingRef = useRef(settings.defaultFacingMode);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const targetUploadSlotRef = useRef<number | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Switch camera lens cleanly when defaultFacingMode changes inside SettingsDrawer
  useEffect(() => {
    if (prevDefaultFacingRef.current === settings.defaultFacingMode) return;
    prevDefaultFacingRef.current = settings.defaultFacingMode;
    queueMicrotask(() => {
      if (mountedRef.current) {
        void startCamera(settings.defaultFacingMode);
      }
    });
  }, [settings.defaultFacingMode, startCamera]);

  const clearPendingWait = useCallback(() => {
    if (activeTimeoutRef.current !== null) {
      window.clearTimeout(activeTimeoutRef.current);
      activeTimeoutRef.current = null;
    }
  }, []);

  const cancelSequence = useCallback(() => {
    sequenceRunIdRef.current += 1;
    clearPendingWait();
    if (mountedRef.current) {
      setCapturePhase("idle");
      setCountdownValue(null);
      setActiveSlotIndex(null);
      setIsRetakeMode(false);
      setVirtualFlashActive(false);
    }
  }, [clearPendingWait]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sequenceRunIdRef.current += 1;
      clearPendingWait();
    };
  }, [clearPendingWait]);

  const waitMs = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        clearPendingWait();
        activeTimeoutRef.current = window.setTimeout(() => {
          activeTimeoutRef.current = null;
          resolve();
        }, ms);
      }),
    [clearPendingWait]
  );

  const tryCaptureCandid = useCallback(
    (slotIdx: number, mirrored: boolean) => {
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight) return;

      const shot = captureCandidDataUrl(video, { mirrored });
      if (!shot) return;

      onCandidCaptured({
        id: `candid-${slotIdx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        slotIndex: slotIdx,
        dataUrl: shot.dataUrl,
        width: shot.width,
        height: shot.height,
        mirrored,
        capturedAt: Date.now(),
      });
    },
    [onCandidCaptured, videoRef]
  );

  const runCaptureSequence = useCallback(
    async (
      slotIndices: number[],
      retakingSingle: boolean,
      initialPhotoState: Array<CapturedPhoto | null>
    ) => {
      if (status !== "ready" || slotIndices.length === 0) return;

      unlockAudio();
      const runId = ++sequenceRunIdRef.current;
      const isCancelled = () =>
        !mountedRef.current || sequenceRunIdRef.current !== runId;

      setCaptureError(null);
      setIsRetakeMode(retakingSingle);

      const trackedFilled = initialPhotoState.map(Boolean);
      let completedAllCleanly = false;

      try {
        for (let i = 0; i < slotIndices.length; i++) {
          const slotIdx = slotIndices[i];
          if (isCancelled()) return;

          setActiveSlotIndex(slotIdx);
          setCapturePhase("counting");

          const countdownDuration = settingsRef.current.countdownSeconds;
          for (let sec: number = countdownDuration; sec >= 1; sec--) {
            if (isCancelled()) return;
            setCountdownValue(sec);
            if (settingsRef.current.soundEnabled) {
              playCountdownTick(sec === 1);
            }

            // Capture 2 silent candid snapshots at ~1.8s (sec=2) and ~0.8s (sec=1)
            if (sec === 2 || sec === 1) {
              await waitMs(200);
              if (isCancelled()) return;
              tryCaptureCandid(slotIdx, settingsRef.current.mirrorSelfie);
              await waitMs(800);
            } else {
              await waitMs(1000);
            }
          }

          if (isCancelled()) return;

          const video = videoRef.current;
          if (!video || !video.videoWidth || !video.videoHeight) {
            throw new Error(
              "Aliran video kamera tidak aktif. Coba ulang kamera atau upload foto."
            );
          }

          if (settingsRef.current.virtualFlash) {
            setCountdownValue(null);
            setVirtualFlashActive(true);
            await waitMs(150);
            if (isCancelled()) return;
          }

          const photo = captureVideoFrame(video, {
            slotIndex: slotIdx,
            mirrored: settingsRef.current.mirrorSelfie,
          });

          setCountdownValue(null);
          setCapturePhase("flashing");
          setFlashKey((prev) => prev + 1);

          if (settingsRef.current.soundEnabled) {
            playShutterClick();
          }

          onPhotoCaptured(slotIdx, photo);
          trackedFilled[slotIdx] = true;

          if (settingsRef.current.virtualFlash) {
            await waitMs(180);
            if (isCancelled()) return;
            setVirtualFlashActive(false);
          }

          const isLast = i === slotIndices.length - 1;
          await waitMs(isLast ? 380 : 680);
        }

        if (!isCancelled()) {
          completedAllCleanly = trackedFilled
            .slice(0, template.slotCount)
            .every(Boolean);
        }
      } catch (err) {
        if (!isCancelled()) {
          setCaptureError(
            err instanceof Error ? err.message : "Gagal mengambil gambar."
          );
        }
      } finally {
        if (!isCancelled()) {
          setCapturePhase("idle");
          setCountdownValue(null);
          setActiveSlotIndex(null);
          setIsRetakeMode(false);
          setVirtualFlashActive(false);
          if (retakingSingle) {
            onClearRetakeTarget?.();
          }
          if (completedAllCleanly || retakingSingle) {
            onGoToStudio();
          }
        }
      }
    },
    [
      onClearRetakeTarget,
      onGoToStudio,
      onPhotoCaptured,
      status,
      template.slotCount,
      tryCaptureCandid,
      videoRef,
      waitMs,
    ]
  );

  const visiblePhotos = photos.slice(0, template.slotCount);
  const capturedCount = visiblePhotos.filter(Boolean).length;
  const isSessionComplete = capturedCount >= template.slotCount;
  const isCapturing = capturePhase !== "idle";
  const activeFilter = getFilterPreset(filterId);

  useEffect(() => {
    onCapturingChange?.(isCapturing);
  }, [isCapturing, onCapturingChange]);

  const handlePrimaryShutter = useCallback(() => {
    if (isCapturing) {
      cancelSequence();
      return;
    }
    if (status !== "ready") return;

    if (
      retakeTargetSlot !== null &&
      retakeTargetSlot >= 0 &&
      retakeTargetSlot < template.slotCount
    ) {
      void runCaptureSequence([retakeTargetSlot], true, visiblePhotos);
      return;
    }

    if (isSessionComplete) {
      onResetSession();
      const allSlots = Array.from(
        { length: template.slotCount },
        (_, idx) => idx
      );
      const emptyState = Array.from(
        { length: template.slotCount },
        () => null
      );
      void runCaptureSequence(allSlots, false, emptyState);
      return;
    }

    const remainingSlots: number[] = [];
    for (let i = 0; i < template.slotCount; i++) {
      if (!visiblePhotos[i]) remainingSlots.push(i);
    }
    void runCaptureSequence(remainingSlots, false, visiblePhotos);
  }, [
    cancelSequence,
    isCapturing,
    isSessionComplete,
    onResetSession,
    retakeTargetSlot,
    runCaptureSequence,
    status,
    template.slotCount,
    visiblePhotos,
  ]);

  const handleRetakeSlot = useCallback(
    (slotIndex: number) => {
      if (isCapturing || status !== "ready") return;
      void runCaptureSequence([slotIndex], true, visiblePhotos);
    },
    [isCapturing, runCaptureSequence, status, visiblePhotos]
  );

  const handleFlipCamera = useCallback(async () => {
    const nextMirror = facingMode === "user" ? false : true;
    onUpdateSettings({ mirrorSelfie: nextMirror });
    await toggleFacingMode();
  }, [facingMode, onUpdateSettings, toggleFacingMode]);

  const triggerGalleryUpload = (slotIndex: number | null) => {
    if (isCapturing || isUploading) return;
    targetUploadSlotRef.current = slotIndex;
    galleryInputRef.current?.click();
  };

  const handleGalleryFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = "";

    const specificSlot = targetUploadSlotRef.current;
    targetUploadSlotRef.current = null;

    setCaptureError(null);
    setIsUploading(true);

    try {
      const filledFlags = visiblePhotos.map(Boolean);

      if (specificSlot !== null) {
        const photo = await loadPhotoFromFile(files[0], specificSlot);
        onPhotoCaptured(specificSlot, photo);
        filledFlags[specificSlot] = true;
      } else {
        const targetSlots: number[] = [];
        for (let i = 0; i < template.slotCount; i++) {
          if (!visiblePhotos[i]) targetSlots.push(i);
        }
        if (targetSlots.length === 0) {
          for (let i = 0; i < template.slotCount; i++) {
            targetSlots.push(i);
          }
        }

        const count = Math.min(files.length, targetSlots.length);
        for (let i = 0; i < count; i++) {
          const slotIdx = targetSlots[i];
          const photo = await loadPhotoFromFile(files[i], slotIdx);
          onPhotoCaptured(slotIdx, photo);
          filledFlags[slotIdx] = true;
        }
      }

      if (filledFlags.every(Boolean)) {
        onClearRetakeTarget?.();
        onGoToStudio();
      }
    } catch (err) {
      setCaptureError(
        err instanceof Error ? err.message : "Gagal memuat foto terpilih."
      );
    } finally {
      setIsUploading(false);
    }
  };

  const primarySlot = template.slots[0] ?? { width: 4, height: 3 };
  const slotAspectRatio = `${primarySlot.width} / ${primarySlot.height}`;
  const mobileMaxWidthExpr = `min(100%, calc(46dvh * ${primarySlot.width} / ${primarySlot.height}))`;

  const displayCounter =
    activeSlotIndex !== null
      ? `${String(activeSlotIndex + 1).padStart(2, "0")} / ${String(template.slotCount).padStart(2, "0")}`
      : `${String(capturedCount).padStart(2, "0")} / ${String(template.slotCount).padStart(2, "0")}`;

  const shutterAriaLabel = isCapturing
    ? "Batalkan sesi foto"
    : retakeTargetSlot !== null
      ? `Bidik ulang slot ${retakeTargetSlot + 1}`
      : "Tap buat Bidik";

  return (
    <div className="no-print flex min-h-dvh flex-col bg-[#F7F6F2] text-[#18181B]">
      {/* Virtual Flash Full-Viewport Illumination Overlay */}
      {virtualFlashActive && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 bg-white"
        />
      )}

      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => void handleGalleryFilesSelected(e)}
        className="sr-only"
        aria-label="Upload foto dari perangkat"
      />

      {/* Stage 2 Top Bar */}
      <header className="border-b border-[#E5E2DC] bg-[#F7F6F2]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <button
            type="button"
            disabled={isCapturing}
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[#52525B] transition-colors hover:bg-[#EFECE5] hover:text-[#18181B] disabled:opacity-45"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Beranda</span>
          </button>

          {/* Compact Mode Switcher */}
          <div
            role="group"
            aria-label="Pilih layout foto"
            className="order-3 flex w-full items-center justify-center gap-1 rounded-lg border border-[#E5E2DC] bg-[#EFECE5] p-0.5 sm:order-2 sm:w-auto"
          >
            {templates.map((item) => {
              const active = item.id === template.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isCapturing}
                  onClick={() => onTemplateChange(item.id)}
                  aria-pressed={active}
                  className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-50 sm:flex-initial ${
                    active
                      ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(24,24,27,0.06)]"
                      : "text-[#6B6B70] hover:text-[#18181B]"
                  }`}
                >
                  {item.name}
                </button>
              );
            })}
          </div>

          <div className="order-2 flex items-center gap-2 sm:order-3">
            {capturedCount > 0 && !isCapturing && (
              <button
                type="button"
                onClick={onGoToStudio}
                className="inline-flex items-center gap-1 rounded-lg border border-[#18181B] bg-[#18181B] px-2.5 py-1.5 text-xs font-medium text-[#F7F6F2] transition-colors hover:bg-[#2E2E33]"
              >
                <span>Studio</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Pengaturan kamera"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#EFECE5]"
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pengaturan</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Full-Focus Viewfinder + Mini-Strip Rail */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-col items-center justify-center gap-4 lg:flex-row lg:items-stretch lg:gap-5">
          {/* Centered Viewfinder Stage */}
          <div className="flex w-full max-w-2xl flex-col rounded-xl border border-[#E5E2DC] bg-[#FBFBF9] p-3 sm:p-4">
            {/* Subtle Telemetry Overlay Header */}
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    isCapturing
                      ? "animate-pulse bg-[#D94826]"
                      : status === "ready"
                        ? "bg-emerald-600"
                        : "bg-[#A1A1AA]"
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono text-xs font-semibold tracking-wider text-[#18181B]">
                  {displayCounter}
                </span>
                <span className="text-xs text-[#6B6B70]">
                  {isCapturing
                    ? isRetakeMode
                      ? `Bidik ulang ${String((activeSlotIndex ?? 0) + 1).padStart(2, "0")}`
                      : "Hitung mundur aktif"
                    : retakeTargetSlot !== null
                      ? `Siap ulang slot ${String(retakeTargetSlot + 1).padStart(2, "0")}`
                      : status === "ready"
                        ? `${settings.countdownSeconds}s timer`
                        : "Kamera nonaktif"}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {streamDimensions && status === "ready" && (
                  <span className="hidden rounded border border-[#E5E2DC] bg-[#F3F1EB] px-2 py-0.5 font-mono text-[10px] text-[#6B6B70] sm:inline-block">
                    {streamDimensions.width}×{streamDimensions.height}
                  </span>
                )}

                <button
                  type="button"
                  disabled={isCapturing}
                  onClick={() =>
                    onUpdateSettings({ mirrorSelfie: !settings.mirrorSelfie })
                  }
                  aria-pressed={settings.mirrorSelfie}
                  title="Mirror pratinjau & hasil"
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                    settings.mirrorSelfie
                      ? "border-[#18181B] bg-[#18181B] text-[#F7F6F2]"
                      : "border-[#E5E2DC] bg-white text-[#18181B] hover:bg-[#F3F1EB]"
                  }`}
                >
                  <FlipHorizontal2 className="h-3 w-3" />
                  <span className="hidden sm:inline">Mirror</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleFlipCamera()}
                  disabled={isCapturing || status === "requesting"}
                  title="Ganti kamera depan / belakang"
                  aria-label="Ganti kamera depan atau belakang"
                  className="inline-flex items-center gap-1 rounded-md border border-[#E5E2DC] bg-white px-2 py-1 text-[11px] font-medium text-[#18181B] transition-colors hover:bg-[#F3F1EB] disabled:opacity-50"
                >
                  <SwitchCamera className="h-3 w-3" />
                  <span className="hidden sm:inline">
                    {facingMode === "user" ? "Depan" : "Belakang"}
                  </span>
                </button>
              </div>
            </div>

            {/* Optical Viewfinder Box */}
            <div className="flex flex-1 items-center justify-center rounded-lg border border-[#E5E2DC] bg-[#141416] p-2 sm:p-3">
              <div
                className="relative w-full overflow-hidden rounded-md bg-[#141416] lg:!max-w-full"
                style={{
                  aspectRatio: slotAspectRatio,
                  maxWidth: mobileMaxWidthExpr,
                }}
              >
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover transition-opacity duration-200 ${
                    status === "ready" ? "opacity-100" : "opacity-0"
                  }`}
                  style={{
                    transform: settings.mirrorSelfie ? "scaleX(-1)" : "none",
                    filter: activeFilter.cssFilter,
                  }}
                />

                {/* Optional Rule-of-Thirds Composition Grid */}
                {status === "ready" && settings.showGrid && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                  >
                    <div className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
                    <div className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
                    <div className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
                  </div>
                )}

                {/* Corner Framing Marks */}
                {status === "ready" && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-3"
                  >
                    <span className="absolute top-0 left-0 h-4 w-4 border-t border-l border-white/45" />
                    <span className="absolute top-0 right-0 h-4 w-4 border-t border-r border-white/45" />
                    <span className="absolute bottom-0 left-0 h-4 w-4 border-b border-l border-white/45" />
                    <span className="absolute right-0 bottom-0 h-4 w-4 border-r border-b border-white/45" />
                  </div>
                )}

                {/* Countdown Overlay */}
                {countdownValue !== null && (
                  <div
                    aria-live="assertive"
                    className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#18181B]/30"
                  >
                    <span className="font-mono text-7xl font-semibold tracking-tight text-[#F7F6F2] tabular-nums drop-shadow-sm sm:text-8xl">
                      {countdownValue}
                    </span>
                    <span className="mt-2 rounded border border-white/25 bg-[#18181B]/70 px-2.5 py-0.5 font-mono text-[11px] tracking-widest text-[#F7F6F2]">
                      SLOT {String((activeSlotIndex ?? 0) + 1).padStart(2, "0")}{" "}
                      / {String(template.slotCount).padStart(2, "0")}
                    </span>
                  </div>
                )}

                {/* Viewfinder Shutter Flash */}
                {flashKey > 0 && (
                  <div
                    key={flashKey}
                    aria-hidden="true"
                    className="studio-flash-overlay pointer-events-none absolute inset-0 bg-white"
                  />
                )}

                {/* Loading State */}
                {(status === "idle" || status === "requesting") && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-6 text-center text-[#F7F6F2]">
                    <Loader2 className="h-6 w-6 animate-spin text-[#F7F6F2]/80" />
                    <p className="text-sm font-medium">Menyiapkan kamera…</p>
                    <p className="max-w-xs text-xs text-[#A1A1AA]">
                      Izinkan akses kamera pada browser untuk membuka viewfinder.
                    </p>
                  </div>
                )}

                {/* Camera Error States + Direct Gallery Upload Fallback */}
                {error && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#18181B] p-6 text-center text-[#F7F6F2]">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/5">
                      {error.code === "permission-denied" ||
                      error.code === "insecure-context" ? (
                        <ShieldAlert className="h-5 w-5 text-[#D94826]" />
                      ) : (
                        <CameraOff className="h-5 w-5 text-[#D94826]" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-sm font-semibold">{error.title}</h2>
                      <p className="max-w-xs text-xs leading-relaxed text-[#A1A1AA]">
                        {error.message}
                      </p>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void startCamera(facingMode)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#F7F6F2] px-3.5 py-2 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#E5E2DC]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Coba Lagi</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerGalleryUpload(null)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-[#F7F6F2] transition-colors hover:bg-white/20"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        <span>Upload Foto</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {captureError && (
              <p
                role="alert"
                className="mt-2.5 rounded-md border border-[#D94826]/30 bg-[#D94826]/10 px-3 py-1.5 text-xs text-[#9C2F15]"
              >
                {captureError}
              </p>
            )}
          </div>

          {/* Floating Mini-Strip Progress Rail (Vertical on Desktop, Horizontal on Mobile) */}
          <aside
            aria-label="Progres slot foto"
            className="flex w-full flex-col justify-between rounded-xl border border-[#E5E2DC] bg-[#FBFBF9] p-3 lg:w-[132px]"
          >
            <div className="mb-2 flex items-center justify-between lg:flex-col lg:items-start lg:gap-0.5">
              <span className="text-[11px] font-semibold tracking-wide text-[#18181B] uppercase">
                Slot {template.name}
              </span>
              <span className="font-mono text-[10px] text-[#6B6B70]">
                {capturedCount}/{template.slotCount} terisi
              </span>
            </div>

            <div
              className={`grid gap-2 lg:flex lg:flex-1 lg:flex-col lg:justify-start ${
                template.slotCount === 1
                  ? "grid-cols-1"
                  : template.slotCount === 3
                    ? "grid-cols-3"
                    : "grid-cols-4"
              }`}
            >
              {template.slots.map((slot) => {
                const photo = visiblePhotos[slot.index] ?? null;
                const isActiveSlot =
                  activeSlotIndex === slot.index ||
                  (activeSlotIndex === null && retakeTargetSlot === slot.index);

                return (
                  <div
                    key={slot.index}
                    className={`relative overflow-hidden rounded-lg border bg-[#EFECE5] transition-colors ${
                      isActiveSlot
                        ? "border-[#D94826] ring-1 ring-[#D94826]"
                        : "border-[#E5E2DC]"
                    }`}
                  >
                    <div
                      className="relative w-full overflow-hidden bg-[#E9E4D9]"
                      style={{ aspectRatio: slotAspectRatio }}
                    >
                      {photo ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={photo.thumbnailUrl}
                            alt={`Bidikin slot ${slot.index + 1}`}
                            className="h-full w-full object-cover"
                            style={{
                              transform: photo.flipped ? "scaleX(-1)" : "none",
                              filter: activeFilter.cssFilter,
                            }}
                          />
                          <button
                            type="button"
                            disabled={isCapturing}
                            onClick={() =>
                              status === "ready"
                                ? handleRetakeSlot(slot.index)
                                : triggerGalleryUpload(slot.index)
                            }
                            title={
                              status === "ready"
                                ? `Bidik ulang slot ${slot.index + 1}`
                                : `Ganti foto slot ${slot.index + 1}`
                            }
                            aria-label={`Ulang slot ${slot.index + 1}`}
                            className="absolute right-1 bottom-1 inline-flex h-6 w-6 items-center justify-center rounded bg-[#18181B]/80 text-[#F7F6F2] transition-colors hover:bg-[#D94826] disabled:opacity-45"
                          >
                            {status === "ready" ? (
                              <RotateCcw className="h-3 w-3" />
                            ) : (
                              <Upload className="h-3 w-3" />
                            )}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isCapturing || isUploading}
                          onClick={() => triggerGalleryUpload(slot.index)}
                          title={`Upload foto ke slot ${slot.index + 1}`}
                          className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-[#8C8A82] transition-colors hover:bg-[#E2DDD2] hover:text-[#18181B] disabled:opacity-50"
                        >
                          <span className="font-mono text-[11px] font-medium">
                            {String(slot.index + 1).padStart(2, "0")}
                          </span>
                          <Upload className="h-2.5 w-2.5 opacity-70" />
                        </button>
                      )}

                      <span className="pointer-events-none absolute top-1 left-1 rounded bg-[#18181B]/70 px-1 py-0.5 font-mono text-[9px] text-[#F7F6F2]">
                        {String(slot.index + 1).padStart(2, "0")}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>

        {/* Bottom Dock: Film Filters + Centered Circular Shutter + Upload Action */}
        <section
          aria-label="Filter dan tombol shutter"
          className="flex flex-col items-center gap-3 rounded-xl border border-[#E5E2DC] bg-[#FBFBF9] px-3 py-3 sm:px-5 sm:py-4"
        >
          {/* Scrollable Filter Pills */}
          <div className="flex w-full items-center gap-1.5 overflow-x-auto pb-1 sm:justify-center">
            {FILTER_PRESET_LIST.map((preset) => {
              const active = preset.id === filterId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onFilterChange(preset.id)}
                  aria-pressed={active}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-[#18181B] bg-[#18181B] text-[#F7F6F2]"
                      : "border-[#E5E2DC] bg-white text-[#18181B] hover:bg-[#EFECE5]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Centered Tactile Circular Shutter */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrimaryShutter}
              disabled={status !== "ready" && !isCapturing}
              aria-label={shutterAriaLabel}
              className={`group relative flex h-16 w-16 items-center justify-center rounded-full border-2 transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:h-[70px] sm:w-[70px] ${
                isCapturing
                  ? "border-[#18181B] bg-[#18181B] text-[#F7F6F2]"
                  : "border-[#B83B1D] bg-[#D94826] text-[#F7F6F2] hover:bg-[#C23E1E]"
              }`}
            >
              <span className="pointer-events-none absolute inset-1 rounded-full border border-white/45" />
              {isCapturing ? (
                <Square className="h-5 w-5 fill-current" />
              ) : (
                <Camera className="h-6 w-6" />
              )}
            </button>

            <span className="text-xs font-semibold text-[#18181B]">
              {isCapturing
                ? "Hentikan"
                : retakeTargetSlot !== null
                  ? `Bidik ulang slot ${String(retakeTargetSlot + 1).padStart(2, "0")}`
                  : isSessionComplete
                    ? "Bidik sesi baru"
                    : capturedCount > 0
                      ? `Lanjutkan (${template.slotCount - capturedCount} tersisa)`
                      : "Tap buat Bidik"}
            </span>

            <button
              type="button"
              disabled={isCapturing || isUploading}
              onClick={() => triggerGalleryUpload(null)}
              className="inline-flex items-center gap-1 text-xs text-[#6B6B70] underline decoration-[#CFCAC0] underline-offset-4 transition-colors hover:text-[#18181B] disabled:opacity-45"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>
                {isUploading
                  ? "Memuat foto…"
                  : "atau upload foto dari perangkat"}
              </span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
