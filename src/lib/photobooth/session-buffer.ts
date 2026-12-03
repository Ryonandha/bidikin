import type { CapturedPhoto, PhotoboothTemplate } from "./types";

export const MAX_PHOTO_BUFFER_SLOTS = 4;

export function createEmptyPhotoBuffer(): Array<CapturedPhoto | null> {
  return Array.from({ length: MAX_PHOTO_BUFFER_SLOTS }, () => null);
}

/**
 * Updates a single slot inside the persistent 4-slot photo buffer without
 * trimming slots outside the currently active layout.
 */
export function setPhotoInBuffer(
  buffer: Array<CapturedPhoto | null>,
  slotIndex: number,
  photo: CapturedPhoto | null
): Array<CapturedPhoto | null> {
  const next = Array.from(
    { length: Math.max(MAX_PHOTO_BUFFER_SLOTS, buffer.length) },
    (_, i) => buffer[i] ?? null
  );
  if (slotIndex < 0 || slotIndex >= next.length) return next;
  next[slotIndex] = photo ? { ...photo, slotIndex } : null;
  return next;
}

export function swapPhotosInBuffer(
  buffer: Array<CapturedPhoto | null>,
  indexA: number,
  indexB: number
): Array<CapturedPhoto | null> {
  if (
    indexA < 0 ||
    indexB < 0 ||
    indexA >= buffer.length ||
    indexB >= buffer.length ||
    indexA === indexB
  ) {
    return buffer;
  }

  const next = [...buffer];
  const photoA = next[indexA];
  const photoB = next[indexB];
  next[indexA] = photoB ? { ...photoB, slotIndex: indexA } : null;
  next[indexB] = photoA ? { ...photoA, slotIndex: indexB } : null;
  return next;
}

export function togglePhotoFlipInBuffer(
  buffer: Array<CapturedPhoto | null>,
  slotIndex: number
): Array<CapturedPhoto | null> {
  if (slotIndex < 0 || slotIndex >= buffer.length) return buffer;
  const target = buffer[slotIndex];
  if (!target) return buffer;

  const next = [...buffer];
  next[slotIndex] = { ...target, flipped: !target.flipped };
  return next;
}

export function getPhotosForTemplate(
  buffer: Array<CapturedPhoto | null>,
  template: PhotoboothTemplate
): Array<CapturedPhoto | null> {
  return Array.from(
    { length: template.slotCount },
    (_, idx) => buffer[idx] ?? null
  );
}
