"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  ChevronLeft,
  ChevronRight,
  FlipHorizontal2,
  Grid3x3,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Square,
  SwitchCamera,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCamera } from "@/hooks/useCamera";
import {
  captureVideoFrame,
  FILTER_PRESET_LIST,
  getFilterPreset,
  loadPhotoFromFile,
  playCountdownTick,
  playShutterClick,
  unlockAudio,
  type CapturedPhoto,
  type FilterId,
  type PhotoboothTemplate,
} from "@/lib/photobooth";

export interface CameraStageProps {
  template: PhotoboothTemplate;
  filterId: FilterId;
  onFilterChange: (filterId: FilterId) => void;
  photos: Array<CapturedPhoto | null>;
  onPhotoCaptured: (slotIndex: number, photo: CapturedPhoto) => void;
  onSwapPhotos?: (indexA: number, indexB: number) => void;
  onResetSession: () => void;
  onCapturingChange?: (isCapturing: boolean) => void;
}

type CapturePhase = "idle" | "counting" | "flashing";

export function CameraStage({
  template,
  filterId,
  onFilterChange,
  photos,
  onPhotoCaptured,
  onSwapPhotos,
  onResetSession,
  onCapturingChange,
}: CameraStageProps) {
  const {
    videoRef,
    status,
    error,
    facingMode,
    isMirrored,
    streamDimensions,
    startCamera,
    toggleFacingMode,
    toggleMirror,
  } = useCamera({ initialFacingMode: "user", autoStart: true });

  const [timerSeconds, setTimerSeconds] = useState<3 | 5>(3);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [capturePhase, setCapturePhase] = useState<CapturePhase>("idle");
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [isRetakeMode, setIsRetakeMode] = useState<boolean>(false);
  const [flashKey, setFlashKey] = useState<number>(0);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  const mountedRef = useRef(true);
  const sequenceRunIdRef = useRef(0);
  const activeTimeoutRef = useRef<number | null>(null);
  const isMirroredRef = useRef(isMirrored);
  const soundEnabledRef = useRef(soundEnabled);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const targetUploadSlotRef = useRef<number | null>(null);

  useEffect(() => {
    isMirroredRef.current = isMirrored;
  }, [isMirrored]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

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

  const runCaptureSequence = useCallback(
    async (slotIndices: number[], retakingSingle: boolean) => {
      if (status !== "ready" || slotIndices.length === 0) return;

      unlockAudio();
      const runId = ++sequenceRunIdRef.current;
      const isCancelled = () =>
        !mountedRef.current || sequenceRunIdRef.current !== runId;

      setCaptureError(null);
      setIsRetakeMode(retakingSingle);

      try {
        for (let i = 0; i < slotIndices.length; i++) {
          const slotIdx = slotIndices[i];
          if (isCancelled()) return;

          setActiveSlotIndex(slotIdx);
          setCapturePhase("counting");

          for (let sec: number = timerSeconds; sec >= 1; sec--) {
            if (isCancelled()) return;
            setCountdownValue(sec);
            if (soundEnabledRef.current) {
              playCountdownTick(sec === 1);
            }
            await waitMs(1000);
          }

          if (isCancelled()) return;

          const video = videoRef.current;
          if (!video || !video.videoWidth || !video.videoHeight) {
            throw new Error(
              "Camera video stream is not active. Retry camera access or upload photos."
            );
          }

          const photo = captureVideoFrame(video, {
            slotIndex: slotIdx,
            mirrored: isMirroredRef.current,
          });

          setCountdownValue(null);
          setCapturePhase("flashing");
          setFlashKey((prev) => prev + 1);

          if (soundEnabledRef.current) {
            playShutterClick();
          }

          onPhotoCaptured(slotIdx, photo);

          const isLast = i === slotIndices.length - 1;
          await waitMs(isLast ? 420 : 700);
        }
      } catch (err) {
        if (!isCancelled()) {
          setCaptureError(
            err instanceof Error ? err.message : "Failed to capture frame."
          );
        }
      } finally {
        if (!isCancelled()) {
          setCapturePhase("idle");
          setCountdownValue(null);
          setActiveSlotIndex(null);
          setIsRetakeMode(false);
        }
      }
    },
    [onPhotoCaptured, status, timerSeconds, videoRef, waitMs]
  );

  const capturedCount = photos.filter(Boolean).length;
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

    if (isSessionComplete) {
      onResetSession();
      const allSlots = Array.from(
        { length: template.slotCount },
        (_, idx) => idx
      );
      void runCaptureSequence(allSlots, false);
      return;
    }

    const remainingSlots: number[] = [];
    for (let i = 0; i < template.slotCount; i++) {
      if (!photos[i]) remainingSlots.push(i);
    }
    void runCaptureSequence(remainingSlots, false);
  }, [
    cancelSequence,
    isCapturing,
    isSessionComplete,
    onResetSession,
    photos,
    runCaptureSequence,
    status,
    template.slotCount,
  ]);

  const handleRetakeSlot = useCallback(
    (slotIndex: number) => {
      if (isCapturing || status !== "ready") return;
      void runCaptureSequence([slotIndex], true);
    },
    [isCapturing, runCaptureSequence, status]
  );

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
      if (specificSlot !== null) {
        const photo = await loadPhotoFromFile(files[0], specificSlot);
        onPhotoCaptured(specificSlot, photo);
        return;
      }

      // Fill empty slots first; if all slots are filled, overwrite from slot 0
      const targetSlots: number[] = [];
      for (let i = 0; i < template.slotCount; i++) {
        if (!photos[i]) targetSlots.push(i);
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
      }
    } catch (err) {
      setCaptureError(
        err instanceof Error ? err.message : "Failed to load selected photo."
      );
    } finally {
      setIsUploading(false);
    }
  };

  // Use the active template's first slot aspect ratio so live framing matches export crop
  const primarySlot = template.slots[0] ?? { width: 4, height: 3 };
  const slotAspectRatio = `${primarySlot.width} / ${primarySlot.height}`;
  const mobileMaxWidthExpr = `min(100%, calc(46dvh * ${primarySlot.width} / ${primarySlot.height}))`;

  const displayCounter =
    activeSlotIndex !== null
      ? `${String(activeSlotIndex + 1).padStart(2, "0")} / ${String(template.slotCount).padStart(2, "0")}`
      : `${String(capturedCount).padStart(2, "0")} / ${String(template.slotCount).padStart(2, "0")}`;

  return (
    <section
      aria-label="Camera Viewfinder"
      className="flex flex-col gap-3.5"
    >
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => void handleGalleryFilesSelected(e)}
        className="sr-only"
        aria-label="Upload photos from device gallery"
      />

      {/* Viewfinder Housing */}
      <div className="rounded-xl border border-[#E5E2DC] bg-[#FBFBF9] p-3 sm:p-4">
        {/* Top Viewfinder Telemetry Bar */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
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
            <span className="font-mono text-xs font-medium tracking-wider text-[#18181B]">
              {displayCounter}
            </span>
            <span className="text-xs text-[#6B6B70]">
              {isCapturing
                ? isRetakeMode
                  ? `Retaking frame ${String((activeSlotIndex ?? 0) + 1).padStart(2, "0")}`
                  : "Auto sequence"
                : status === "ready"
                  ? isSessionComplete
                    ? "Session complete"
                    : "Viewfinder ready"
                  : "Camera offline"}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {streamDimensions && status === "ready" && (
              <span className="hidden rounded border border-[#E5E2DC] bg-[#F3F1EB] px-2 py-1 font-mono text-[11px] text-[#6B6B70] sm:inline-block">
                {streamDimensions.width}×{streamDimensions.height}
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowGrid((prev) => !prev)}
              aria-pressed={showGrid}
              title="Toggle rule-of-thirds composition grid"
              aria-label="Toggle composition grid"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                showGrid
                  ? "border-[#18181B] bg-[#18181B] text-[#F7F6F2]"
                  : "border-[#E5E2DC] bg-white text-[#18181B] hover:bg-[#F3F1EB]"
              }`}
            >
              <Grid3x3 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Grid</span>
            </button>

            <button
              type="button"
              onClick={toggleMirror}
              disabled={isCapturing}
              aria-pressed={isMirrored}
              title={
                isMirrored
                  ? "Mirror enabled (preview and export match)"
                  : "Mirror disabled (true orientation)"
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                isMirrored
                  ? "border-[#18181B] bg-[#18181B] text-[#F7F6F2]"
                  : "border-[#E5E2DC] bg-white text-[#18181B] hover:bg-[#F3F1EB]"
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              <span>Mirror</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleFacingMode()}
              disabled={isCapturing || status === "requesting"}
              title="Switch between front and rear camera"
              aria-label="Toggle front or back camera"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E2DC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#F3F1EB] disabled:opacity-50"
            >
              <SwitchCamera className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {facingMode === "user" ? "Front" : "Rear"}
              </span>
            </button>
          </div>
        </div>

        {/* Optical Viewfinder Canvas Area */}
        <div className="flex justify-center rounded-lg border border-[#E5E2DC] bg-[#141416] p-2 sm:p-3">
          <div
            className="relative w-full overflow-hidden rounded-md bg-[#141416] lg:!max-w-full"
            style={{
              aspectRatio: slotAspectRatio,
              maxWidth: mobileMaxWidthExpr,
            }}
          >
            {/* Always mounted video element to prevent null ref race during stream attach */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover transition-opacity duration-200 ${
                status === "ready" ? "opacity-100" : "opacity-0"
              }`}
              style={{
                transform: isMirrored ? "scaleX(-1)" : "none",
                filter: activeFilter.cssFilter,
              }}
            />

            {/* Optional Rule-of-Thirds Composition Grid */}
            {status === "ready" && showGrid && (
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

            {/* Minimalist optical rangefinder corner ticks when live */}
            {status === "ready" && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-3"
              >
                <span className="absolute top-0 left-0 h-4 w-4 border-t border-l border-white/40" />
                <span className="absolute top-0 right-0 h-4 w-4 border-t border-r border-white/40" />
                <span className="absolute bottom-0 left-0 h-4 w-4 border-b border-l border-white/40" />
                <span className="absolute right-0 bottom-0 h-4 w-4 border-r border-b border-white/40" />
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
                  FRAME {String((activeSlotIndex ?? 0) + 1).padStart(2, "0")} /{" "}
                  {String(template.slotCount).padStart(2, "0")}
                </span>
              </div>
            )}

            {/* White Screen Flash Overlay */}
            {flashKey > 0 && (
              <div
                key={flashKey}
                aria-hidden="true"
                className="studio-flash-overlay pointer-events-none absolute inset-0 bg-white"
              />
            )}

            {/* Requesting / Idle State */}
            {(status === "idle" || status === "requesting") && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-6 text-center text-[#F7F6F2]">
                <Loader2 className="h-6 w-6 animate-spin text-[#F7F6F2]/80" />
                <p className="text-sm font-medium">Starting camera…</p>
                <p className="max-w-xs text-xs text-[#A1A1AA]">
                  Accept the browser camera prompt to open the live viewfinder.
                </p>
              </div>
            )}

            {/* Permission Denied / No Camera / Error States + Gallery Fallback */}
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
                    onClick={() => void startCamera()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#F7F6F2] px-3.5 py-2 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#E5E2DC]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Retry Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerGalleryUpload(null)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-[#F7F6F2] transition-colors hover:bg-white/20"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>Upload Photos</span>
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

        {/* Thumb-Friendly Shutter, Timer & Gallery Upload Dock */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
          {/* Timer + Audio */}
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Countdown timer duration"
              className="inline-flex rounded-lg border border-[#E5E2DC] bg-[#F3F1EB] p-0.5"
            >
              {([3, 5] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={isCapturing}
                  onClick={() => setTimerSeconds(sec)}
                  className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors disabled:opacity-50 ${
                    timerSeconds === sec
                      ? "bg-[#18181B] text-[#F7F6F2]"
                      : "text-[#6B6B70] hover:text-[#18181B]"
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              aria-pressed={soundEnabled}
              aria-label={
                soundEnabled ? "Mute shutter sound" : "Unmute shutter sound"
              }
              title={soundEnabled ? "Shutter sound on" : "Shutter sound muted"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white text-[#18181B] transition-colors hover:bg-[#F3F1EB]"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#6B6B70]" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isCapturing || isUploading}
              onClick={() => triggerGalleryUpload(null)}
              title="Import photos from your device into strip slots"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#E5E2DC] bg-white px-3.5 py-2 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#F3F1EB] disabled:opacity-45"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>{isUploading ? "Loading…" : "Upload"}</span>
            </button>

            {/* Primary Studio Shutter Button */}
            <button
              type="button"
              onClick={handlePrimaryShutter}
              disabled={status !== "ready" && !isCapturing}
              className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold tracking-tight whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:px-5 sm:text-sm ${
                isCapturing
                  ? "bg-[#18181B] text-[#F7F6F2] hover:bg-[#2E2E33]"
                  : "bg-[#D94826] text-[#F7F6F2] hover:bg-[#C23E1E]"
              }`}
            >
              {isCapturing ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Cancel</span>
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" />
                  <span>
                    {isSessionComplete
                      ? "Shoot New Strip"
                      : capturedCount > 0
                        ? `Resume (${template.slotCount - capturedCount} left)`
                        : `Take ${template.slotCount} Photos`}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Live Film Filter Bar */}
      <div className="rounded-xl border border-[#E5E2DC] bg-[#FBFBF9] px-3 py-2.5 sm:px-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wide text-[#18181B] uppercase">
            Film Look
          </span>
          <span className="truncate text-[11px] text-[#6B6B70]">
            {activeFilter.description}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTER_PRESET_LIST.map((preset) => {
            const active = preset.id === filterId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onFilterChange(preset.id)}
                aria-pressed={active}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#18181B] bg-[#18181B] text-[#F7F6F2]"
                    : "border-[#E5E2DC] bg-white text-[#18181B] hover:bg-[#F3F1EB]"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Slot Contact Tray with Retake, Upload & Reorder Controls */}
      <div className="rounded-xl border border-[#E5E2DC] bg-[#FBFBF9] p-3 sm:p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wide text-[#18181B] uppercase">
            Captured Frames
          </span>
          <span className="font-mono text-[11px] text-[#6B6B70]">
            {capturedCount > 0
              ? "Retake, upload, or reorder"
              : "Shutter or tap slot to upload"}
          </span>
        </div>

        <div
          className={`grid gap-2 sm:gap-2.5 ${
            template.slotCount === 3 ? "grid-cols-3" : "grid-cols-4"
          }`}
        >
          {template.slots.map((slot) => {
            const photo = photos[slot.index] ?? null;
            const isActiveSlot = activeSlotIndex === slot.index;
            const canMoveLeft = slot.index > 0 && capturedCount >= 2;
            const canMoveRight =
              slot.index < template.slotCount - 1 && capturedCount >= 2;

            return (
              <div
                key={slot.index}
                className={`group relative overflow-hidden rounded-lg border bg-[#F3F1EB] transition-colors ${
                  isActiveSlot
                    ? "border-[#D94826] ring-1 ring-[#D94826]"
                    : "border-[#E5E2DC]"
                }`}
              >
                <div
                  className="relative w-full overflow-hidden bg-[#ECE8DF]"
                  style={{ aspectRatio: slotAspectRatio }}
                >
                  {photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photo.thumbnailUrl}
                      alt={`Bidikin captured frame ${slot.index + 1}`}
                      className="h-full w-full object-cover"
                      style={{ filter: activeFilter.cssFilter }}
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={isCapturing || isUploading}
                      onClick={() => triggerGalleryUpload(slot.index)}
                      title={`Upload photo into frame ${slot.index + 1}`}
                      className="flex h-full w-full flex-col items-center justify-center gap-1 text-[#8C8A82] transition-colors hover:bg-[#E5E0D5] hover:text-[#18181B] disabled:opacity-50"
                    >
                      <span className="font-mono text-xs font-medium">
                        {String(slot.index + 1).padStart(2, "0")}
                      </span>
                      <Upload className="h-3 w-3 opacity-70" />
                    </button>
                  )}

                  {photo && (
                    <span className="absolute top-1.5 left-1.5 rounded bg-[#18181B]/75 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#F7F6F2]">
                      {String(slot.index + 1).padStart(2, "0")}
                    </span>
                  )}
                </div>

                {photo && (
                  <div className="flex items-center border-t border-[#E5E2DC] bg-white">
                    {onSwapPhotos && capturedCount >= 2 && (
                      <button
                        type="button"
                        disabled={!canMoveLeft || isCapturing}
                        onClick={() => onSwapPhotos(slot.index, slot.index - 1)}
                        aria-label={`Move frame ${slot.index + 1} earlier`}
                        className="flex h-7 w-6 shrink-0 items-center justify-center border-r border-[#E5E2DC] text-[#6B6B70] transition-colors hover:bg-[#F3F1EB] hover:text-[#18181B] disabled:opacity-30"
                      >
                        <ChevronLeft className="h-3 w-3" />
                      </button>
                    )}

                    {status === "ready" ? (
                      <button
                        type="button"
                        disabled={isCapturing}
                        onClick={() => handleRetakeSlot(slot.index)}
                        aria-label={`Retake frame ${slot.index + 1}`}
                        className="flex h-7 flex-1 items-center justify-center gap-1 text-[11px] font-medium text-[#18181B] transition-colors hover:bg-[#F3F1EB] disabled:opacity-45"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span className="hidden sm:inline">Retake</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isCapturing || isUploading}
                        onClick={() => triggerGalleryUpload(slot.index)}
                        aria-label={`Replace frame ${slot.index + 1} with upload`}
                        className="flex h-7 flex-1 items-center justify-center gap-1 text-[11px] font-medium text-[#18181B] transition-colors hover:bg-[#F3F1EB] disabled:opacity-45"
                      >
                        <Upload className="h-3 w-3" />
                        <span className="hidden sm:inline">Replace</span>
                      </button>
                    )}

                    {onSwapPhotos && capturedCount >= 2 && (
                      <button
                        type="button"
                        disabled={!canMoveRight || isCapturing}
                        onClick={() => onSwapPhotos(slot.index, slot.index + 1)}
                        aria-label={`Move frame ${slot.index + 1} later`}
                        className="flex h-7 w-6 shrink-0 items-center justify-center border-l border-[#E5E2DC] text-[#6B6B70] transition-colors hover:bg-[#F3F1EB] hover:text-[#18181B] disabled:opacity-30"
                      >
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
