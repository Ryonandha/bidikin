"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";
import type { CameraSettings } from "@/lib/photobooth";

export interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: CameraSettings;
  onUpdateSettings: (patch: Partial<CameraSettings>) => void;
}

export function SettingsDrawer({
  open,
  onClose,
  settings,
  onUpdateSettings,
}: SettingsDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bidikin-settings-title"
      className="no-print fixed inset-0 z-40 flex justify-end bg-black/45"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-sm flex-col border-l border-[var(--studio-border)] bg-[var(--studio-bg)] text-[var(--studio-ink)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-5 py-4">
          <div>
            <h2
              id="bidikin-settings-title"
              className="text-sm font-semibold tracking-tight"
            >
              Pengaturan Studio
            </h2>
            <p className="font-mono text-[10px] tracking-wider text-[var(--studio-muted)] uppercase">
              Disimpan otomatis di browser
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {/* CAPTURE SECTION */}
          <section aria-label="Pengaturan capture" className="flex flex-col gap-3">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-[var(--studio-muted)] uppercase">
              Capture
            </span>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-[var(--studio-ink)]">
                Countdown
              </span>
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] p-1">
                {([3, 5] as const).map((sec) => {
                  const active = settings.countdownSeconds === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateSettings({ countdownSeconds: sec })}
                      className={`rounded-md py-2 font-mono text-xs font-semibold transition-colors ${
                        active
                          ? "bg-[var(--studio-btn-bg)] text-[var(--studio-btn-ink)]"
                          : "text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                      }`}
                    >
                      {sec} detik
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-[var(--studio-ink)]">
                Kamera Default
              </span>
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-well)] p-1">
                {(
                  [
                    { id: "user", label: "Depan (Selfie)" },
                    { id: "environment", label: "Belakang" },
                  ] as const
                ).map((option) => {
                  const active = settings.defaultFacingMode === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onUpdateSettings({
                          defaultFacingMode: option.id,
                          mirrorSelfie: option.id === "user",
                        })
                      }
                      className={`rounded-md py-2 text-xs font-medium transition-colors ${
                        active
                          ? "bg-[var(--studio-btn-bg)] text-[var(--studio-btn-ink)]"
                          : "text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col divide-y divide-[var(--studio-border)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-elevated)]">
              <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--studio-ink)]">
                    Mirror Selfie
                  </div>
                  <div className="text-[11px] text-[var(--studio-muted)]">
                    Pratinjau dan hasil ekspor tetap konsisten
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.mirrorSelfie}
                  onChange={(e) =>
                    onUpdateSettings({ mirrorSelfie: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--studio-ink)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--studio-ink)]">
                    Grid Komposisi (3×3)
                  </div>
                  <div className="text-[11px] text-[var(--studio-muted)]">
                    Garis bantu tipis di dalam viewfinder
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.showGrid}
                  onChange={(e) =>
                    onUpdateSettings({ showGrid: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--studio-ink)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--studio-ink)]">
                    Virtual Flash
                  </div>
                  <div className="text-[11px] text-[var(--studio-muted)]">
                    Layar putih sesaat saat jepret di ruangan redup
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.virtualFlash}
                  onChange={(e) =>
                    onUpdateSettings({ virtualFlash: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--studio-accent)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--studio-ink)]">
                    Auto-save Foto Polos
                  </div>
                  <div className="text-[11px] text-[var(--studio-muted)]">
                    Unduh otomatis foto mentah JPEG setelah sesi selesai
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoSaveRaw}
                  onChange={(e) =>
                    onUpdateSettings({ autoSaveRaw: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--studio-ink)]"
                />
              </label>
            </div>
          </section>

          {/* TAMPILAN SECTION */}
          <section aria-label="Pengaturan tampilan" className="flex flex-col gap-2">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-[var(--studio-muted)] uppercase">
              Tampilan
            </span>
            <div className="flex flex-col divide-y divide-[var(--studio-border)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-elevated)]">
              <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--studio-ink)]">
                    Darkroom Mode
                  </div>
                  <div className="text-[11px] text-[var(--studio-muted)]">
                    Antarmuka gelap analog dengan aksen safelight
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.darkroomMode}
                  onChange={(e) =>
                    onUpdateSettings({ darkroomMode: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--studio-accent)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--studio-ink)]">
                    Reduce Motion
                  </div>
                  <div className="text-[11px] text-[var(--studio-muted)]">
                    Matikan animasi cetak, kilatan flash, dan transisi
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.reduceMotion}
                  onChange={(e) =>
                    onUpdateSettings({ reduceMotion: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--studio-ink)]"
                />
              </label>
            </div>
          </section>

          {/* SUARA & GETAR SECTION */}
          <section aria-label="Pengaturan suara dan getar" className="flex flex-col gap-2">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-[var(--studio-muted)] uppercase">
              Suara &amp; Getar
            </span>
            <div className="flex flex-col divide-y divide-[var(--studio-border)] rounded-xl border border-[var(--studio-border)] bg-[var(--studio-elevated)]">
              <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--studio-ink)]">
                    Suara Shutter
                  </div>
                  <div className="text-[11px] text-[var(--studio-muted)]">
                    Bunyi ketukan timer &amp; klik mekanis
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={(e) =>
                    onUpdateSettings({ soundEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--studio-ink)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--studio-ink)]">
                    Voice Countdown
                  </div>
                  <div className="text-[11px] text-[var(--studio-muted)]">
                    Suara hitungan &ldquo;Tiga, Dua, Satu&rdquo; (Bahasa Indonesia)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.voiceCountdown}
                  onChange={(e) =>
                    onUpdateSettings({ voiceCountdown: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--studio-ink)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--studio-ink)]">
                    Getar HP (Haptics)
                  </div>
                  <div className="text-[11px] text-[var(--studio-muted)]">
                    Getaran singkat saat shutter menjepret di perangkat seluler
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.hapticFeedback}
                  onChange={(e) =>
                    onUpdateSettings({ hapticFeedback: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--studio-ink)]"
                />
              </label>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
