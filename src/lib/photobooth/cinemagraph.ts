import { buildPingPongSequence, renderStyledSquareFrame } from "./boomerang";
import { formatStripTimestamp } from "./canvas-engine";
import { encodeAnimatedGif, type GifFrameInput } from "./gif-encoder";
import type {
  CinemagraphBorderStyle,
  CinemagraphFrame,
  CinemagraphLoopMode,
} from "./types";

export const CINEMAGRAPH_FRAME_COUNT = 10;
export const CINEMAGRAPH_SIZE = 540;
export const CINEMAGRAPH_BURST_INTERVAL_MS = 150;
export const CINEMAGRAPH_PING_PONG_DELAY_CS = 10; // ~100ms (~10 FPS)
export const CINEMAGRAPH_FORWARD_DELAY_CS = 12; // ~120ms

export interface CinemagraphSequenceStep {
  frameIndex: number;
  delayCs: number;
}

let sharedModuleScratchCanvas: HTMLCanvasElement | null = null;

function getReusableScratchCanvas(
  width: number,
  height: number
): HTMLCanvasElement {
  if (!sharedModuleScratchCanvas) {
    sharedModuleScratchCanvas = document.createElement("canvas");
  }
  if (sharedModuleScratchCanvas.width !== width) {
    sharedModuleScratchCanvas.width = width;
  }
  if (sharedModuleScratchCanvas.height !== height) {
    sharedModuleScratchCanvas.height = height;
  }
  return sharedModuleScratchCanvas;
}

/**
 * Pure loop planner creating seamless frame index ordering and centisecond delays
 * for both `ping-pong` (default) and `forward` cinemagraph playback.
 */
export function buildCinemagraphSequence(
  frameCount: number,
  mode: CinemagraphLoopMode = "ping-pong"
): CinemagraphSequenceStep[] {
  const count = Math.floor(frameCount);
  if (count <= 0) return [];

  const indices = Array.from({ length: count }, (_, idx) => idx);
  if (mode === "forward") {
    return indices.map((frameIndex) => ({
      frameIndex,
      delayCs: CINEMAGRAPH_FORWARD_DELAY_CS,
    }));
  }

  return buildPingPongSequence(indices).map((frameIndex) => ({
    frameIndex,
    delayCs: CINEMAGRAPH_PING_PONG_DELAY_CS,
  }));
}

/**
 * Pure RGBA buffer inspector returning true when at least one pixel alpha
 * meets `alphaThreshold` (default 8/255), usable in Node tests without DOM.
 */
export function hasPaintedMaskData(
  rgba: Uint8ClampedArray | Uint8Array,
  alphaThreshold = 8
): boolean {
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] >= alphaThreshold) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether an offscreen mask canvas, ImageData, or raw RGBA buffer
 * contains painted motion strokes.
 */
export function hasPaintedMask(
  input: HTMLCanvasElement | ImageData | Uint8ClampedArray | Uint8Array,
  alphaThreshold = 8
): boolean {
  if (input instanceof Uint8ClampedArray || input instanceof Uint8Array) {
    return hasPaintedMaskData(input, alphaThreshold);
  }
  if ("getContext" in input) {
    const ctx = input.getContext("2d", { willReadFrequently: true });
    if (!ctx || input.width <= 0 || input.height <= 0) return false;
    const { data } = ctx.getImageData(0, 0, input.width, input.height);
    return hasPaintedMaskData(data, alphaThreshold);
  }
  return hasPaintedMaskData(input.data, alphaThreshold);
}

/**
 * Composites `baseFrame` (frozen) with `motionFrame` clipped cleanly through
 * the feathered `maskCanvas` onto `outputCtx` using a reusable scratch canvas.
 */
export function compositeCinemagraphFrame(options: {
  baseFrame: CanvasImageSource;
  motionFrame: CanvasImageSource;
  maskCanvas: HTMLCanvasElement;
  outputCtx: CanvasRenderingContext2D;
  width?: number;
  height?: number;
  scratchCanvas?: HTMLCanvasElement;
}): void {
  const width = options.width ?? CINEMAGRAPH_SIZE;
  const height = options.height ?? CINEMAGRAPH_SIZE;
  const { baseFrame, motionFrame, maskCanvas, outputCtx } = options;

  outputCtx.globalCompositeOperation = "source-over";
  outputCtx.drawImage(baseFrame, 0, 0, width, height);

  const scratch =
    options.scratchCanvas ?? getReusableScratchCanvas(width, height);
  if (scratch.width !== width) scratch.width = width;
  if (scratch.height !== height) scratch.height = height;

  const scratchCtx = scratch.getContext("2d");
  if (!scratchCtx) return;

  scratchCtx.globalCompositeOperation = "source-over";
  scratchCtx.clearRect(0, 0, width, height);
  scratchCtx.drawImage(motionFrame, 0, 0, width, height);
  scratchCtx.globalCompositeOperation = "destination-in";
  scratchCtx.drawImage(maskCanvas, 0, 0, width, height);
  scratchCtx.globalCompositeOperation = "source-over";

  outputCtx.drawImage(scratch, 0, 0, width, height);
}

/**
 * Generates a selective-motion animated GIF from captured burst frames and
 * painted alpha mask, applying the active studio border and BIDIKIN stamp.
 */
export function generateCinemagraphGifBlob(options: {
  frames: CinemagraphFrame[];
  baseFrameIndex: number;
  maskCanvas: HTMLCanvasElement;
  loopMode: CinemagraphLoopMode;
  borderStyle: CinemagraphBorderStyle;
  timestamp?: Date;
}): Blob {
  const { frames, baseFrameIndex, maskCanvas, loopMode, borderStyle } = options;
  if (frames.length === 0) {
    throw new Error("Minimal 1 frame diperlukan untuk membuat Cinemagraph GIF.");
  }
  if (!hasPaintedMask(maskCanvas)) {
    throw new Error("Lukis minimal satu area gerak sebelum mengekspor GIF.");
  }

  const safeBaseIndex = Math.max(0, Math.min(frames.length - 1, baseFrameIndex));
  const baseCanvas = frames[safeBaseIndex].canvas;
  const sequence = buildCinemagraphSequence(frames.length, loopMode);
  const timestampLabel = formatStripTimestamp(options.timestamp ?? new Date());

  const compositeCanvas = document.createElement("canvas");
  compositeCanvas.width = CINEMAGRAPH_SIZE;
  compositeCanvas.height = CINEMAGRAPH_SIZE;
  const compositeCtx = compositeCanvas.getContext("2d");
  if (!compositeCtx) {
    throw new Error("Gagal menginisialisasi canvas komposit Cinemagraph.");
  }

  const scratchCanvas = document.createElement("canvas");
  scratchCanvas.width = CINEMAGRAPH_SIZE;
  scratchCanvas.height = CINEMAGRAPH_SIZE;

  const styledOutCanvas = document.createElement("canvas");
  styledOutCanvas.width = CINEMAGRAPH_SIZE;
  styledOutCanvas.height = CINEMAGRAPH_SIZE;

  // Render each unique frame index once, then map across the playback loop
  const renderedByIndex = new Map<number, GifFrameInput>();
  for (const step of sequence) {
    if (renderedByIndex.has(step.frameIndex)) continue;

    const motionCanvas = frames[step.frameIndex]?.canvas ?? baseCanvas;
    compositeCinemagraphFrame({
      baseFrame: baseCanvas,
      motionFrame: motionCanvas,
      maskCanvas,
      outputCtx: compositeCtx,
      width: CINEMAGRAPH_SIZE,
      height: CINEMAGRAPH_SIZE,
      scratchCanvas,
    });

    const styled = renderStyledSquareFrame(
      compositeCanvas,
      borderStyle,
      timestampLabel,
      step.delayCs,
      styledOutCanvas
    );

    // Clone pixel buffer so reusing `styledOutCanvas` doesn't overwrite earlier frames
    renderedByIndex.set(step.frameIndex, {
      width: styled.width,
      height: styled.height,
      rgba: new Uint8ClampedArray(styled.rgba),
      delayCs: styled.delayCs,
    });
  }

  const orderedFrames = sequence.map((step) => renderedByIndex.get(step.frameIndex)!);
  const bytes = encodeAnimatedGif(orderedFrames, { loopCount: 0 });
  const normalized = new Uint8Array(bytes.byteLength);
  normalized.set(bytes);
  return new Blob([normalized], { type: "image/gif" });
}
