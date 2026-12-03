import type {
  CapturedPhoto,
  FilterId,
  FrameThemeId,
  TemplateId,
} from "./types";

export interface ShareMetadata {
  templateId: TemplateId;
  frameTheme: FrameThemeId;
  filter: FilterId;
  capturedAt: string;
  width: number;
  height: number;
}

export interface ShareResult {
  shareUrl: string;
  qrCodeData?: string;
  expiresAt?: string;
}

/**
 * Extension point for Phase 2 cloud storage + QR code sharing providers
 * (e.g. Cloudflare R2, S3 presigned upload, Supabase Storage).
 */
export interface ShareProvider {
  readonly id: string;
  readonly label: string;
  upload(blob: Blob, metadata: ShareMetadata): Promise<ShareResult>;
}

export interface ExportOptions {
  filename?: string;
  templateId?: TemplateId;
  frameTheme?: FrameThemeId;
  /** @deprecated Prefer frameTheme */
  frameColor?: FrameThemeId;
  filter?: FilterId;
  download?: boolean;
  shareProvider?: ShareProvider;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  shareResult?: ShareResult;
}

function getLayoutFilenameSlug(templateId: TemplateId): string {
  if (templateId === "strip-3") return "strip-3";
  if (templateId === "strip-4") return "strip";
  if (templateId === "grid-2x2") return "postcard";
  if (templateId === "polaroid") return "polaroid";
  return templateId;
}

function formatFilenameTimestamp(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
    "-",
    String(date.getHours()).padStart(2, "0"),
    String(date.getMinutes()).padStart(2, "0"),
  ].join("");
}

export function buildDefaultFilename(
  templateId: TemplateId = "strip-4",
  date: Date = new Date()
): string {
  const stamp = formatFilenameTimestamp(date);
  const slug = getLayoutFilenameSlug(templateId);
  return `bidikin-${slug}-${stamp}.png`;
}

export function buildAnimatedGifFilename(
  templateId: TemplateId = "strip-4",
  date: Date = new Date()
): string {
  const stamp = formatFilenameTimestamp(date);
  const slug = getLayoutFilenameSlug(templateId);
  return `bidikin-${slug}-${stamp}.gif`;
}

export function buildBoomerangGifFilename(date: Date = new Date()): string {
  const stamp = formatFilenameTimestamp(date);
  return `bidikin-boomerang-${stamp}.gif`;
}

export function buildCinemagraphFilename(date: Date = new Date()): string {
  const stamp = formatFilenameTimestamp(date);
  return `bidikin-cinemagraph-${stamp}.gif`;
}

export function buildSlotGuideFilename(
  templateId: TemplateId = "strip-4"
): string {
  const slug = getLayoutFilenameSlug(templateId);
  return `bidikin-${slug}-slot-guide.png`;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }
        try {
          const dataUrl = canvas.toDataURL("image/png");
          const parts = dataUrl.split(",");
          const binary = atob(parts[1] ?? "");
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          resolve(new Blob([bytes], { type: "image/png" }));
        } catch (err) {
          reject(
            err instanceof Error
              ? err
              : new Error("Failed to encode canvas as PNG.")
          );
        }
      },
      "image/png",
      1
    );
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

export function triggerDataUrlDownload(
  dataUrl: string,
  filename: string
): void {
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export async function downloadPNG(
  canvas: HTMLCanvasElement,
  filename?: string
): Promise<Blob> {
  const resolvedFilename = filename ?? buildDefaultFilename();
  const blob = await canvasToPngBlob(canvas);
  triggerBlobDownload(blob, resolvedFilename);
  return blob;
}

/**
 * Downloads raw unframed JPEG captures staggered by ~250ms per file
 * to prevent browsers from blocking rapid consecutive downloads.
 */
export async function downloadRawCapturedPhotos(
  photos: Array<CapturedPhoto | null>,
  date: Date = new Date()
): Promise<number> {
  const validPhotos = photos.filter((p): p is CapturedPhoto => Boolean(p));
  if (validPhotos.length === 0) return 0;

  const stamp = formatFilenameTimestamp(date);
  for (let i = 0; i < validPhotos.length; i++) {
    const photo = validPhotos[i];
    const blob = await new Promise<Blob | null>((resolve) =>
      photo.source.toBlob((b) => resolve(b), "image/jpeg", 0.92)
    );
    const filename = `bidikin-raw-${String(photo.slotIndex + 1).padStart(2, "0")}-${stamp}.jpg`;
    if (blob) {
      triggerBlobDownload(blob, filename);
    } else {
      triggerDataUrlDownload(
        photo.source.toDataURL("image/jpeg", 0.92),
        filename
      );
    }

    if (i < validPhotos.length - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250));
    }
  }

  return validPhotos.length;
}

/**
 * Primary export entry point for photostrip output.
 * Immediately supports local PNG downloads and accepts an optional
 * ShareProvider for Phase 2 cloud + QR code workflows.
 */
export async function exportStrip(
  canvas: HTMLCanvasElement,
  options: ExportOptions = {}
): Promise<ExportResult> {
  const filename =
    options.filename ?? buildDefaultFilename(options.templateId ?? "strip-4");
  const blob = await canvasToPngBlob(canvas);

  if (options.download !== false) {
    triggerBlobDownload(blob, filename);
  }

  let shareResult: ShareResult | undefined;
  if (options.shareProvider) {
    shareResult = await options.shareProvider.upload(blob, {
      templateId: options.templateId ?? "strip-4",
      frameTheme: options.frameTheme ?? options.frameColor ?? "warm-paper",
      filter: options.filter ?? "original",
      capturedAt: new Date().toISOString(),
      width: canvas.width,
      height: canvas.height,
    });
  }

  return {
    blob,
    filename,
    width: canvas.width,
    height: canvas.height,
    shareResult,
  };
}

export function canNativeShareFiles(
  mimeType: "image/png" | "image/gif" = "image/png"
): boolean {
  if (typeof navigator === "undefined" || typeof File === "undefined") {
    return false;
  }
  if (typeof navigator.share !== "function") return false;
  if (typeof navigator.canShare !== "function") return true;

  try {
    const ext = mimeType === "image/gif" ? "gif" : "png";
    const probeFile = new File([new Uint8Array([1])], `bidikin.${ext}`, {
      type: mimeType,
    });
    return navigator.canShare({ files: [probeFile] });
  } catch {
    return false;
  }
}

export async function shareFileBlob(
  blob: Blob,
  filename: string,
  title = "Bidikin Photobooth"
): Promise<"shared" | "cancelled" | "unsupported"> {
  const mimeType =
    blob.type === "image/gif" ? "image/gif" : ("image/png" as const);
  if (!canNativeShareFiles(mimeType)) {
    return "unsupported";
  }

  const file = new File([blob], filename, { type: mimeType });

  try {
    await navigator.share({
      files: [file],
      title,
    });
    return "shared";
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return "cancelled";
    }
    throw err;
  }
}

export async function shareStripPng(
  canvas: HTMLCanvasElement,
  options: { templateId?: TemplateId; title?: string } = {}
): Promise<"shared" | "cancelled" | "unsupported"> {
  if (!canNativeShareFiles("image/png")) {
    return "unsupported";
  }

  const filename = buildDefaultFilename(options.templateId ?? "strip-4");
  const blob = await canvasToPngBlob(canvas);
  return shareFileBlob(blob, filename, options.title ?? "Bidikin Photostrip");
}

/**
 * Typed placeholder provider for Phase 2 QR / cloud sharing integration.
 */
export function createNotConfiguredShareProvider(): ShareProvider {
  return {
    id: "cloud-qr-stub",
    label: "Cloud Share (Phase 2)",
    async upload(): Promise<ShareResult> {
      throw new Error(
        "Cloud sharing is not configured in Phase 1 (zero-backend mode)."
      );
    },
  };
}
