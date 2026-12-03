import { drawImageCover, formatStripTimestamp } from "./canvas-engine";
import { applyFilterToImageData } from "./filters";
import { encodeAnimatedGif, type GifFrameInput } from "./gif-encoder";
import type {
  BoomerangBorderStyle,
  BoomerangFrame,
  CinemagraphBorderStyle,
  FilterId,
} from "./types";

export const BOOMERANG_FRAME_COUNT = 6;
export const BOOMERANG_SIZE = 540;
export const BOOMERANG_BURST_INTERVAL_MS = 180;
export const BOOMERANG_FRAME_DELAY_CS = 11; // ~110ms per frame

/**
 * Pure helper creating a smooth forward-backward ping-pong loop:
 * e.g. 6 frames [0,1,2,3,4,5] -> 10 frames [0,1,2,3,4,5,4,3,2,1].
 */
export function buildPingPongSequence<T>(frames: readonly T[]): T[] {
  if (frames.length <= 2) {
    return [...frames];
  }
  const reverseMiddle = frames.slice(1, frames.length - 1).reverse();
  return [...frames, ...reverseMiddle];
}

/**
 * Captures a single 540x540 center-cropped square frame directly from the live
 * video element, applying mirror and Film Look filter consistently.
 */
export function captureBoomerangSquareFrame(
  video: HTMLVideoElement,
  options: { index: number; mirrored: boolean; filterId: FilterId }
): BoomerangFrame {
  const srcW = video.videoWidth;
  const srcH = video.videoHeight;
  if (!srcW || !srcH) {
    throw new Error("Kamera belum aktif untuk merekam Boomerang.");
  }

  const size = BOOMERANG_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Gagal menginisialisasi canvas Boomerang.");
  }

  ctx.save();
  if (options.mirrored) {
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
  }
  drawImageCover(ctx, video, 0, 0, size, size);
  ctx.restore();

  if (options.filterId !== "original") {
    const imgData = ctx.getImageData(0, 0, size, size);
    applyFilterToImageData(imgData, options.filterId);
    ctx.putImageData(imgData, 0, 0);
  }

  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = 160;
  thumbCanvas.height = 160;
  const thumbCtx = thumbCanvas.getContext("2d");
  if (thumbCtx) {
    thumbCtx.drawImage(canvas, 0, 0, 160, 160);
  }

  return {
    index: options.index,
    canvas,
    thumbnailUrl: thumbCanvas.toDataURL("image/jpeg", 0.85),
    width: size,
    height: size,
    capturedAt: Date.now(),
  };
}

export type SquareStudioBorderStyle =
  | BoomerangBorderStyle
  | CinemagraphBorderStyle;

/**
 * Renders any 540x540 square canvas into a styled studio frame with subtle
 * BIDIKIN corner stamp + timestamp and captures its RGBA pixel buffer for GIF encoding.
 */
export function renderStyledSquareFrame(
  sourceCanvas: HTMLCanvasElement,
  borderStyle: SquareStudioBorderStyle,
  timestampLabel: string,
  delayCs: number = BOOMERANG_FRAME_DELAY_CS,
  outCanvas?: HTMLCanvasElement
): GifFrameInput {
  const size = BOOMERANG_SIZE;
  const out = outCanvas ?? document.createElement("canvas");
  if (out.width !== size) out.width = size;
  if (out.height !== size) out.height = size;

  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Gagal membuat canvas frame GIF.");
  }

  ctx.globalCompositeOperation = "source-over";

  if (borderStyle === "borderless") {
    ctx.drawImage(sourceCanvas, 0, 0, size, size);

    // Subtle BIDIKIN corner timestamp badge
    ctx.save();
    ctx.font =
      '600 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    const text = `BIDIKIN · ${timestampLabel}`;
    const metrics = ctx.measureText(text);
    const padX = 8;
    const boxW = metrics.width + padX * 2;
    const boxH = 22;
    const boxX = size - boxW - 14;
    const boxY = size - boxH - 14;

    ctx.fillStyle = "rgba(24, 24, 27, 0.62)";
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.fillStyle = "#F7F6F2";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, boxX + boxW / 2, boxY + boxH / 2);
    ctx.restore();
  } else {
    const isDark =
      borderStyle === "charcoal-black" || borderStyle === "charcoal";
    const bgColor = isDark ? "#18181B" : "#F5F2EA";
    const borderColor = isDark ? "#2E2E33" : "#DFDBD0";
    const textColor = isDark ? "#A1A1AA" : "#6B6860";

    const padSide = 26;
    const padTop = 24;
    const padBottom = 42;
    const innerW = size - padSide * 2;
    const innerH = size - padTop - padBottom;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);

    drawImageCover(ctx, sourceCanvas, padSide, padTop, innerW, innerH);
    ctx.strokeRect(padSide, padTop, innerW, innerH);

    // Subtle corner BIDIKIN + timestamp footer inside border
    ctx.fillStyle = isDark ? "#F7F6F2" : "#18181B";
    ctx.font =
      '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("BIDIKIN", padSide, size - padBottom / 2);

    ctx.fillStyle = textColor;
    ctx.font =
      '500 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.textAlign = "right";
    ctx.fillText(timestampLabel, size - padSide, size - padBottom / 2);
  }

  const imgData = ctx.getImageData(0, 0, size, size);
  return {
    width: size,
    height: size,
    rgba: imgData.data,
    delayCs,
  };
}

export function createBoomerangGifBlob(
  frames: BoomerangFrame[],
  options: { borderStyle: BoomerangBorderStyle; timestamp?: Date }
): Blob {
  if (frames.length === 0) {
    throw new Error("Minimal 1 frame diperlukan untuk membuat Boomerang GIF.");
  }

  const timestampLabel = formatStripTimestamp(options.timestamp ?? new Date());
  // Render each unique frame once, then arrange into the 10-frame ping-pong loop
  const renderedByIndex = new Map<number, GifFrameInput>();
  for (const frame of frames) {
    if (!renderedByIndex.has(frame.index)) {
      renderedByIndex.set(
        frame.index,
        renderStyledSquareFrame(
          frame.canvas,
          options.borderStyle,
          timestampLabel,
          BOOMERANG_FRAME_DELAY_CS
        )
      );
    }
  }

  const orderedFrames = buildPingPongSequence(frames).map(
    (frame) => renderedByIndex.get(frame.index)!
  );

  const bytes = encodeAnimatedGif(orderedFrames, { loopCount: 0 });
  const normalized = new Uint8Array(bytes.byteLength);
  normalized.set(bytes);
  return new Blob([normalized], { type: "image/gif" });
}
