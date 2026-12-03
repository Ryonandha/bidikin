"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { BoomerangStudio } from "./BoomerangStudio";
import { CameraStage } from "./CameraStage";
import { CandidContactSheetModal } from "./CandidContactSheetModal";
import { CinemagraphStudio } from "./CinemagraphStudio";
import { GalleryStage } from "./GalleryStage";
import { LandingStage } from "./LandingStage";
import { SettingsDrawer } from "./SettingsDrawer";
import { StripPreviewPanel } from "./StripPreviewPanel";
import {
  useCameraSettings,
  useRecentFrames,
} from "@/hooks/useStudioPreferences";
import {
  blobToDataUrl,
  BOOMERANG_SIZE,
  CINEMAGRAPH_SIZE,
  clearGalleryItems,
  clearOverlayCache,
  createCanvasThumbnailDataUrl,
  createEmptyPhotoBuffer,
  createGalleryItemId,
  DEFAULT_TEMPLATE_ID,
  deleteGalleryItems,
  downloadRawCapturedPhotos,
  getPhotosForTemplate,
  getTemplate,
  importGalleryBackup,
  listGalleryItems,
  listTemplates,
  loadPhotoFromDataUrl,
  loadPhotoFromFile,
  saveGalleryItem,
  setPhotoInBuffer,
  swapPhotosInBuffer,
  togglePhotoFlipInBuffer,
  type BoomerangBorderStyle,
  type BoomerangFrame,
  type CandidPhoto,
  type CapturedPhoto,
  type CaptureModeId,
  type CinemagraphBorderStyle,
  type CinemagraphFrame,
  type CinemagraphLoopMode,
  type FilterId,
  type FrameThemeId,
  type GalleryItem,
  type GalleryLayoutId,
  type StudioStage,
  type TemplateId,
} from "@/lib/photobooth";

const subscribeNoop = () => () => {};

function toGalleryLayoutId(id: TemplateId): GalleryLayoutId {
  switch (id) {
    case "strip-3":
      return "strip-3";
    case "grid-2x2":
      return "grid-2x2";
    case "polaroid":
      return "polaroid";
    default:
      return "strip-4";
  }
}

export function PhotoboothStudio() {
  const templates = listTemplates();
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const { settings, updateSettings } = useCameraSettings();
  const { recentFrames, recordRecentFrame } = useRecentFrames();

  const [stage, setStage] = useState<StudioStage>("landing");
  const [returnStageFromGallery, setReturnStageFromGallery] =
    useState<StudioStage>("landing");
  const [captureMode, setCaptureMode] =
    useState<CaptureModeId>(DEFAULT_TEMPLATE_ID);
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

  // Persistent 4-slot photo buffer so switching layouts never discards slot 3/4
  const [photoBuffer, setPhotoBuffer] = useState<Array<CapturedPhoto | null>>(
    () => createEmptyPhotoBuffer()
  );
  const [candidPhotos, setCandidPhotos] = useState<CandidPhoto[]>([]);
  const [boomerangFrames, setBoomerangFrames] = useState<BoomerangFrame[]>([]);
  const [cinemagraphFrames, setCinemagraphFrames] = useState<CinemagraphFrame[]>(
    []
  );
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [galleryToast, setGalleryToast] = useState<string | null>(null);

  const [retakeTargetSlot, setRetakeTargetSlot] = useState<number | null>(null);
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [candidModalOpen, setCandidModalOpen] = useState<boolean>(false);
  const [printRevealKey, setPrintRevealKey] = useState<number>(1);
  const [capturedTimestamp, setCapturedTimestamp] = useState<Date | null>(null);

  const activeOverlayUrlRef = useRef<string | null>(null);
  const stripGalleryIdRef = useRef<string>("");
  const stripSavedOnceRef = useRef<boolean>(false);
  const stripGifGalleryIdRef = useRef<string>("");
  const stripGifSavedOnceRef = useRef<boolean>(false);
  const boomerangGalleryIdRef = useRef<string>("");
  const boomerangSavedOnceRef = useRef<boolean>(false);
  const cinemagraphGalleryIdRef = useRef<string>("");
  const toastTimerRef = useRef<number | null>(null);
  const photoBufferRef = useRef(photoBuffer);
  const settingsRef = useRef(settings);

  useEffect(() => {
    photoBufferRef.current = photoBuffer;
  }, [photoBuffer]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const template = getTemplate(templateId);

  const sessionTimestamp = useMemo(() => {
    if (capturedTimestamp) return capturedTimestamp;
    return isClient ? new Date() : null;
  }, [capturedTimestamp, isClient]);

  // Sync Darkroom class on <html> so page overscroll/body matches
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle(
      "darkroom",
      settings.darkroomMode
    );
    document.documentElement.classList.toggle(
      "reduce-motion",
      settings.reduceMotion
    );
  }, [settings.darkroomMode, settings.reduceMotion]);

  // Load IndexedDB gallery items once on client mount
  useEffect(() => {
    let cancelled = false;
    void listGalleryItems().then((items) => {
      if (!cancelled) {
        setGalleryItems(items);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (activeOverlayUrlRef.current) {
        clearOverlayCache(activeOverlayUrlRef.current);
        URL.revokeObjectURL(activeOverlayUrlRef.current);
        activeOverlayUrlRef.current = null;
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showSavedToast = useCallback((text = "Tersimpan di Galeri") => {
    setGalleryToast(text);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setGalleryToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  const enterStudioStage = useCallback(() => {
    setPrintRevealKey((k) => k + 1);
    setStage("studio");
  }, []);

  const openGalleryFrom = useCallback((fromStage: StudioStage) => {
    setReturnStageFromGallery(fromStage);
    setStage("gallery");
  }, []);

  const handleFrameThemeChange = useCallback(
    (nextThemeId: FrameThemeId) => {
      setFrameTheme(nextThemeId);
      recordRecentFrame(nextThemeId);
    },
    [recordRecentFrame]
  );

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

  const handleCaptureModeChange = useCallback(
    (nextMode: CaptureModeId) => {
      if (isCapturing) return;
      setCaptureMode(nextMode);
      if (nextMode !== "boomerang" && nextMode !== "cinemagraph") {
        setTemplateId(nextMode);
      }
      setRetakeTargetSlot(null);
    },
    [isCapturing]
  );

  const handleTemplateChangeInStudio = useCallback((nextId: TemplateId) => {
    setTemplateId(nextId);
    setCaptureMode(nextId);
    setRetakeTargetSlot(null);
    stripGifGalleryIdRef.current = "";
    stripGifSavedOnceRef.current = false;
  }, []);

  const handlePhotoCaptured = useCallback(
    (slotIndex: number, photo: CapturedPhoto) => {
      setCapturedTimestamp(new Date());
      setPhotoBuffer((prev) => {
        const next = setPhotoInBuffer(prev, slotIndex, photo);
        photoBufferRef.current = next;
        return next;
      });
    },
    []
  );

  const handleCandidCaptured = useCallback((candid: CandidPhoto) => {
    setCandidPhotos((prev) => [...prev, candid]);
  }, []);

  const handleFlipSlot = useCallback((slotIndex: number) => {
    setPhotoBuffer((prev) => togglePhotoFlipInBuffer(prev, slotIndex));
  }, []);

  const handleSwapSlots = useCallback((indexA: number, indexB: number) => {
    setPhotoBuffer((prev) => swapPhotosInBuffer(prev, indexA, indexB));
  }, []);

  const handleResetSession = useCallback(() => {
    if (isCapturing) return;
    setPhotoBuffer(createEmptyPhotoBuffer());
    photoBufferRef.current = createEmptyPhotoBuffer();
    setCandidPhotos([]);
    setRetakeTargetSlot(null);
    setCapturedTimestamp(new Date());
    stripGalleryIdRef.current = createGalleryItemId();
    stripSavedOnceRef.current = false;
    stripGifGalleryIdRef.current = createGalleryItemId();
    stripGifSavedOnceRef.current = false;
  }, [isCapturing]);

  const handleStartNewSessionFromStudio = useCallback(() => {
    const empty = createEmptyPhotoBuffer();
    setPhotoBuffer(empty);
    photoBufferRef.current = empty;
    setCandidPhotos([]);
    setRetakeTargetSlot(null);
    setCandidModalOpen(false);
    setCapturedTimestamp(new Date());
    stripGalleryIdRef.current = createGalleryItemId();
    stripSavedOnceRef.current = false;
    stripGifGalleryIdRef.current = createGalleryItemId();
    stripGifSavedOnceRef.current = false;
    setStage("booth");
  }, []);

  const handleRetakeSlotInBooth = useCallback((slotIndex: number) => {
    setCaptureMode(templateId);
    setRetakeTargetSlot(slotIndex);
    setStage("booth");
  }, [templateId]);

  const handleStripCaptureComplete = useCallback(() => {
    if (!settingsRef.current.autoSaveRaw) return;
    const currentVisible = getPhotosForTemplate(
      photoBufferRef.current,
      getTemplate(templateId)
    );
    void downloadRawCapturedPhotos(currentVisible);
  }, [templateId]);

  const handleBoomerangComplete = useCallback((frames: BoomerangFrame[]) => {
    setBoomerangFrames(frames);
    setCapturedTimestamp(new Date());
    boomerangGalleryIdRef.current = createGalleryItemId();
    boomerangSavedOnceRef.current = false;
    setStage("boomerang");
  }, []);

  const handleCinemagraphComplete = useCallback((frames: CinemagraphFrame[]) => {
    setCinemagraphFrames(frames);
    setCapturedTimestamp(new Date());
    cinemagraphGalleryIdRef.current = createGalleryItemId();
    setStage("cinemagraph");
  }, []);

  const handleLandingGalleryUpload = useCallback(
    async (files: File[]) => {
      let nextBuffer = createEmptyPhotoBuffer();
      const maxSlots = Math.min(files.length, 4);

      for (let i = 0; i < maxSlots; i++) {
        const photo = await loadPhotoFromFile(files[i], i);
        nextBuffer = setPhotoInBuffer(nextBuffer, i, photo);
      }

      setPhotoBuffer(nextBuffer);
      photoBufferRef.current = nextBuffer;
      setCandidPhotos([]);
      setRetakeTargetSlot(null);
      setCapturedTimestamp(new Date());
      stripGalleryIdRef.current = createGalleryItemId();
      stripSavedOnceRef.current = false;
      stripGifGalleryIdRef.current = createGalleryItemId();
      stripGifSavedOnceRef.current = false;

      if (captureMode === "boomerang" || captureMode === "cinemagraph") {
        setCaptureMode(templateId);
      }

      const activeFilled = getPhotosForTemplate(nextBuffer, template).every(
        Boolean
      );
      if (activeFilled) {
        enterStudioStage();
      } else {
        setStage("booth");
      }
    },
    [captureMode, enterStudioStage, template, templateId]
  );

  const handleUseCandidInSlot = useCallback(
    async (candid: CandidPhoto, targetSlotIndex: number) => {
      const converted = await loadPhotoFromDataUrl(
        candid.dataUrl,
        targetSlotIndex,
        candid.mirrored
      );
      setPhotoBuffer((prev) => {
        const existingMotion = prev[targetSlotIndex]?.motionFrames;
        const photoWithMotion = existingMotion
          ? { ...converted, motionFrames: existingMotion }
          : converted;
        const next = setPhotoInBuffer(prev, targetSlotIndex, photoWithMotion);
        photoBufferRef.current = next;
        return next;
      });
      setCapturedTimestamp(new Date());
      setCandidModalOpen(false);
    },
    []
  );

  const handleAutoSaveStripToGallery = useCallback(
    async (exportCanvas: HTMLCanvasElement) => {
      const layoutId = toGalleryLayoutId(template.id);

      if (!stripGalleryIdRef.current) {
        stripGalleryIdRef.current = createGalleryItemId();
      }
      const dataUrl = exportCanvas.toDataURL("image/png");
      const thumbnailDataUrl = createCanvasThumbnailDataUrl(exportCanvas, 380);
      const item: GalleryItem = {
        id: stripGalleryIdRef.current,
        createdAt: (sessionTimestamp ?? new Date()).toISOString(),
        layoutId,
        mimeType: "image/png",
        caption: caption.trim() || template.defaultCaption,
        themeId: frameTheme,
        dataUrl,
        thumbnailDataUrl,
        width: exportCanvas.width,
        height: exportCanvas.height,
      };

      await saveGalleryItem(item);
      const updated = await listGalleryItems();
      setGalleryItems(updated);

      if (!stripSavedOnceRef.current) {
        stripSavedOnceRef.current = true;
        showSavedToast("Tersimpan di Galeri");
      }
    },
    [
      caption,
      frameTheme,
      sessionTimestamp,
      showSavedToast,
      template.defaultCaption,
      template.id,
    ]
  );

  const handleSaveStripGifToGallery = useCallback(
    async (gifBlob: Blob) => {
      const layoutId = toGalleryLayoutId(template.id);
      if (!stripGifGalleryIdRef.current) {
        stripGifGalleryIdRef.current = createGalleryItemId();
      }
      const dataUrl = await blobToDataUrl(gifBlob);
      const item: GalleryItem = {
        id: stripGifGalleryIdRef.current,
        createdAt: (sessionTimestamp ?? new Date()).toISOString(),
        layoutId,
        mimeType: "image/gif",
        caption: caption.trim() || template.defaultCaption,
        themeId: frameTheme,
        dataUrl,
        thumbnailDataUrl: dataUrl,
      };

      await saveGalleryItem(item);
      const updated = await listGalleryItems();
      setGalleryItems(updated);

      if (!stripGifSavedOnceRef.current) {
        stripGifSavedOnceRef.current = true;
        showSavedToast("GIF tersimpan di Galeri");
      }
    },
    [
      caption,
      frameTheme,
      sessionTimestamp,
      showSavedToast,
      template.defaultCaption,
      template.id,
    ]
  );

  const upsertSquareGifToGallery = useCallback(
    async (params: {
      idRef: React.MutableRefObject<string>;
      gifBlob: Blob;
      layoutId: "boomerang" | "cinemagraph";
      caption: string;
      themeId: string;
      size: number;
    }) => {
      if (!params.idRef.current) {
        params.idRef.current = createGalleryItemId();
      }
      const dataUrl = await blobToDataUrl(params.gifBlob);
      const item: GalleryItem = {
        id: params.idRef.current,
        createdAt: (sessionTimestamp ?? new Date()).toISOString(),
        layoutId: params.layoutId,
        mimeType: "image/gif",
        caption: params.caption,
        themeId: params.themeId,
        dataUrl,
        thumbnailDataUrl: dataUrl,
        width: params.size,
        height: params.size,
      };

      await saveGalleryItem(item);
      const updated = await listGalleryItems();
      setGalleryItems(updated);
    },
    [sessionTimestamp]
  );

  const handleSaveBoomerangToGallery = useCallback(
    async (gifBlob: Blob, borderStyle: BoomerangBorderStyle) => {
      await upsertSquareGifToGallery({
        idRef: boomerangGalleryIdRef,
        gifBlob,
        layoutId: "boomerang",
        caption: "BOOMERANG",
        themeId: borderStyle,
        size: BOOMERANG_SIZE,
      });

      if (!boomerangSavedOnceRef.current) {
        boomerangSavedOnceRef.current = true;
        showSavedToast("Tersimpan di Galeri");
      }
    },
    [showSavedToast, upsertSquareGifToGallery]
  );

  const handleSaveCinemagraphToGallery = useCallback(
    async (
      gifBlob: Blob,
      options: {
        borderStyle: CinemagraphBorderStyle;
        loopMode: CinemagraphLoopMode;
      }
    ) => {
      await upsertSquareGifToGallery({
        idRef: cinemagraphGalleryIdRef,
        gifBlob,
        layoutId: "cinemagraph",
        caption: "CINEMAGRAPH",
        themeId: `${options.borderStyle}:${options.loopMode}`,
        size: CINEMAGRAPH_SIZE,
      });

      showSavedToast("Tersimpan di Galeri");
    },
    [showSavedToast, upsertSquareGifToGallery]
  );

  const handleDeleteGalleryItems = useCallback(async (ids: string[]) => {
    await deleteGalleryItems(ids);
    const updated = await listGalleryItems();
    setGalleryItems(updated);
  }, []);

  const handleClearGalleryAll = useCallback(async () => {
    await clearGalleryItems();
    setGalleryItems([]);
  }, []);

  const handleImportGalleryBackup = useCallback(async (rawJson: string) => {
    const result = await importGalleryBackup(rawJson);
    const updated = await listGalleryItems();
    setGalleryItems(updated);
    return result;
  }, []);

  return (
    <div
      className={`${settings.darkroomMode ? "darkroom" : ""} ${
        settings.reduceMotion ? "reduce-motion" : ""
      } min-h-dvh bg-[var(--studio-bg)] text-[var(--studio-ink)]`}
    >
      {stage === "landing" && (
        <LandingStage
          galleryCount={galleryItems.length}
          onStartBooth={() => setStage("booth")}
          onOpenGallery={() => openGalleryFrom("landing")}
          onUploadFromGallery={handleLandingGalleryUpload}
        />
      )}

      {stage === "booth" && (
        <CameraStage
          templates={templates}
          captureMode={captureMode}
          template={template}
          onCaptureModeChange={handleCaptureModeChange}
          filterId={filterId}
          onFilterChange={setFilterId}
          photos={photoBuffer}
          settings={settings}
          onUpdateSettings={updateSettings}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenGallery={() => openGalleryFrom("booth")}
          onBackHome={() => {
            setRetakeTargetSlot(null);
            setStage("landing");
          }}
          onGoToStudio={enterStudioStage}
          onPhotoCaptured={handlePhotoCaptured}
          onCandidCaptured={handleCandidCaptured}
          onStripCaptureComplete={handleStripCaptureComplete}
          onBoomerangComplete={handleBoomerangComplete}
          onCinemagraphComplete={handleCinemagraphComplete}
          onResetSession={handleResetSession}
          onCapturingChange={setIsCapturing}
          retakeTargetSlot={retakeTargetSlot}
          onClearRetakeTarget={() => setRetakeTargetSlot(null)}
        />
      )}

      {stage === "studio" && (
        <StripPreviewPanel
          templates={templates}
          template={template}
          onTemplateChange={handleTemplateChangeInStudio}
          photos={photoBuffer}
          candidPhotos={candidPhotos}
          frameTheme={frameTheme}
          recentFrames={recentFrames}
          onFrameThemeChange={handleFrameThemeChange}
          filterId={filterId}
          onFilterChange={setFilterId}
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
          onFlipSlot={handleFlipSlot}
          onSwapSlots={handleSwapSlots}
          onReplaceSlotPhoto={handlePhotoCaptured}
          onRetakeSlotInBooth={handleRetakeSlotInBooth}
          onBackToBooth={() => {
            setRetakeTargetSlot(null);
            setStage("booth");
          }}
          onOpenGallery={() => openGalleryFrom("studio")}
          onStartNewSession={handleStartNewSessionFromStudio}
          onOpenCandidModal={() => setCandidModalOpen(true)}
          onAutoSaveStrip={handleAutoSaveStripToGallery}
          onSaveStripGif={handleSaveStripGifToGallery}
          galleryToast={galleryToast}
          printRevealKey={printRevealKey}
          sessionTimestamp={sessionTimestamp}
        />
      )}

      {stage === "boomerang" && (
        <BoomerangStudio
          frames={boomerangFrames}
          sessionTimestamp={sessionTimestamp}
          galleryToast={galleryToast}
          onRetakeBoomerang={() => {
            setCaptureMode("boomerang");
            setStage("booth");
          }}
          onBackToBooth={() => {
            setCaptureMode("boomerang");
            setStage("booth");
          }}
          onOpenGallery={() => openGalleryFrom("boomerang")}
          onSaveBoomerangToGallery={handleSaveBoomerangToGallery}
        />
      )}

      {stage === "cinemagraph" && (
        <CinemagraphStudio
          frames={cinemagraphFrames}
          sessionTimestamp={sessionTimestamp}
          galleryToast={galleryToast}
          onRetakeCinemagraph={() => {
            setCaptureMode("cinemagraph");
            setStage("booth");
          }}
          onBackToBooth={() => {
            setCaptureMode("cinemagraph");
            setStage("booth");
          }}
          onOpenGallery={() => openGalleryFrom("cinemagraph")}
          onSaveCinemagraphToGallery={handleSaveCinemagraphToGallery}
        />
      )}

      {stage === "gallery" && (
        <GalleryStage
          items={galleryItems}
          onBackHome={() =>
            setStage(
              returnStageFromGallery === "gallery"
                ? "landing"
                : returnStageFromGallery
            )
          }
          onStartBooth={() => setStage("booth")}
          onDeleteItems={handleDeleteGalleryItems}
          onClearAll={handleClearGalleryAll}
          onImportBackup={handleImportGalleryBackup}
        />
      )}

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
      />

      <CandidContactSheetModal
        open={candidModalOpen}
        onClose={() => setCandidModalOpen(false)}
        candidPhotos={candidPhotos}
        slotCount={template.slotCount}
        filterId={filterId}
        onUseCandidInSlot={handleUseCandidInSlot}
      />
    </div>
  );
}
