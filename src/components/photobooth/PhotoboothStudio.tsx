"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { CandidContactSheetModal } from "./CandidContactSheetModal";
import { CameraStage } from "./CameraStage";
import { LandingStage } from "./LandingStage";
import { SettingsDrawer } from "./SettingsDrawer";
import { StripPreviewPanel } from "./StripPreviewPanel";
import {
  useCameraSettings,
  useRecentFrames,
} from "@/hooks/useStudioPreferences";
import {
  clearOverlayCache,
  createEmptyPhotoBuffer,
  DEFAULT_TEMPLATE_ID,
  getPhotosForTemplate,
  getTemplate,
  listTemplates,
  loadPhotoFromDataUrl,
  loadPhotoFromFile,
  setPhotoInBuffer,
  swapPhotosInBuffer,
  togglePhotoFlipInBuffer,
  type CandidPhoto,
  type CapturedPhoto,
  type FilterId,
  type FrameThemeId,
  type StudioStage,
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

  const { settings, updateSettings } = useCameraSettings();
  const { recentFrames, recordRecentFrame } = useRecentFrames();

  const [stage, setStage] = useState<StudioStage>("landing");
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
  const [retakeTargetSlot, setRetakeTargetSlot] = useState<number | null>(null);
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [candidModalOpen, setCandidModalOpen] = useState<boolean>(false);
  const [printRevealKey, setPrintRevealKey] = useState<number>(1);
  const [capturedTimestamp, setCapturedTimestamp] = useState<Date | null>(null);

  const activeOverlayUrlRef = useRef<string | null>(null);
  const template = getTemplate(templateId);

  const sessionTimestamp = useMemo(() => {
    if (capturedTimestamp) return capturedTimestamp;
    return isClient ? new Date() : null;
  }, [capturedTimestamp, isClient]);

  useEffect(() => {
    return () => {
      if (activeOverlayUrlRef.current) {
        clearOverlayCache(activeOverlayUrlRef.current);
        URL.revokeObjectURL(activeOverlayUrlRef.current);
        activeOverlayUrlRef.current = null;
      }
    };
  }, []);

  const enterStudioStage = useCallback(() => {
    setPrintRevealKey((k) => k + 1);
    setStage("studio");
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

  const handleTemplateChange = useCallback(
    (nextId: TemplateId) => {
      if (isCapturing || nextId === templateId) return;
      setTemplateId(nextId);
      setRetakeTargetSlot(null);
    },
    [isCapturing, templateId]
  );

  const handlePhotoCaptured = useCallback(
    (slotIndex: number, photo: CapturedPhoto) => {
      setCapturedTimestamp(new Date());
      setPhotoBuffer((prev) => setPhotoInBuffer(prev, slotIndex, photo));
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
    setCandidPhotos([]);
    setRetakeTargetSlot(null);
    setCapturedTimestamp(new Date());
  }, [isCapturing]);

  const handleStartNewSessionFromStudio = useCallback(() => {
    setPhotoBuffer(createEmptyPhotoBuffer());
    setCandidPhotos([]);
    setRetakeTargetSlot(null);
    setCandidModalOpen(false);
    setCapturedTimestamp(new Date());
    setStage("booth");
  }, []);

  const handleRetakeSlotInBooth = useCallback((slotIndex: number) => {
    setRetakeTargetSlot(slotIndex);
    setStage("booth");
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
      setCandidPhotos([]);
      setRetakeTargetSlot(null);
      setCapturedTimestamp(new Date());

      const activeFilled = getPhotosForTemplate(nextBuffer, template).every(
        Boolean
      );
      if (activeFilled) {
        enterStudioStage();
      } else {
        setStage("booth");
      }
    },
    [enterStudioStage, template]
  );

  const handleUseCandidInSlot = useCallback(
    async (candid: CandidPhoto, targetSlotIndex: number) => {
      const converted = await loadPhotoFromDataUrl(
        candid.dataUrl,
        targetSlotIndex,
        candid.mirrored
      );
      setPhotoBuffer((prev) =>
        setPhotoInBuffer(prev, targetSlotIndex, converted)
      );
      setCapturedTimestamp(new Date());
      setCandidModalOpen(false);
    },
    []
  );

  return (
    <>
      {stage === "landing" && (
        <LandingStage
          onStartBooth={() => setStage("booth")}
          onUploadFromGallery={handleLandingGalleryUpload}
        />
      )}

      {stage === "booth" && (
        <CameraStage
          templates={templates}
          template={template}
          onTemplateChange={handleTemplateChange}
          filterId={filterId}
          onFilterChange={setFilterId}
          photos={photoBuffer}
          settings={settings}
          onUpdateSettings={updateSettings}
          onOpenSettings={() => setSettingsOpen(true)}
          onBackHome={() => {
            setRetakeTargetSlot(null);
            setStage("landing");
          }}
          onGoToStudio={enterStudioStage}
          onPhotoCaptured={handlePhotoCaptured}
          onCandidCaptured={handleCandidCaptured}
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
          onTemplateChange={handleTemplateChange}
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
          onStartNewSession={handleStartNewSessionFromStudio}
          onOpenCandidModal={() => setCandidModalOpen(true)}
          printRevealKey={printRevealKey}
          sessionTimestamp={sessionTimestamp}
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
    </>
  );
}
