"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_CAMERA_SETTINGS,
  sanitizeCameraSettings,
  type CameraSettings,
  type FrameThemeId,
} from "@/lib/photobooth";

const SETTINGS_STORAGE_KEY = "bidikin:camera-settings:v1";
const RECENT_FRAMES_STORAGE_KEY = "bidikin:recent-frames:v1";
const STORAGE_CHANGE_EVENT = "bidikin-prefs-change";

const EMPTY_RECENT: FrameThemeId[] = [];

let cachedSettingsKey = "";
let cachedSettingsParsed: CameraSettings = DEFAULT_CAMERA_SETTINGS;
let cachedRecentRaw: string | null = null;
let cachedRecentParsed: FrameThemeId[] = EMPTY_RECENT;

function getSystemReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function subscribePrefs(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(STORAGE_CHANGE_EVENT, handler);

  const mq =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  mq?.addEventListener?.("change", handler);

  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(STORAGE_CHANGE_EVENT, handler);
    mq?.removeEventListener?.("change", handler);
  };
}

function getCameraSettingsSnapshot(): CameraSettings {
  if (typeof window === "undefined") return DEFAULT_CAMERA_SETTINGS;
  const sysReduced = getSystemReducedMotion();
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    const cacheKey = `${raw ?? "null"}|${sysReduced}`;
    if (cacheKey === cachedSettingsKey) return cachedSettingsParsed;

    const parsed = raw ? JSON.parse(raw) : null;
    const normalized = sanitizeCameraSettings(parsed, sysReduced);
    cachedSettingsKey = cacheKey;
    cachedSettingsParsed = normalized;
    return normalized;
  } catch {
    return sanitizeCameraSettings(null, sysReduced);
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

  const updateSettings = useCallback((patch: Partial<CameraSettings>) => {
    if (typeof window === "undefined") return;
    const sysReduced = getSystemReducedMotion();
    const current = getCameraSettingsSnapshot();
    const next = sanitizeCameraSettings({ ...current, ...patch }, sysReduced);
    try {
      const serialized = JSON.stringify(next);
      cachedSettingsKey = `${serialized}|${sysReduced}`;
      cachedSettingsParsed = next;
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
      notifyPrefsChanged();
    } catch {
      // Ignore storage quota errors
    }
  }, []);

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
