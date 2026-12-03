"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  Check,
  Download,
  Images,
  Loader2,
  RotateCcw,
  Share2,
} from "lucide-react";
import {
  buildBoomerangGifFilename,
  canNativeShareFiles,
  createBoomerangGifBlob,
  shareFileBlob,
  triggerBlobDownload,
  type BoomerangBorderStyle,
  type BoomerangFrame,
} from "@/lib/photobooth";

const subscribeNoop = () => () => {};

const BORDER_OPTIONS: Array<{
  id: BoomerangBorderStyle;
  label: string;
  description: string;
}> = [
  {
    id: "paper-white",
    label: "Minimal Paper White",
    description: "Bingkai kertas hangat & stempel waktu",
  },
  {
    id: "charcoal-black",
    label: "Charcoal Black",
    description: "Bingkai gelap kontras tinggi",
  },
  {
    id: "borderless",
    label: "Borderless",
    description: "Penuh 540×540 tanpa margin",
  },
];

export interface BoomerangStudioProps {
  frames: BoomerangFrame[];
  sessionTimestamp: Date | null;
  galleryToast: string | null;
  onRetakeBoomerang: () => void;
  onBackToBooth: () => void;
  onOpenGallery: () => void;
  onSaveBoomerangToGallery: (
    gifBlob: Blob,
    borderStyle: BoomerangBorderStyle
  ) => Promise<void>;
}

export function BoomerangStudio({
  frames,
  sessionTimestamp,
  galleryToast,
  onRetakeBoomerang,
  onBackToBooth,
  onOpenGallery,
  onSaveBoomerangToGallery,
}: BoomerangStudioProps) {
  const [borderStyle, setBorderStyle] =
    useState<BoomerangBorderStyle>("paper-white");
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const onSaveRef = useRef(onSaveBoomerangToGallery);
  useEffect(() => {
    onSaveRef.current = onSaveBoomerangToGallery;
  }, [onSaveBoomerangToGallery]);

  const canShareGif = useSyncExternalStore(
    subscribeNoop,
    () => canNativeShareFiles("image/gif"),
    () => false
  );

  // Encode Boomerang GIF blob synchronously from the 6 burst frames + selected border
  const gifResult = useMemo(() => {
    if (frames.length === 0) return { blob: null, error: null };
    try {
      const blob = createBoomerangGifBlob(frames, {
        borderStyle,
        timestamp: sessionTimestamp ?? new Date(2026, 11, 3, 12, 0),
      });
      return { blob, error: null };
    } catch (err) {
      return {
        blob: null,
        error: err instanceof Error ? err.message : "Gagal membuat GIF Boomerang.",
      };
    }
  }, [borderStyle, frames, sessionTimestamp]);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!gifResult.blob) return;
    const url = URL.createObjectURL(gifResult.blob);
    queueMicrotask(() => setPreviewUrl(url));

    void onSaveRef.current(gifResult.blob, borderStyle);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [borderStyle, gifResult.blob]);

  const handleDownloadGif = () => {
    if (!gifResult.blob || isDownloading) return;
    setIsDownloading(true);
    setActionError(null);
    try {
      triggerBlobDownload(gifResult.blob, buildBoomerangGifFilename());
      setDownloadSuccess(true);
      window.setTimeout(() => setDownloadSuccess(false), 2200);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Gagal mengunduh GIF."
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleShareGif = async () => {
    if (!gifResult.blob || isSharing) return;
    setIsSharing(true);
    setActionError(null);
    try {
      await shareFileBlob(
        gifResult.blob,
        buildBoomerangGifFilename(),
        "Bidikin Boomerang"
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Gagal membagikan GIF."
      );
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div className="no-print flex min-h-dvh flex-col bg-[var(--studio-bg)] text-[var(--studio-ink)]">
      {/* Top Bar */}
      <header className="border-b border-[var(--studio-border)] bg-[var(--studio-bg)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onBackToBooth}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--studio-muted)] transition-colors hover:bg-[var(--studio-well)] hover:text-[var(--studio-ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Kamera</span>
          </button>

          <div className="text-center">
            <h1 className="text-xs font-semibold tracking-wide uppercase">
              Boomerang Studio
            </h1>
            <p className="font-mono text-[10px] text-[var(--studio-muted)]">
              540 × 540 GIF · 10 FRAME PING-PONG
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenGallery}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)]"
          >
            <Images className="h-3.5 w-3.5" />
            <span>Galeri</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Live GIF Preview & 6-Frame Strip */}
          <section
            aria-label="Pratinjau Boomerang GIF"
            className="flex flex-col gap-4 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 sm:p-5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide uppercase">
                Pratinjau Looping
              </span>
              {galleryToast && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[var(--studio-ink)]">
                  <Check className="h-3 w-3 text-emerald-500" />
                  <span>{galleryToast}</span>
                </span>
              )}
            </div>

            <div className="flex min-h-[320px] items-center justify-center rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] p-5">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="Bidikin Boomerang GIF preview"
                  className="print-slide-reveal aspect-square w-full max-w-[320px] rounded-[2px] shadow-[0_18px_38px_-16px_rgba(24,24,27,0.32)]"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-xs text-[var(--studio-muted)]">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Membuat animasi ping-pong…</span>
                </div>
              )}
            </div>

            {/* 6-Thumbnail Burst Filmstrip */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold tracking-wider text-[var(--studio-muted)] uppercase">
                  6 Frame Burst
                </span>
                <span className="font-mono text-[10px] text-[var(--studio-muted)]">
                  ~110ms / frame
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {frames.map((frame) => (
                  <div
                    key={frame.index}
                    className="relative aspect-square overflow-hidden rounded border border-[var(--studio-border)] bg-[var(--studio-well)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={frame.thumbnailUrl}
                      alt={`Boomerang frame ${frame.index + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute top-1 left-1 rounded bg-black/70 px-1 font-mono text-[9px] text-white">
                      {String(frame.index + 1).padStart(2, "0")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Controls & Actions */}
          <section
            aria-label="Pengaturan dan ekspor Boomerang"
            className="flex flex-col gap-4 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 sm:p-5"
          >
            <div>
              <h2 className="mb-2.5 text-xs font-semibold tracking-wide uppercase">
                Gaya Bingkai
              </h2>
              <div className="flex flex-col gap-2">
                {BORDER_OPTIONS.map((opt) => {
                  const active = borderStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBorderStyle(opt.id)}
                      aria-pressed={active}
                      className={`flex flex-col rounded-lg border p-3 text-left transition-colors ${
                        active
                          ? "border-[var(--studio-ink)] bg-[var(--studio-elevated)] ring-1 ring-[var(--studio-ink)]"
                          : "border-[var(--studio-border)] bg-[var(--studio-elevated)] hover:bg-[var(--studio-well-alt)]"
                      }`}
                    >
                      <span className="text-xs font-semibold">{opt.label}</span>
                      <span className="text-[11px] text-[var(--studio-muted)]">
                        {opt.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                disabled={!gifResult.blob || isDownloading}
                onClick={handleDownloadGif}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--studio-btn-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--studio-btn-ink)] transition-colors hover:bg-[var(--studio-btn-hover)] disabled:opacity-40"
              >
                {downloadSuccess ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" />
                    <span>GIF Tersimpan</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>Download GIF</span>
                  </>
                )}
              </button>

              {canShareGif && (
                <button
                  type="button"
                  disabled={!gifResult.blob || isSharing}
                  onClick={() => void handleShareGif()}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-4 py-2 text-xs font-semibold text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:opacity-40"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>{isSharing ? "Membuka share…" : "Share GIF"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onRetakeBoomerang}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] px-4 py-2 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well-alt)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Ambil Ulang</span>
              </button>

              {(gifResult.error || actionError) && (
                <p
                  role="alert"
                  className="rounded border border-[#D94826]/30 bg-[#D94826]/10 px-2.5 py-1.5 text-xs text-[var(--studio-accent)]"
                >
                  {gifResult.error ?? actionError}
                </p>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
