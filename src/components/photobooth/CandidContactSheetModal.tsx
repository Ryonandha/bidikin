"use client";

import React, { useEffect } from "react";
import { Check, Download, Film, X } from "lucide-react";
import {
  triggerDataUrlDownload,
  type CandidPhoto,
  type FilterId,
  getFilterPreset,
} from "@/lib/photobooth";

export interface CandidContactSheetModalProps {
  open: boolean;
  onClose: () => void;
  candidPhotos: CandidPhoto[];
  slotCount: number;
  filterId: FilterId;
  onUseCandidInSlot: (candid: CandidPhoto, targetSlotIndex: number) => Promise<void>;
}

export function CandidContactSheetModal({
  open,
  onClose,
  candidPhotos,
  slotCount,
  filterId,
  onUseCandidInSlot,
}: CandidContactSheetModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose, open]);

  if (!open) return null;

  const activeFilter = getFilterPreset(filterId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="candid-sheet-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/70 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#2E2E33] bg-[#141416] text-[#F7F6F2]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 35mm Contact Sheet Header */}
        <div className="flex items-center justify-between border-b border-[#2E2E33] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Film className="h-4 w-4 text-[#E89B3C]" />
            <div>
              <h2
                id="candid-sheet-title"
                className="font-mono text-xs font-semibold tracking-wider text-[#F7F6F2] uppercase"
              >
                BIDIKIN · 35MM BEHIND THE SCENES
              </h2>
              <p className="font-mono text-[10px] text-[#A1A1AA]">
                {candidPhotos.length} momen candid terekam sebelum shutter
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup contact sheet"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#2E2E33] bg-[#1C1C20] text-[#F7F6F2] transition-colors hover:bg-[#2E2E33]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Film Sprocket Strip Decoration */}
        <div
          aria-hidden="true"
          className="flex justify-between gap-2 overflow-hidden border-b border-[#232328] bg-[#101012] px-4 py-1.5"
        >
          {Array.from({ length: 18 }, (_, i) => (
            <span
              key={i}
              className="h-2 w-3.5 shrink-0 rounded-[2px] bg-[#2B2B30]"
            />
          ))}
        </div>

        {/* Contact Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {candidPhotos.length === 0 ? (
            <div className="py-12 text-center font-mono text-xs text-[#A1A1AA]">
              Belum ada foto candid pada sesi ini.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
              {candidPhotos.map((candid, idx) => {
                const targetSlot =
                  candid.slotIndex < slotCount ? candid.slotIndex : 0;
                const slotLabel = String(targetSlot + 1).padStart(2, "0");
                const rawLabel = `${String(candid.slotIndex + 1).padStart(2, "0")}.${String((idx % 2) + 1)}`;

                return (
                  <div
                    key={candid.id}
                    className="flex flex-col overflow-hidden rounded-lg border border-[#2B2B30] bg-[#1B1B1F]"
                  >
                    <div className="flex items-center justify-between border-b border-[#27272C] px-2.5 py-1 font-mono text-[10px]">
                      <span className="font-semibold text-[#E89B3C]">
                        ▲ {rawLabel}
                      </span>
                      <span className="text-[#A1A1AA]">CANDID</span>
                    </div>

                    <div className="aspect-[4/3] w-full overflow-hidden bg-black">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={candid.dataUrl}
                        alt={`Bidikin candid slot ${slotLabel}`}
                        className="h-full w-full object-cover"
                        style={{ filter: activeFilter.cssFilter }}
                      />
                    </div>

                    <div className="grid grid-cols-2 divide-x divide-[#2B2B30] border-t border-[#2B2B30] bg-[#161619]">
                      <button
                        type="button"
                        onClick={() =>
                          triggerDataUrlDownload(
                            candid.dataUrl,
                            `bidikin-candid-slot-${slotLabel}-${idx + 1}.jpg`
                          )
                        }
                        className="inline-flex items-center justify-center gap-1 py-2 text-[11px] font-medium text-[#D4D4D8] transition-colors hover:bg-[#232328] hover:text-white"
                      >
                        <Download className="h-3 w-3" />
                        <span>Simpan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void onUseCandidInSlot(candid, targetSlot)
                        }
                        className="inline-flex items-center justify-center gap-1 py-2 text-[11px] font-medium text-[#F7F6F2] transition-colors hover:bg-[#D94826]"
                      >
                        <Check className="h-3 w-3" />
                        <span>Slot {slotLabel}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
