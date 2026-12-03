"use client";

import React, { useRef, useState } from "react";
import { Aperture, ArrowRight, Camera, ImagePlus, Images } from "lucide-react";

export interface LandingStageProps {
  galleryCount: number;
  onStartBooth: () => void;
  onOpenGallery: () => void;
  onUploadFromGallery: (files: File[]) => Promise<void>;
}

const CAPABILITY_PILLS = [
  "Strip & Polaroid",
  "Boomerang GIF",
  "Custom Frame PNG",
  "100% di Browser",
];

export function LandingStage({
  galleryCount,
  onStartBooth,
  onOpenGallery,
  onUploadFromGallery,
}: LandingStageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = "";
    setUploadError(null);
    setIsUploading(true);

    try {
      await onUploadFromGallery(files);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Gagal memuat foto yang dipilih."
      );
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--studio-bg)] text-[var(--studio-ink)]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => void handleFilesSelected(e)}
        className="sr-only"
        aria-label="Upload foto dari galeri"
      />

      {/* Minimalist Header */}
      <header className="border-b border-[var(--studio-border)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)]">
              <Aperture className="h-4 w-4" />
            </div>
            <div>
              <span className="block text-sm font-semibold tracking-tight">
                Bidikin
              </span>
              <span className="block font-mono text-[10px] tracking-wider text-[var(--studio-muted)] uppercase">
                ONLINE PHOTOBOOTH · CLIENT-SIDE
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenGallery}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)]"
          >
            <Images className="h-3.5 w-3.5 text-[var(--studio-muted)]" />
            <span>Buka Galeri</span>
            <span className="rounded-full bg-[var(--studio-well)] px-1.5 py-0.5 font-mono text-[10px] font-semibold">
              {galleryCount}
            </span>
          </button>
        </div>
      </header>

      {/* Editorial Hero */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-4 py-10 sm:px-6 sm:py-14">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-14">
          {/* Copy & Actions */}
          <div className="flex flex-col items-start gap-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-1 font-mono text-[11px] tracking-wider text-[var(--studio-muted)] uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--studio-accent)]" />
              <span>Studio Cetak Instan</span>
            </div>

            <div className="space-y-3">
              <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
                Bidikin
              </h1>
              <p className="max-w-lg text-base leading-relaxed text-[var(--studio-muted)] sm:text-lg">
                Photobooth analog di browser. Tanpa login, 100% privat di
                perangkatmu.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onStartBooth}
                className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-full bg-[var(--studio-accent)] px-6 py-3 text-sm font-semibold text-[#F7F6F2] transition-colors hover:bg-[var(--studio-accent-hover)]"
              >
                <Camera className="h-4 w-4" />
                <span>Mulai Bidik</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-5 py-3 text-sm font-medium text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:opacity-50"
              >
                <ImagePlus className="h-4 w-4 text-[var(--studio-muted)]" />
                <span>
                  {isUploading ? "Memuat foto…" : "Upload Foto dari Galeri"}
                </span>
              </button>
            </div>

            {uploadError && (
              <p
                role="alert"
                className="rounded-md border border-[#D94826]/30 bg-[#D94826]/10 px-3 py-2 text-xs text-[var(--studio-accent)]"
              >
                {uploadError}
              </p>
            )}

            {/* Minimal Capability Pills */}
            <div className="flex flex-wrap gap-2 pt-2">
              {CAPABILITY_PILLS.map((label) => (
                <span
                  key={label}
                  className="rounded-md border border-[var(--studio-border)] bg-[var(--studio-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--studio-muted)]"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>

          {/* Tactile Sample Strip & Polaroid Showcase */}
          <div className="flex items-center justify-center">
            <div className="relative flex items-center justify-center py-4">
              {/* Tilted Warm Paper 1x4 Sample Strip */}
              <div className="w-[152px] -rotate-3 rounded-[3px] border border-[#DFDBD0] bg-[#F5F2EA] p-2.5 shadow-[0_18px_40px_-18px_rgba(24,24,27,0.38)] sm:w-[168px]">
                <div className="flex flex-col gap-1.5">
                  {[
                    { code: "01", shade: "bg-[#DCD7CA]" },
                    { code: "02", shade: "bg-[#D1CBC0]" },
                    { code: "03", shade: "bg-[#DCD7CA]" },
                    { code: "04", shade: "bg-[#CFC9BD]" },
                  ].map((frame) => (
                    <div
                      key={frame.code}
                      className={`relative aspect-[4/3] w-full overflow-hidden rounded-[2px] border border-[#C8C2B6] ${frame.shade}`}
                    >
                      <div className="absolute inset-2 border border-white/40" />
                      <span className="absolute top-1 left-1.5 font-mono text-[9px] text-[#6B6860]">
                        {frame.code}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-2.5 border-t border-[#DFDBD0] pt-2 text-center">
                  <div className="text-[10px] font-semibold tracking-[0.14em] text-[#18181B]">
                    BIDIKIN
                  </div>
                  <div className="font-mono text-[8px] text-[#6B6860]">
                    1200 × 3600 · 35MM
                  </div>
                </div>
              </div>

              {/* Overlapping Tactile Polaroid Card */}
              <div className="-ml-8 mt-14 w-[144px] rotate-3 rounded-[3px] border border-[#E4E4E7] bg-white p-2.5 shadow-[0_18px_38px_-16px_rgba(24,24,27,0.38)] sm:-ml-6 sm:w-[160px]">
                <div className="relative aspect-square w-full rounded-[2px] border border-[#E4E4E7] bg-[#18181B]">
                  <div className="absolute inset-3 border border-white/25" />
                  <span className="absolute bottom-2 left-2 font-mono text-[9px] tracking-wider text-[#E89B3C]">
                    ▲ 01A
                  </span>
                </div>
                <div className="pt-3 pb-2 text-left">
                  <div className="text-[10px] font-semibold tracking-[0.12em] text-[#18181B]">
                    POLAROID
                  </div>
                  <div className="font-mono text-[8px] text-[#71717A]">
                    1200 × 1500 PX
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
