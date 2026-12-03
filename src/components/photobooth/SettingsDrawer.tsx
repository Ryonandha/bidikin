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
      className="no-print fixed inset-0 z-40 flex justify-end bg-[#18181B]/35"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-sm flex-col border-l border-[#E5E2DC] bg-[#F7F6F2] text-[#18181B]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E2DC] px-5 py-4">
          <div>
            <h2
              id="bidikin-settings-title"
              className="text-sm font-semibold tracking-tight"
            >
              Pengaturan Kamera
            </h2>
            <p className="font-mono text-[10px] tracking-wider text-[#6B6B70] uppercase">
              Disimpan otomatis di browser
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E2DC] bg-white text-[#18181B] transition-colors hover:bg-[#EFECE5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {/* Countdown */}
          <div>
            <span className="mb-2 block text-xs font-semibold tracking-wide text-[#18181B] uppercase">
              Countdown
            </span>
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E5E2DC] bg-[#EFECE5] p-1">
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
                        ? "bg-[#18181B] text-[#F7F6F2]"
                        : "text-[#6B6B70] hover:text-[#18181B]"
                    }`}
                  >
                    {sec} detik
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Camera */}
          <div>
            <span className="mb-2 block text-xs font-semibold tracking-wide text-[#18181B] uppercase">
              Kamera Default
            </span>
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E5E2DC] bg-[#EFECE5] p-1">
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
                        ? "bg-[#18181B] text-[#F7F6F2]"
                        : "text-[#6B6B70] hover:text-[#18181B]"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggle Controls */}
          <div className="flex flex-col divide-y divide-[#EFECE5] rounded-xl border border-[#E5E2DC] bg-white">
            <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
              <div>
                <div className="text-xs font-semibold text-[#18181B]">
                  Mirror Selfie
                </div>
                <div className="text-[11px] text-[#6B6B70]">
                  Pratinjau dan hasil ekspor tetap konsisten
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.mirrorSelfie}
                onChange={(e) =>
                  onUpdateSettings({ mirrorSelfie: e.target.checked })
                }
                className="h-4 w-4 accent-[#18181B]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
              <div>
                <div className="text-xs font-semibold text-[#18181B]">
                  Grid Komposisi (3×3)
                </div>
                <div className="text-[11px] text-[#6B6B70]">
                  Garis bantu tipis di dalam viewfinder
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.showGrid}
                onChange={(e) =>
                  onUpdateSettings({ showGrid: e.target.checked })
                }
                className="h-4 w-4 accent-[#18181B]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
              <div>
                <div className="text-xs font-semibold text-[#18181B]">
                  Suara Shutter
                </div>
                <div className="text-[11px] text-[#6B6B70]">
                  Bunyi ketukan timer & klik mekanis
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.soundEnabled}
                onChange={(e) =>
                  onUpdateSettings({ soundEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-[#18181B]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 p-3.5">
              <div>
                <div className="text-xs font-semibold text-[#18181B]">
                  Virtual Flash
                </div>
                <div className="text-[11px] text-[#6B6B70]">
                  Layar putih sesaat saat jepret di ruangan redup
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.virtualFlash}
                onChange={(e) =>
                  onUpdateSettings({ virtualFlash: e.target.checked })
                }
                className="h-4 w-4 accent-[#D94826]"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
