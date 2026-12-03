import { applyFilterToImageData } from "./filters";
import { encodeAnimatedGif, type GifFrameInput } from "./gif-encoder";
import { getFrameTheme, resolveThemeOverlayUrl } from "./templates";
import type {
  CapturedPhoto,
  FilterId,
  OverlayLoadStatus,
  PhotoboothTemplate,
  SlotConfig,
  StripRenderOptions,
} from "./types";

export interface CoverCropRect {
  sx: number;
  sy: number;
  sWidth: number;
  sHeight: number;
}

export type DrawableImageSource =
  | HTMLVideoElement
  | HTMLImageElement
  | HTMLCanvasElement
  | ImageBitmap;

type OverlayCacheEntry =
  | { status: "loading"; promise: Promise<HTMLImageElement | null> }
  | { status: "loaded"; image: HTMLImageElement }
  | { status: "error" };

const overlayImageCache = new Map<string, OverlayCacheEntry>();
let cachedGrainTile: HTMLCanvasElement | null = null;

/**
 * Pure geometry helper computing center-crop coordinates (CSS object-fit: cover).
 */
export function computeCoverCrop(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number
): CoverCropRect {
  if (
    sourceWidth <= 0 ||
    sourceHeight <= 0 ||
    targetWidth <= 0 ||
    targetHeight <= 0
  ) {
    return { sx: 0, sy: 0, sWidth: 0, sHeight: 0 };
  }

  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = targetWidth / targetHeight;

  if (sourceRatio > targetRatio) {
    // Source is wider than destination slot: crop left & right evenly
    const sHeight = sourceHeight;
    const sWidth = sourceHeight * targetRatio;
    const sx = (sourceWidth - sWidth) / 2;
    return { sx, sy: 0, sWidth, sHeight };
  }

  // Source is taller (or equal aspect): crop top & bottom evenly
  const sWidth = sourceWidth;
  const sHeight = sourceWidth / targetRatio;
  const sy = (sourceHeight - sHeight) / 2;
  return { sx: 0, sy, sWidth, sHeight };
}

function getSourceDimensions(source: DrawableImageSource): {
  width: number;
  height: number;
} {
  if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
    return { width: source.naturalWidth, height: source.naturalHeight };
  }
  return { width: source.width, height: source.height };
}

/**
 * Draws any video/image/canvas source into destination rect using strict
 * center-crop (object-fit: cover) so mismatched camera ratios never stretch.
 */
export function drawImageCover(
  ctx: CanvasRenderingContext2D,
  source: DrawableImageSource,
  dx: number,
  dy: number,
  dWidth: number,
  dHeight: number
): void {
  const { width: sw, height: sh } = getSourceDimensions(source);
  const crop = computeCoverCrop(sw, sh, dWidth, dHeight);
  if (crop.sWidth <= 0 || crop.sHeight <= 0) return;

  ctx.drawImage(
    source,
    crop.sx,
    crop.sy,
    crop.sWidth,
    crop.sHeight,
    dx,
    dy,
    dWidth,
    dHeight
  );
}

function buildCapturedPhotoFromCanvas(
  canvas: HTMLCanvasElement,
  slotIndex: number,
  mirrored: boolean
): CapturedPhoto {
  const { width, height } = canvas;
  const thumbCanvas = document.createElement("canvas");
  const thumbTargetWidth = 320;
  const thumbTargetHeight = Math.max(
    180,
    Math.round((height / width) * thumbTargetWidth)
  );
  thumbCanvas.width = thumbTargetWidth;
  thumbCanvas.height = thumbTargetHeight;
  const thumbCtx = thumbCanvas.getContext("2d");
  if (thumbCtx) {
    thumbCtx.drawImage(canvas, 0, 0, thumbTargetWidth, thumbTargetHeight);
  }

  return {
    slotIndex,
    source: canvas,
    thumbnailUrl: thumbCanvas.toDataURL("image/jpeg", 0.88),
    width,
    height,
    mirrored,
    capturedAt: Date.now(),
  };
}

/**
 * Captures the current video frame into an offscreen canvas with the exact
 * mirror orientation shown in the live viewfinder.
 */
export function captureVideoFrame(
  video: HTMLVideoElement,
  options: { slotIndex: number; mirrored: boolean }
): CapturedPhoto {
  const width = video.videoWidth;
  const height = video.videoHeight;

  if (!width || !height) {
    throw new Error("Camera stream does not have active video dimensions yet.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D canvas context for capture.");
  }

  ctx.save();
  if (options.mirrored) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, width, height);
  ctx.restore();

  return buildCapturedPhotoFromCanvas(canvas, options.slotIndex, options.mirrored);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Unable to decode image."));
    el.src = src;
  });
}

function captureVideoSnapshotDataUrl(
  video: HTMLVideoElement,
  options: { mirrored: boolean; maxWidth: number; quality: number }
): { dataUrl: string; width: number; height: number } | null {
  const srcW = video.videoWidth;
  const srcH = video.videoHeight;
  if (!srcW || !srcH) return null;

  const scale = Math.min(1, options.maxWidth / srcW);
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.save();
  if (options.mirrored) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, width, height);
  ctx.restore();

  return {
    dataUrl: canvas.toDataURL("image/jpeg", options.quality),
    width,
    height,
  };
}

/**
 * Captures a lightweight candid frame during countdown (max width 960px)
 * so Behind-the-Scenes contact sheets stay fast and memory-friendly.
 */
export function captureCandidDataUrl(
  video: HTMLVideoElement,
  options: { mirrored: boolean }
): { dataUrl: string; width: number; height: number } | null {
  return captureVideoSnapshotDataUrl(video, {
    mirrored: options.mirrored,
    maxWidth: 960,
    quality: 0.84,
  });
}

/**
 * Captures a lightweight Live Motion frame (max width 640px) before the shutter
 * fires so Animated GIF previews stay smooth without high memory overhead.
 */
export function captureMotionFrameDataUrl(
  video: HTMLVideoElement,
  options: { mirrored: boolean }
): string | null {
  return (
    captureVideoSnapshotDataUrl(video, {
      mirrored: options.mirrored,
      maxWidth: 640,
      quality: 0.8,
    })?.dataUrl ?? null
  );
}

/**
 * Downscales an existing photo canvas to a lightweight JPEG data URL (max width
 * 640px) for storing the final shutter pose inside `motionFrames`.
 */
export function canvasToScaledJpegDataUrl(
  sourceCanvas: HTMLCanvasElement,
  maxWidth = 640,
  quality = 0.84
): string {
  const scale = Math.min(1, maxWidth / Math.max(1, sourceCanvas.width));
  const width = Math.max(1, Math.round(sourceCanvas.width * scale));
  const height = Math.max(1, Math.round(sourceCanvas.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.drawImage(sourceCanvas, 0, 0, width, height);
  }
  return canvas.toDataURL("image/jpeg", quality);
}

/**
 * Decodes an image dataUrl or object URL into a full CapturedPhoto canvas.
 */
export async function loadPhotoFromDataUrl(
  dataUrl: string,
  slotIndex: number,
  mirrored = false
): Promise<CapturedPhoto> {
  const img = await loadImageElement(dataUrl);

  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (!natW || !natH) {
    throw new Error("Image has invalid dimensions.");
  }

  const maxEdge = 2400;
  const scale = Math.min(1, maxEdge / Math.max(natW, natH));
  const width = Math.max(1, Math.round(natW * scale));
  const height = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize canvas context for photo.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, width, height);

  return buildCapturedPhotoFromCanvas(canvas, slotIndex, mirrored);
}

/**
 * Loads an image File from the user's device gallery into a CapturedPhoto
 * normalized to at most 2400px on its longest edge so high-MP phone photos
 * remain fast while preserving crisp strip export quality.
 */
export async function loadPhotoFromFile(
  file: File,
  slotIndex: number
): Promise<CapturedPhoto> {
  if (!file.type.startsWith("image/")) {
    throw new Error(`"${file.name}" is not a supported image file.`);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    return await loadPhotoFromDataUrl(objectUrl, slotIndex, false);
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? err.message
        : `Unable to decode "${file.name}" as an image.`
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function clearOverlayCache(src?: string): void {
  if (src) {
    overlayImageCache.delete(src);
    return;
  }
  overlayImageCache.clear();
}

export function ensureOverlayImage(
  src: string
): Promise<HTMLImageElement | null> {
  if (typeof Image === "undefined") {
    return Promise.resolve(null);
  }

  const existing = overlayImageCache.get(src);
  if (existing) {
    if (existing.status === "loaded") return Promise.resolve(existing.image);
    if (existing.status === "error") return Promise.resolve(null);
    return existing.promise;
  }

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    if (!src.startsWith("blob:") && !src.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }

    img.onload = () => {
      overlayImageCache.set(src, { status: "loaded", image: img });
      resolve(img);
    };

    img.onerror = () => {
      overlayImageCache.set(src, { status: "error" });
      resolve(null);
    };

    img.src = src;
  });

  overlayImageCache.set(src, { status: "loading", promise });
  return promise;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function getGrainTileCanvas(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  if (cachedGrainTile) return cachedGrainTile;

  const size = 160;
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const tileCtx = tile.getContext("2d");
  if (!tileCtx) return null;

  const imgData = tileCtx.createImageData(size, size);
  const data = imgData.data;
  let seed = 1337;

  for (let i = 0; i < data.length; i += 4) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const isLight = (seed & 1) === 0;
    const alpha = 6 + ((seed >>> 1) & 0x0f); // subtle 6..21 alpha grain

    data[i] = isLight ? 255 : 16;
    data[i + 1] = isLight ? 255 : 16;
    data[i + 2] = isLight ? 255 : 18;
    data[i + 3] = alpha;
  }

  tileCtx.putImageData(imgData, 0, 0);
  cachedGrainTile = tile;
  return tile;
}

function renderPhotoIntoScratchCanvas(
  photo: CapturedPhoto,
  targetWidth: number,
  targetHeight: number,
  filter: FilterId
): HTMLCanvasElement {
  const scratch = document.createElement("canvas");
  scratch.width = targetWidth;
  scratch.height = targetHeight;

  const scratchCtx = scratch.getContext("2d", { willReadFrequently: true });
  if (!scratchCtx) return scratch;

  scratchCtx.imageSmoothingEnabled = true;
  scratchCtx.imageSmoothingQuality = "high";
  if (photo.flipped) {
    scratchCtx.save();
    scratchCtx.translate(targetWidth, 0);
    scratchCtx.scale(-1, 1);
    drawImageCover(scratchCtx, photo.source, 0, 0, targetWidth, targetHeight);
    scratchCtx.restore();
  } else {
    drawImageCover(scratchCtx, photo.source, 0, 0, targetWidth, targetHeight);
  }

  if (filter !== "original") {
    const imgData = scratchCtx.getImageData(0, 0, targetWidth, targetHeight);
    applyFilterToImageData(imgData, filter);
    scratchCtx.putImageData(imgData, 0, 0);
  }

  return scratch;
}

export function formatStripTimestamp(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}.${month}.${day} · ${hours}:${minutes}`;
}

function drawEmptySlotPlaceholder(
  ctx: CanvasRenderingContext2D,
  slot: SlotConfig,
  scale: number,
  bgColor: string,
  borderColor: string,
  mutedTextColor: string
): void {
  const x = Math.round(slot.x * scale);
  const y = Math.round(slot.y * scale);
  const w = Math.round(slot.width * scale);
  const h = Math.round(slot.height * scale);
  const radius = Math.round((slot.radius ?? 4) * scale);

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.lineWidth = Math.max(1, 2 * scale);
  ctx.strokeStyle = borderColor;
  ctx.stroke();

  const tickLen = Math.max(8, 28 * scale);
  const inset = Math.max(8, 32 * scale);
  ctx.strokeStyle = mutedTextColor;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(1, 2 * scale);
  ctx.beginPath();
  ctx.moveTo(x + inset, y + inset + tickLen);
  ctx.lineTo(x + inset, y + inset);
  ctx.lineTo(x + inset + tickLen, y + inset);

  ctx.moveTo(x + w - inset - tickLen, y + inset);
  ctx.lineTo(x + w - inset, y + inset);
  ctx.lineTo(x + w - inset, y + inset + tickLen);

  ctx.moveTo(x + inset, y + h - inset - tickLen);
  ctx.lineTo(x + inset, y + h - inset);
  ctx.lineTo(x + inset + tickLen, y + h - inset);

  ctx.moveTo(x + w - inset - tickLen, y + h - inset);
  ctx.lineTo(x + w - inset, y + h - inset);
  ctx.lineTo(x + w - inset, y + h - inset - tickLen);
  ctx.stroke();

  ctx.globalAlpha = 0.72;
  ctx.fillStyle = mutedTextColor;
  ctx.font = `500 ${Math.max(11, Math.round(44 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(slot.index + 1).padStart(2, "0"), x + w / 2, y + h / 2);
  ctx.restore();
}

function drawGinghamBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number
): void {
  ctx.save();
  ctx.fillStyle = "#FBF9F4";
  ctx.fillRect(0, 0, width, height);

  const cell = Math.max(8, Math.round(52 * scale));
  ctx.fillStyle = "rgba(218, 208, 191, 0.36)";
  for (let x = 0; x < width; x += cell * 2) {
    ctx.fillRect(x, 0, cell, height);
  }
  for (let y = 0; y < height; y += cell * 2) {
    ctx.fillRect(0, y, width, cell);
  }
  ctx.restore();
}

function drawEditorialBackgroundGrid(
  ctx: CanvasRenderingContext2D,
  template: PhotoboothTemplate,
  canvasWidth: number,
  canvasHeight: number,
  scale: number
): void {
  ctx.save();
  const margin = Math.round(28 * scale);
  ctx.strokeStyle = "#DED9CD";
  ctx.lineWidth = Math.max(1, 1.5 * scale);
  ctx.strokeRect(
    margin,
    margin,
    canvasWidth - margin * 2,
    canvasHeight - margin * 2
  );

  // Subtle vertical axis guide down center
  ctx.strokeStyle = "rgba(207, 201, 188, 0.45)";
  ctx.lineWidth = Math.max(1, scale);
  ctx.beginPath();
  ctx.moveTo(canvasWidth / 2, margin);
  ctx.lineTo(canvasWidth / 2, canvasHeight - margin);
  ctx.stroke();

  // Horizontal slot alignment lines
  for (const slot of template.slots) {
    const sy = Math.round(slot.y * scale);
    ctx.beginPath();
    ctx.moveTo(margin, sy);
    ctx.lineTo(canvasWidth - margin, sy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFilm35mmForeground(
  ctx: CanvasRenderingContext2D,
  template: PhotoboothTemplate,
  canvasWidth: number,
  canvasHeight: number,
  scale: number
): void {
  ctx.save();
  const isPostcard = template.id === "grid-2x2";
  const holeW = Math.max(3, Math.round((isPostcard ? 34 : 30) * scale));
  const holeH = Math.max(4, Math.round((isPostcard ? 48 : 42) * scale));
  const holeRadius = Math.max(1, Math.round(6 * scale));
  const stepY = Math.max(8, Math.round(86 * scale));
  const leftX = Math.round((isPostcard ? 22 : 18) * scale);
  const rightX = canvasWidth - leftX - holeW;

  // Punched white sprocket holes along both vertical edges
  for (let y = Math.round(32 * scale); y < canvasHeight - holeH - Math.round(24 * scale); y += stepY) {
    for (const hx of [leftX, rightX]) {
      drawRoundedRectPath(ctx, hx, y, holeW, holeH, holeRadius);
      ctx.fillStyle = "#F4F2EC";
      ctx.fill();
      ctx.strokeStyle = "#2E2E33";
      ctx.lineWidth = Math.max(0.75, 1.5 * scale);
      ctx.stroke();
    }
  }

  // Amber film rebate markings & frame numbers (01A..04A)
  const amber = "#E89B3C";
  ctx.fillStyle = amber;
  const markFontSize = Math.max(7, Math.round(18 * scale));
  ctx.font = `700 ${markFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;

  // Top edge film stock badge
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(
    "BIDIKIN 400",
    Math.round(template.slots[0].x * scale),
    Math.round(26 * scale)
  );
  ctx.textAlign = "right";
  ctx.fillText(
    "SAFETY FILM · 35MM",
    Math.round((template.footer.x + template.footer.width) * scale),
    Math.round(26 * scale)
  );

  // Frame index numbers just above each slot
  for (const slot of template.slots) {
    const sx = Math.round(slot.x * scale);
    const labelY = Math.round((slot.y - 16) * scale);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`▲ 0${slot.index + 1}A`, sx, labelY);
  }

  ctx.restore();
}

function drawEditorialForeground(
  ctx: CanvasRenderingContext2D,
  template: PhotoboothTemplate,
  canvasWidth: number,
  canvasHeight: number,
  scale: number
): void {
  ctx.save();
  const margin = Math.round(28 * scale);
  const tick = Math.max(5, Math.round(14 * scale));

  // Corner registration crosshairs
  ctx.strokeStyle = "#18181B";
  ctx.lineWidth = Math.max(1, 2 * scale);
  const corners = [
    [margin, margin],
    [canvasWidth - margin, margin],
    [margin, canvasHeight - margin],
    [canvasWidth - margin, canvasHeight - margin],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx - tick, cy);
    ctx.lineTo(cx + tick, cy);
    ctx.moveTo(cx, cy - tick);
    ctx.lineTo(cx, cy + tick);
    ctx.stroke();
  }

  // Top editorial metadata strip
  const labelSize = Math.max(7, Math.round(18 * scale));
  ctx.fillStyle = "#6B6860";
  ctx.font = `600 ${labelSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(
    "ARCHIVE // SER. 04",
    Math.round(template.slots[0].x * scale),
    Math.round(26 * scale)
  );
  ctx.textAlign = "right";
  ctx.fillText(
    `${template.dimensions.width}×${template.dimensions.height}`,
    Math.round((template.footer.x + template.footer.width) * scale),
    Math.round(26 * scale)
  );

  // Frame FIG labels & studio red dot on first slot
  for (const slot of template.slots) {
    const sx = Math.round(slot.x * scale);
    const labelY = Math.round((slot.y - 15) * scale);
    ctx.fillStyle = slot.index === 0 ? "#D94826" : "#6B6860";
    ctx.textAlign = "left";
    ctx.fillText(`FIG. ${String(slot.index + 1).padStart(2, "0")}`, sx, labelY);
  }

  ctx.restore();
}

function drawVectorBarcode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string
): void {
  // Deterministic Code-128 style bar pattern encoding "BIDIKIN-04"
  const weights = [
    2, 1, 1, 2, 3, 1, 1, 2, 2, 1, 3, 1, 1, 1, 2, 2, 1, 2, 1, 3, 1, 2, 2, 1, 1,
    2, 3, 1, 2, 1, 1, 2, 1, 1, 3, 2, 1, 2, 1, 2, 2, 1, 3, 1, 1, 2, 2, 1, 1, 3,
    2, 1, 1, 2, 1, 2, 3, 1, 1, 2, 2, 1, 2, 1, 3, 1, 1, 2,
  ];
  const totalUnits = weights.reduce((acc, w) => acc + w, 0);
  const unitW = width / totalUnits;

  ctx.save();
  ctx.fillStyle = color;
  let cursor = x;
  for (let i = 0; i < weights.length; i++) {
    const barW = weights[i] * unitW;
    if (i % 2 === 0) {
      ctx.fillRect(cursor, y, Math.max(0.75, barW), height);
    }
    cursor += barW;
  }
  ctx.restore();
}

function drawThermalReceiptForeground(
  ctx: CanvasRenderingContext2D,
  template: PhotoboothTemplate,
  scale: number
): void {
  ctx.save();
  const footerX = Math.round(template.footer.x * scale);
  const footerY = Math.round(template.footer.y * scale);
  const footerW = Math.round(template.footer.width * scale);
  const footerH = Math.round(template.footer.height * scale);
  const isPostcard = template.id === "grid-2x2";

  // Top receipt header
  ctx.fillStyle = "#1A1A1D";
  ctx.font = `600 ${Math.max(7, Math.round(20 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    "*** BIDIKIN THERMAL STUDIO ***",
    footerX + footerW / 2,
    Math.round(30 * scale)
  );

  // Dashed perforated rules between slots & footer
  ctx.strokeStyle = "#8B8980";
  ctx.lineWidth = Math.max(1, 1.5 * scale);
  ctx.setLineDash([Math.max(4, 10 * scale), Math.max(3, 8 * scale)]);

  const topRuleY = Math.round(52 * scale);
  ctx.beginPath();
  ctx.moveTo(footerX, topRuleY);
  ctx.lineTo(footerX + footerW, topRuleY);
  ctx.stroke();

  const footerRuleY = footerY + Math.round(18 * scale);
  ctx.beginPath();
  ctx.moveTo(footerX, footerRuleY);
  ctx.lineTo(footerX + footerW, footerRuleY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Receipt item line & barcode
  const metaFontSize = Math.max(7, Math.round(22 * scale));
  ctx.font = `600 ${metaFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.fillStyle = "#1A1A1D";
  ctx.textBaseline = "middle";

  const frameLabel =
    template.slotCount === 1
      ? "01 FRAME"
      : `${String(template.slotCount).padStart(2, "0")} FRAMES`;

  if (isPostcard) {
    ctx.textAlign = "left";
    ctx.fillText(
      `ITEM: ${frameLabel}   QTY: 01`,
      footerX,
      footerY + Math.round(58 * scale)
    );

    const barcodeW = Math.round(480 * scale);
    const barcodeH = Math.round(88 * scale);
    drawVectorBarcode(
      ctx,
      footerX + footerW - barcodeW,
      footerY + Math.round((footerH - barcodeH) * 0.56),
      barcodeW,
      barcodeH,
      "#1A1A1D"
    );
  } else {
    const lineY = footerY + Math.round(50 * scale);
    ctx.textAlign = "left";
    ctx.fillText(`ITEM: ${frameLabel}`, footerX, lineY);
    ctx.textAlign = "right";
    ctx.fillText(
      template.id === "polaroid" ? "QTY: 01 PRINT" : "QTY: 01 STRIP",
      footerX + footerW,
      lineY
    );

    const barcodeW = Math.round(footerW * 0.68);
    const barcodeH = Math.round(58 * scale);
    const barcodeX = footerX + Math.round((footerW - barcodeW) / 2);
    const barcodeY = footerY + Math.round(82 * scale);
    drawVectorBarcode(ctx, barcodeX, barcodeY, barcodeW, barcodeH, "#1A1A1D");
  }

  ctx.restore();
}

function drawGinghamFooterMat(
  ctx: CanvasRenderingContext2D,
  template: PhotoboothTemplate,
  scale: number
): void {
  const footerX = Math.round(template.footer.x * scale);
  const footerY = Math.round(template.footer.y * scale);
  const footerW = Math.round(template.footer.width * scale);
  const footerH = Math.round(template.footer.height * scale);

  const padY = Math.round(32 * scale);
  const boxH = Math.max(24, footerH - padY * 2);
  ctx.save();
  drawRoundedRectPath(
    ctx,
    footerX,
    footerY + padY,
    footerW,
    boxH,
    Math.round(8 * scale)
  );
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.strokeStyle = "#DDD6C7";
  ctx.lineWidth = Math.max(1, 2 * scale);
  ctx.stroke();
  ctx.restore();
}

function drawFooterTypography(
  ctx: CanvasRenderingContext2D,
  options: {
    template: PhotoboothTemplate;
    themeId: string;
    textColor: string;
    mutedTextColor: string;
    borderColor: string;
    caption: string;
    timestamp: Date;
    showDateStamp: boolean;
    hasGraphicMat: boolean;
    scale: number;
  }
): void {
  const {
    template,
    themeId,
    textColor,
    mutedTextColor,
    borderColor,
    caption,
    timestamp,
    showDateStamp,
    hasGraphicMat,
    scale,
  } = options;

  const footerX = Math.round(template.footer.x * scale);
  const footerY = Math.round(template.footer.y * scale);
  const footerW = Math.round(template.footer.width * scale);
  const footerH = Math.round(template.footer.height * scale);

  const trimmedCaption = caption.trim();
  const displayCaption = (trimmedCaption || template.defaultCaption).toUpperCase();
  const dateString = formatStripTimestamp(timestamp);
  const isPostcard = template.id === "grid-2x2";
  const isThermal = themeId === "thermal-receipt";

  ctx.save();

  // Standard hairline rule for non-thermal, non-mat themes
  if (!isThermal && !hasGraphicMat) {
    const ruleY = footerY + Math.round(28 * scale);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.beginPath();
    ctx.moveTo(footerX, ruleY);
    ctx.lineTo(footerX + footerW, ruleY);
    ctx.stroke();
  }

  if (isPostcard) {
    if (isThermal) {
      const capY = footerY + Math.round(134 * scale);
      const dateY = footerY + Math.round(192 * scale);
      const maxCapW = Math.max(100, footerW - Math.round(540 * scale));

      ctx.fillStyle = textColor;
      ctx.font = `700 ${Math.max(10, Math.round(36 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(displayCaption, footerX, capY, maxCapW);

      if (showDateStamp) {
        ctx.fillStyle = mutedTextColor;
        ctx.font = `500 ${Math.max(9, Math.round(24 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.fillText(dateString, footerX, dateY, maxCapW);
      }
    } else {
      const padInset = hasGraphicMat ? Math.round(36 * scale) : 0;
      const centerY = footerY + footerH * 0.54;
      const captionMaxWidth = showDateStamp
        ? Math.max(100, footerW - padInset * 2 - Math.round(560 * scale))
        : footerW - padInset * 2;
      ctx.fillStyle = textColor;
      ctx.font = `600 ${Math.max(12, Math.round(42 * scale))}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(
        displayCaption,
        footerX + padInset,
        centerY,
        captionMaxWidth
      );

      if (showDateStamp) {
        const expLabel = `${String(template.slotCount).padStart(2, "0")} EXP`;
        ctx.fillStyle = mutedTextColor;
        ctx.font = `500 ${Math.max(10, Math.round(28 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(
          `${dateString} · ${expLabel}`,
          footerX + footerW - padInset,
          centerY
        );
      }
    }
  } else {
    if (isThermal) {
      const captionY = footerY + Math.round(174 * scale);
      const dateY = footerY + Math.round(216 * scale);

      ctx.fillStyle = textColor;
      ctx.font = `700 ${Math.max(10, Math.round(32 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        displayCaption,
        footerX + footerW / 2,
        showDateStamp ? captionY : footerY + Math.round(192 * scale),
        footerW
      );

      if (showDateStamp) {
        ctx.fillStyle = mutedTextColor;
        ctx.font = `500 ${Math.max(9, Math.round(22 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.fillText(dateString, footerX + footerW / 2, dateY, footerW);
      }
    } else {
      const captionY = footerY + footerH * 0.44;
      const dateY = footerY + footerH * 0.72;

      ctx.fillStyle = textColor;
      ctx.font = `600 ${Math.max(12, Math.round(40 * scale))}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        displayCaption,
        footerX + footerW / 2,
        showDateStamp ? captionY : footerY + footerH * 0.52,
        footerW
      );

      if (showDateStamp) {
        ctx.fillStyle = mutedTextColor;
        ctx.font = `500 ${Math.max(10, Math.round(26 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(dateString, footerX + footerW / 2, dateY);
      }
    }
  }

  ctx.restore();
}

/**
 * Renders the complete photostrip or postcard grid onto the supplied canvas.
 * Layer order:
 * 1. Base background fill (color or procedural pattern)
 * 2. Photo slots rendered with drawImageCover + selected film filter
 * 3. Procedural graphic foreground details OR loaded transparent PNG overlay
 * 4. Optional subtle film grain
 * 5. Caption & date stamp (unless hidden for overlays with baked-in text)
 */
export function renderPhotostrip(
  canvas: HTMLCanvasElement,
  options: StripRenderOptions
): HTMLCanvasElement {
  const scale = options.scale ?? 1;
  const {
    template,
    photos,
    filter,
    filmGrain,
    caption,
    timestamp,
    customOverlayUrl,
    onOverlayLoaded,
    onOverlayStatusChange,
  } = options;

  const themeId = options.frameTheme ?? options.frameColor ?? "warm-paper";
  const theme = getFrameTheme(themeId);
  const showDateStamp = options.showDateStamp ?? template.footer.showDateStamp;
  const hideTypography =
    options.hideTypography ?? theme.defaultHideTypography ?? false;

  const canvasWidth = Math.round(template.dimensions.width * scale);
  const canvasHeight = Math.round(template.dimensions.height * scale);

  if (canvas.width !== canvasWidth) canvas.width = canvasWidth;
  if (canvas.height !== canvasHeight) canvas.height = canvasHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // LAYER 1: Base background fill (color or procedural pattern)
  if (theme.id === "gingham-soft") {
    drawGinghamBackground(ctx, canvasWidth, canvasHeight, scale);
  } else {
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    if (theme.id === "editorial-grid") {
      drawEditorialBackgroundGrid(
        ctx,
        template,
        canvasWidth,
        canvasHeight,
        scale
      );
    }
  }

  // Outer hairline paper edge
  ctx.strokeStyle = theme.borderColor;
  ctx.lineWidth = Math.max(1, 2 * scale);
  ctx.strokeRect(
    ctx.lineWidth / 2,
    ctx.lineWidth / 2,
    canvasWidth - ctx.lineWidth,
    canvasHeight - ctx.lineWidth
  );

  // LAYER 2: Photo slots (drawImageCover + selected film filter)
  for (const slot of template.slots) {
    const x = Math.round(slot.x * scale);
    const y = Math.round(slot.y * scale);
    const w = Math.max(1, Math.round(slot.width * scale));
    const h = Math.max(1, Math.round(slot.height * scale));
    const radius = Math.round((slot.radius ?? 4) * scale);

    // Optional clean inner photo mat (e.g., Gingham Soft)
    if (theme.slotMatColor) {
      const matPad = Math.max(2, Math.round(14 * scale));
      ctx.save();
      drawRoundedRectPath(
        ctx,
        x - matPad,
        y - matPad,
        w + matPad * 2,
        h + matPad * 2,
        radius + Math.round(2 * scale)
      );
      ctx.fillStyle = theme.slotMatColor;
      ctx.fill();
      ctx.strokeStyle = theme.borderColor;
      ctx.lineWidth = Math.max(1, 1.5 * scale);
      ctx.stroke();
      ctx.restore();
    }

    const photo = photos[slot.index] ?? null;
    if (!photo) {
      drawEmptySlotPlaceholder(
        ctx,
        slot,
        scale,
        theme.slotPlaceholderBg,
        theme.borderColor,
        theme.mutedTextColor
      );
      continue;
    }

    const processed = renderPhotoIntoScratchCanvas(photo, w, h, filter);

    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, radius);
    ctx.clip();
    ctx.drawImage(processed, x, y, w, h);
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, radius);
    ctx.strokeStyle =
      theme.id === "thermal-receipt" ? "#1A1A1D" : theme.borderColor;
    ctx.lineWidth = Math.max(1, (theme.id === "thermal-receipt" ? 2 : 1.5) * scale);
    ctx.stroke();
    ctx.restore();
  }

  // LAYER 3: Procedural graphic details OR full-bleed transparent PNG overlay
  if (theme.kind === "graphic") {
    switch (theme.id) {
      case "film-35mm":
        drawFilm35mmForeground(ctx, template, canvasWidth, canvasHeight, scale);
        break;
      case "editorial-grid":
        drawEditorialForeground(ctx, template, canvasWidth, canvasHeight, scale);
        break;
      case "thermal-receipt":
        drawThermalReceiptForeground(ctx, template, scale);
        break;
      case "gingham-soft":
        if (!hideTypography) {
          drawGinghamFooterMat(ctx, template, scale);
        }
        break;
    }
  } else if (theme.kind === "overlay") {
    const overlayUrl = resolveThemeOverlayUrl(
      theme,
      template.id,
      customOverlayUrl
    );
    if (!overlayUrl) {
      onOverlayStatusChange?.("idle");
    } else {
      const cached = overlayImageCache.get(overlayUrl);
      if (cached?.status === "loaded") {
        ctx.drawImage(cached.image, 0, 0, canvasWidth, canvasHeight);
        onOverlayStatusChange?.("loaded");
      } else if (cached?.status === "error") {
        onOverlayStatusChange?.("error");
      } else {
        onOverlayStatusChange?.("loading");
        void ensureOverlayImage(overlayUrl).then((img) => {
          const nextStatus: OverlayLoadStatus = img ? "loaded" : "error";
          onOverlayStatusChange?.(nextStatus);
          onOverlayLoaded?.();
        });
      }
    }
  } else {
    onOverlayStatusChange?.("idle");
  }

  // LAYER 4: Optional subtle film grain
  if (filmGrain) {
    const grainTile = getGrainTileCanvas();
    if (grainTile) {
      const pattern = ctx.createPattern(grainTile, "repeat");
      if (pattern) {
        ctx.save();
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);
        ctx.restore();
      }
    }
  }

  // LAYER 5: Caption & date stamp
  if (!hideTypography) {
    drawFooterTypography(ctx, {
      template,
      themeId: theme.id,
      textColor: theme.textColor,
      mutedTextColor: theme.mutedTextColor,
      borderColor: theme.borderColor,
      caption,
      timestamp,
      showDateStamp,
      hasGraphicMat: theme.id === "gingham-soft",
      scale,
    });
  }

  return canvas;
}

/**
 * Async variant used for full-resolution export so any static or uploaded
 * transparent PNG overlay is guaranteed to be decoded before rendering.
 */
export async function renderPhotostripAsync(
  canvas: HTMLCanvasElement,
  options: StripRenderOptions
): Promise<HTMLCanvasElement> {
  const themeId = options.frameTheme ?? options.frameColor ?? "warm-paper";
  const theme = getFrameTheme(themeId);
  const overlayUrl = resolveThemeOverlayUrl(
    theme,
    options.template.id,
    options.customOverlayUrl
  );

  if (overlayUrl) {
    await ensureOverlayImage(overlayUrl);
  }

  return renderPhotostrip(canvas, options);
}

export type StripGifSlotSource =
  | { kind: "empty" }
  | { kind: "final"; slotIndex: number }
  | { kind: "motion"; slotIndex: number; frameIndex: number; dataUrl: string };

export interface StripGifFramePlan {
  delayCs: number;
  slots: StripGifSlotSource[];
}

export function getGifRenderBaseOptions(
  options: StripRenderOptions,
  scale: number
): StripRenderOptions {
  return {
    ...options,
    // Keep GIF frames grain-free so 256-color quantization favors skin tones
    // and paper borders stay crisp without speckled compression noise.
    filmGrain: false,
    scale,
  };
}

/**
 * Determines whether the current strip/polaroid setup can produce an animated GIF.
 * Single-slot Polaroid requires captured `motionFrames`; multi-slot layouts support
 * Live Motion frames as well as static slot-reveal fallbacks for uploaded photos.
 */
export function canAnimateStripGif(
  template: PhotoboothTemplate,
  photos: Array<CapturedPhoto | null>
): boolean {
  const visible = photos.slice(0, template.slotCount);
  const filledCount = visible.filter(Boolean).length;
  if (filledCount === 0) return false;

  const maxMotionCount = visible.reduce(
    (max, p) => Math.max(max, p?.motionFrames?.length ?? 0),
    0
  );

  if (template.slotCount === 1) {
    return (visible[0]?.motionFrames?.length ?? 0) >= 2;
  }

  return maxMotionCount >= 2 || filledCount >= 2;
}

/**
 * Pure planner producing frame-by-frame sources and delays for Animated GIF export.
 * When `motionFrames` exist, all visible slots animate simultaneously and finish
 * with a crisp hold on each slot's official pose.
 */
export function planStripGifSequence(
  template: PhotoboothTemplate,
  photos: Array<CapturedPhoto | null>
): StripGifFramePlan[] {
  if (!canAnimateStripGif(template, photos)) {
    return [];
  }

  const slotCount = template.slotCount;
  const visible = Array.from({ length: slotCount }, (_, idx) => photos[idx] ?? null);
  const maxMotionCount = visible.reduce(
    (max, p) => Math.max(max, p?.motionFrames?.length ?? 0),
    0
  );

  if (maxMotionCount >= 2) {
    const preStepCount = Math.max(1, maxMotionCount - 1);
    const frames: StripGifFramePlan[] = [];

    for (let step = 0; step < preStepCount; step++) {
      const slots: StripGifSlotSource[] = visible.map((photo, slotIndex) => {
        if (!photo) return { kind: "empty" };
        const motion = photo.motionFrames;
        if (!motion || motion.length < 2) {
          return { kind: "final", slotIndex };
        }
        const frameIndex = Math.min(step, Math.max(0, motion.length - 2));
        return {
          kind: "motion",
          slotIndex,
          frameIndex,
          dataUrl: motion[frameIndex],
        };
      });
      frames.push({ delayCs: 16, slots });
    }

    frames.push({
      delayCs: 90,
      slots: visible.map((photo, slotIndex) =>
        photo ? { kind: "final", slotIndex } : { kind: "empty" }
      ),
    });

    return frames;
  }

  // Static upload fallback (multi-slot only): reveal starting immediately with
  // the first filled slot so no empty placeholder frame is emitted.
  const filledIndices = visible
    .map((photo, idx) => (photo ? idx : -1))
    .filter((idx) => idx >= 0);

  return filledIndices.map((revealUpTo, stepIdx) => ({
    delayCs: stepIdx === filledIndices.length - 1 ? 150 : 50,
    slots: visible.map((photo, slotIndex) =>
      photo && slotIndex <= revealUpTo
        ? { kind: "final", slotIndex }
        : { kind: "empty" }
    ),
  }));
}

async function decodeDataUrlToCanvas(
  dataUrl: string
): Promise<HTMLCanvasElement | null> {
  try {
    const img = await loadImageElement(dataUrl);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  } catch {
    return null;
  }
}

/**
 * Renders a Live Motion (or multi-slot sequential fallback) animated GIF of the
 * complete photostrip using the active frame design, filter, and caption.
 */
export async function generateAnimatedStripGifBlob(
  options: StripRenderOptions
): Promise<Blob> {
  const plan = planStripGifSequence(options.template, options.photos);
  if (plan.length === 0) {
    throw new Error(
      options.template.slotCount === 1
        ? "Polaroid membutuhkan jepretan kamera untuk membuat Live GIF."
        : "Minimal dua foto terisi dibutuhkan untuk membuat GIF animasi."
    );
  }

  const gifScale =
    options.template.id === "polaroid"
      ? 0.42
      : options.template.id === "grid-2x2"
        ? 0.36
        : 0.34;
  const frameCanvas = document.createElement("canvas");
  const gifFrames: GifFrameInput[] = [];

  // Preload overlay once before rendering GIF frames
  const themeId = options.frameTheme ?? options.frameColor ?? "warm-paper";
  const overlayUrl = resolveThemeOverlayUrl(
    getFrameTheme(themeId),
    options.template.id,
    options.customOverlayUrl
  );
  if (overlayUrl) {
    await ensureOverlayImage(overlayUrl);
  }

  // Decode all unique motion frame URLs once upfront
  const uniqueUrls = new Set<string>();
  for (const step of plan) {
    for (const slot of step.slots) {
      if (slot.kind === "motion") {
        uniqueUrls.add(slot.dataUrl);
      }
    }
  }
  const decodedMotionCanvases = new Map<string, HTMLCanvasElement>();
  if (uniqueUrls.size > 0) {
    const entries = await Promise.all(
      Array.from(uniqueUrls).map(async (url) => {
        const canvas = await decodeDataUrlToCanvas(url);
        return [url, canvas] as const;
      })
    );
    for (const [url, canvas] of entries) {
      if (canvas) decodedMotionCanvases.set(url, canvas);
    }
  }

  const baseRenderOptions = getGifRenderBaseOptions(options, gifScale);

  for (const step of plan) {
    const stepPhotos: Array<CapturedPhoto | null> = step.slots.map((slot) => {
      if (slot.kind === "empty") return null;
      const basePhoto = options.photos[slot.slotIndex] ?? null;
      if (!basePhoto) return null;
      if (slot.kind === "final") return basePhoto;

      const motionCanvas = decodedMotionCanvases.get(slot.dataUrl);
      return motionCanvas ? { ...basePhoto, source: motionCanvas } : basePhoto;
    });

    renderPhotostrip(frameCanvas, {
      ...baseRenderOptions,
      photos: stepPhotos,
    });

    const ctx = frameCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      throw new Error("Unable to read frame pixels for GIF encoding.");
    }

    const imgData = ctx.getImageData(
      0,
      0,
      frameCanvas.width,
      frameCanvas.height
    );
    gifFrames.push({
      width: frameCanvas.width,
      height: frameCanvas.height,
      rgba: imgData.data,
      delayCs: step.delayCs,
    });
  }

  const gifBytes = encodeAnimatedGif(gifFrames, { loopCount: 0 });
  const normalizedBytes = new Uint8Array(gifBytes.byteLength);
  normalizedBytes.set(gifBytes);
  return new Blob([normalizedBytes], { type: "image/gif" });
}

/**
 * Generates a transparent PNG design guide with exact slot bounds and footer
 * safe zones outlined for Figma / Canva custom frame authoring.
 */
export function generateSlotGuideCanvas(
  template: PhotoboothTemplate
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = template.dimensions.width;
  canvas.height = template.dimensions.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // Transparent background; draw crisp guide lines only
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Outer artboard boundary
  ctx.save();
  ctx.strokeStyle = "rgba(24, 24, 27, 0.5)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  // Header label
  ctx.fillStyle = "#18181B";
  ctx.font =
    '700 26px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    `BIDIKIN SLOT GUIDE · ${template.id.toUpperCase()} · ${canvas.width}×${canvas.height} PX`,
    canvas.width / 2,
    34
  );

  // Exact photo slot boxes
  for (const slot of template.slots) {
    const r = slot.radius ?? 6;
    drawRoundedRectPath(ctx, slot.x, slot.y, slot.width, slot.height, r);
    ctx.fillStyle = "rgba(217, 72, 38, 0.08)";
    ctx.fill();

    ctx.setLineDash([16, 10]);
    ctx.strokeStyle = "#D94826";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.setLineDash([]);

    // Slot coordinates & dimensions callout
    ctx.fillStyle = "#D94826";
    ctx.font =
      '700 34px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.textAlign = "center";
    ctx.fillText(
      `SLOT ${String(slot.index + 1).padStart(2, "0")}`,
      slot.x + slot.width / 2,
      slot.y + slot.height / 2 - 24
    );
    ctx.fillStyle = "#18181B";
    ctx.font =
      '500 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.fillText(
      `${slot.width}×${slot.height} @ (${slot.x}, ${slot.y})`,
      slot.x + slot.width / 2,
      slot.y + slot.height / 2 + 24
    );
  }

  // Footer safe area
  const { footer } = template;
  ctx.setLineDash([14, 10]);
  ctx.strokeStyle = "#18181B";
  ctx.lineWidth = 3;
  ctx.strokeRect(footer.x, footer.y, footer.width, footer.height);
  ctx.setLineDash([]);

  ctx.fillStyle = "#18181B";
  ctx.font =
    '600 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = "center";
  ctx.fillText(
    `FOOTER SAFE ZONE · ${footer.width}×${footer.height} @ (${footer.x}, ${footer.y})`,
    footer.x + footer.width / 2,
    footer.y + footer.height / 2
  );

  ctx.restore();
  return canvas;
}
