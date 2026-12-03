"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { CameraSettings, FrameThemeId } from "@/lib/photobooth";

const SETTINGS_STORAGE_KEY = "bidikin:camera-settings:v1";
const RECENT_FRAMES_STORAGE_KEY = "bidikin:recent-frames:v1";
const STORAGE_CHANGE_EVENT = "bidikin-prefs-change";

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  countdownSeconds: 3,
  defaultFacingMode: "user",
  mirrorSelfie: true,
  showGrid: false,
  soundEnabled: true,
  virtualFlash: false,
};

const EMPTY_RECENT: FrameThemeId[] = [];

let cachedSettingsRaw: string | null = null;
let cachedSettingsParsed: CameraSettings = DEFAULT_CAMERA_SETTINGS;
let cachedRecentRaw: string | null = null;
let cachedRecentParsed: FrameThemeId[] = EMPTY_RECENT;

function subscribePrefs(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(STORAGE_CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(STORAGE_CHANGE_EVENT, handler);
  };
}

function getCameraSettingsSnapshot(): CameraSettings {
  if (typeof window === "undefined") return DEFAULT_CAMERA_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_CAMERA_SETTINGS;
    if (raw === cachedSettingsRaw) return cachedSettingsParsed;

    const parsed = JSON.parse(raw) as Partial<CameraSettings>;
    const normalized: CameraSettings = {
      countdownSeconds: parsed.countdownSeconds === 5 ? 5 : 3,
      defaultFacingMode:
        parsed.defaultFacingMode === "environment" ? "environment" : "user",
      mirrorSelfie:
        typeof parsed.mirrorSelfie === "boolean"
          ? parsed.mirrorSelfie
          : DEFAULT_CAMERA_SETTINGS.mirrorSelfie,
      showGrid:
        typeof parsed.showGrid === "boolean"
          ? parsed.showGrid
          : DEFAULT_CAMERA_SETTINGS.showGrid,
      soundEnabled:
        typeof parsed.soundEnabled === "boolean"
          ? parsed.soundEnabled
          : DEFAULT_CAMERA_SETTINGS.soundEnabled,
      virtualFlash:
        typeof parsed.virtualFlash === "boolean"
          ? parsed.virtualFlash
          : DEFAULT_CAMERA_SETTINGS.virtualFlash,
    };

    cachedSettingsRaw = raw;
    cachedSettingsParsed = normalized;
    return normalized;
  } catch {
    return DEFAULT_CAMERA_SETTINGS;
  }
}

function getServerSettingsSnapshot(): CameraSettings {
  return DEFAULT_CAMERA_SETTINGS;
}

function getRecentFramesSnapshot(): FrameThemeId[] {
  if (typeof window === "undefined") return EMPTY_RECENT;
  try {
    const raw = window.localStorage.getItem(RECENT_FRAMES_STORAGE_KEY);
    if (!raw) return EMPTY_RECENT;
    if (raw === cachedRecentRaw) return cachedRecentParsed;

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_RECENT;
    const valid = parsed.filter(
      (id): id is FrameThemeId => typeof id === "string" && id !== "custom-upload"
    );
    cachedRecentRaw = raw;
    cachedRecentParsed = valid.slice(0, 4);
    return cachedRecentParsed;
  } catch {
    return EMPTY_RECENT;
  }
}

function getServerRecentSnapshot(): FrameThemeId[] {
  return EMPTY_RECENT;
}

function notifyPrefsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STORAGE_CHANGE_EVENT));
  }
}

export function useCameraSettings() {
  const settings = useSyncExternalStore(
    subscribePrefs,
    getCameraSettingsSnapshot,
    getServerSettingsSnapshot
  );

  const updateSettings = useCallback(
    (patch: Partial<CameraSettings>) => {
      if (typeof window === "undefined") return;
      const current = getCameraSettingsSnapshot();
      const next: CameraSettings = { ...current, ...patch };
      try {
        const serialized = JSON.stringify(next);
        cachedSettingsRaw = serialized;
        cachedSettingsParsed = next;
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
        notifyPrefsChanged();
      } catch {
        // Ignore storage quota errors
      }
    },
    []
  );

  return { settings, updateSettings };
}

export function useRecentFrames() {
  const recentFrames = useSyncExternalStore(
    subscribePrefs,
    getRecentFramesSnapshot,
    getServerRecentSnapshot
  );

  const recordRecentFrame = useCallback((themeId: FrameThemeId) => {
    if (typeof window === "undefined" || themeId === "custom-upload") return;
    const current = getRecentFramesSnapshot();
    const next = [themeId, ...current.filter((id) => id !== themeId)].slice(
      0,
      4
    );
    try {
      const serialized = JSON.stringify(next);
      cachedRecentRaw = serialized;
      cachedRecentParsed = next;
      window.localStorage.setItem(RECENT_FRAMES_STORAGE_KEY, serialized);
      notifyPrefsChanged();
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  return { recentFrames, recordRecentFrame };
}
