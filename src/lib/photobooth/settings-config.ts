import type { CameraSettings } from "./types";

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  countdownSeconds: 3,
  defaultFacingMode: "user",
  mirrorSelfie: true,
  showGrid: false,
  soundEnabled: true,
  virtualFlash: false,
  autoSaveRaw: false,
  darkroomMode: false,
  reduceMotion: false,
  voiceCountdown: false,
  hapticFeedback: true,
};

/**
 * Pure sanitization helper for persisted CameraSettings, ensuring safe defaults
 * and respecting OS prefers-reduced-motion when reduceMotion has not been explicitly set.
 */
export function sanitizeCameraSettings(
  raw: unknown,
  systemPrefersReducedMotion = false
): CameraSettings {
  const defaults: CameraSettings = {
    ...DEFAULT_CAMERA_SETTINGS,
    reduceMotion: systemPrefersReducedMotion,
  };

  if (!raw || typeof raw !== "object") {
    return defaults;
  }

  const parsed = raw as Record<string, unknown>;
  return {
    countdownSeconds: parsed.countdownSeconds === 5 ? 5 : 3,
    defaultFacingMode:
      parsed.defaultFacingMode === "environment" ? "environment" : "user",
    mirrorSelfie:
      typeof parsed.mirrorSelfie === "boolean"
        ? parsed.mirrorSelfie
        : defaults.mirrorSelfie,
    showGrid:
      typeof parsed.showGrid === "boolean"
        ? parsed.showGrid
        : defaults.showGrid,
    soundEnabled:
      typeof parsed.soundEnabled === "boolean"
        ? parsed.soundEnabled
        : defaults.soundEnabled,
    virtualFlash:
      typeof parsed.virtualFlash === "boolean"
        ? parsed.virtualFlash
        : defaults.virtualFlash,
    autoSaveRaw:
      typeof parsed.autoSaveRaw === "boolean"
        ? parsed.autoSaveRaw
        : defaults.autoSaveRaw,
    darkroomMode:
      typeof parsed.darkroomMode === "boolean"
        ? parsed.darkroomMode
        : defaults.darkroomMode,
    reduceMotion:
      typeof parsed.reduceMotion === "boolean"
        ? parsed.reduceMotion
        : defaults.reduceMotion,
    voiceCountdown:
      typeof parsed.voiceCountdown === "boolean"
        ? parsed.voiceCountdown
        : defaults.voiceCountdown,
    hapticFeedback:
      typeof parsed.hapticFeedback === "boolean"
        ? parsed.hapticFeedback
        : defaults.hapticFeedback,
  };
}
