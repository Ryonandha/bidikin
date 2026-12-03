import { applyFilterToImageData } from "./filters";
import { getFrameTheme } from "./templates";
import type {
  CapturedPhoto,
  FilterId,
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

  // Lightweight thumbnail for slot preview pills and retake cards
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
    slotIndex: options.slotIndex,
    source: canvas,
    thumbnailUrl: thumbCanvas.toDataURL("image/jpeg", 0.88),
    width,
    height,
    mirrored: options.mirrored,
    capturedAt: Date.now(),
  };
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

/**
 * Deterministic PRNG for organic yet repeatable subtle analog film grain.
 */
function applySubtleFilmGrain(
  imageData: ImageData,
  intensity = 10
): ImageData {
  const data = imageData.data;
  let seed = 1337;
  for (let i = 0; i < data.length; i += 4) {
    // Fast xorshift32 noise
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const noise = ((seed & 0xff) / 255 - 0.5) * 2 * intensity;

    data[i] = Math.max(0, Math.min(255, data[i] + noise));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + noise));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + noise));
  }
  return imageData;
}

function renderPhotoIntoScratchCanvas(
  photo: CapturedPhoto,
  targetWidth: number,
  targetHeight: number,
  filter: FilterId,
  filmGrain: boolean
): HTMLCanvasElement {
  const scratch = document.createElement("canvas");
  scratch.width = targetWidth;
  scratch.height = targetHeight;

  const scratchCtx = scratch.getContext("2d", { willReadFrequently: true });
  if (!scratchCtx) return scratch;

  scratchCtx.imageSmoothingEnabled = true;
  scratchCtx.imageSmoothingQuality = "high";
  drawImageCover(scratchCtx, photo.source, 0, 0, targetWidth, targetHeight);

  if (filter !== "original" || filmGrain) {
    const imgData = scratchCtx.getImageData(0, 0, targetWidth, targetHeight);
    if (filter !== "original") {
      applyFilterToImageData(imgData, filter);
    }
    if (filmGrain) {
      applySubtleFilmGrain(imgData, 9);
    }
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

  // Corner viewfinder tick marks
  const tickLen = Math.max(10, 28 * scale);
  const inset = Math.max(12, 32 * scale);
  ctx.strokeStyle = mutedTextColor;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(1, 2 * scale);
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x + inset, y + inset + tickLen);
  ctx.lineTo(x + inset, y + inset);
  ctx.lineTo(x + inset + tickLen, y + inset);
  // Top-right
  ctx.moveTo(x + w - inset - tickLen, y + inset);
  ctx.lineTo(x + w - inset, y + inset);
  ctx.lineTo(x + w - inset, y + inset + tickLen);
  // Bottom-left
  ctx.moveTo(x + inset, y + h - inset - tickLen);
  ctx.lineTo(x + inset, y + h - inset);
  ctx.lineTo(x + inset + tickLen, y + h - inset);
  // Bottom-right
  ctx.moveTo(x + w - inset - tickLen, y + h - inset);
  ctx.lineTo(x + w - inset, y + h - inset);
  ctx.lineTo(x + w - inset, y + h - inset - tickLen);
  ctx.stroke();

  // Frame number centered in monospace
  ctx.globalAlpha = 0.72;
  ctx.fillStyle = mutedTextColor;
  ctx.font = `500 ${Math.max(14, Math.round(44 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(slot.index + 1).padStart(2, "0"), x + w / 2, y + h / 2);
  ctx.restore();
}

/**
 * Renders the complete photostrip or postcard grid onto the supplied canvas.
 * Supports scaled live previews (`scale < 1`) and full-resolution export (`scale = 1`).
 */
export function renderPhotostrip(
  canvas: HTMLCanvasElement,
  options: StripRenderOptions
): HTMLCanvasElement {
  const scale = options.scale ?? 1;
  const { template, photos, frameColor, filter, filmGrain, caption, timestamp } =
    options;
  const showDateStamp = options.showDateStamp ?? template.footer.showDateStamp;
  const theme = getFrameTheme(frameColor);

  const canvasWidth = Math.round(template.dimensions.width * scale);
  const canvasHeight = Math.round(template.dimensions.height * scale);

  if (canvas.width !== canvasWidth) canvas.width = canvasWidth;
  if (canvas.height !== canvasHeight) canvas.height = canvasHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // 1. Frame background
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Subtle paper border hairline on export/preview
  ctx.strokeStyle = theme.borderColor;
  ctx.lineWidth = Math.max(1, 2 * scale);
  ctx.strokeRect(
    ctx.lineWidth / 2,
    ctx.lineWidth / 2,
    canvasWidth - ctx.lineWidth,
    canvasHeight - ctx.lineWidth
  );

  // 2. Photo slots
  for (const slot of template.slots) {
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

    const x = Math.round(slot.x * scale);
    const y = Math.round(slot.y * scale);
    const w = Math.max(1, Math.round(slot.width * scale));
    const h = Math.max(1, Math.round(slot.height * scale));
    const radius = Math.round((slot.radius ?? 4) * scale);

    const processed = renderPhotoIntoScratchCanvas(
      photo,
      w,
      h,
      filter,
      filmGrain
    );

    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, radius);
    ctx.clip();
    ctx.drawImage(processed, x, y, w, h);
    ctx.restore();

    // Crisp hairline inner frame
    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, radius);
    ctx.strokeStyle = theme.borderColor;
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Footer area (caption + auto-formatted date stamp)
  const footerX = Math.round(template.footer.x * scale);
  const footerY = Math.round(template.footer.y * scale);
  const footerW = Math.round(template.footer.width * scale);
  const footerH = Math.round(template.footer.height * scale);

  const trimmedCaption = caption.trim();
  const displayCaption = trimmedCaption || template.defaultCaption;
  const dateString = formatStripTimestamp(timestamp);
  const isPostcard = template.id === "grid-2x2";

  ctx.save();
  // Hairline rule at top of footer
  const ruleY = footerY + Math.round(28 * scale);
  ctx.strokeStyle = theme.borderColor;
  ctx.lineWidth = Math.max(1, 2 * scale);
  ctx.beginPath();
  ctx.moveTo(footerX, ruleY);
  ctx.lineTo(footerX + footerW, ruleY);
  ctx.stroke();

  if (isPostcard) {
    // 2x2 postcard footer: caption left, date stamp + frame mark right
    const centerY = footerY + footerH * 0.56;
    const captionMaxWidth = showDateStamp
      ? Math.max(100, footerW - Math.round(560 * scale))
      : footerW;
    ctx.fillStyle = theme.textColor;
    ctx.font = `600 ${Math.max(12, Math.round(42 * scale))}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(displayCaption.toUpperCase(), footerX, centerY, captionMaxWidth);

    if (showDateStamp) {
      ctx.fillStyle = theme.mutedTextColor;
      ctx.font = `500 ${Math.max(10, Math.round(28 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${dateString} · 04 EXP`, footerX + footerW, centerY);
    }
  } else {
    // 1x4 vertical strip footer: balanced stacked studio typography
    const captionY = footerY + footerH * 0.44;
    const dateY = footerY + footerH * 0.72;

    ctx.fillStyle = theme.textColor;
    ctx.font = `600 ${Math.max(12, Math.round(40 * scale))}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      displayCaption.toUpperCase(),
      footerX + footerW / 2,
      showDateStamp ? captionY : footerY + footerH * 0.55,
      footerW
    );

    if (showDateStamp) {
      ctx.fillStyle = theme.mutedTextColor;
      ctx.font = `500 ${Math.max(10, Math.round(26 * scale))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(dateString, footerX + footerW / 2, dateY);
    }
  }
  ctx.restore();

  return canvas;
}
