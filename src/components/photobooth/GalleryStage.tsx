"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  CheckSquare,
  Download,
  FileDown,
  FileUp,
  Share2,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  buildGalleryBackupFilename,
  canNativeShareFiles,
  formatRelativeTimeId,
  getGalleryLayoutBadge,
  serializeGalleryBackup,
  shareFileBlob,
  triggerBlobDownload,
  triggerDataUrlDownload,
  type GalleryItem,
} from "@/lib/photobooth";

const subscribeNoop = () => () => {};

export interface GalleryStageProps {
  items: GalleryItem[];
  onBackHome: () => void;
  onStartBooth: () => void;
  onDeleteItems: (ids: string[]) => Promise<void>;
  onClearAll: () => Promise<void>;
  onImportBackup: (rawJson: string) => Promise<{
    addedCount: number;
    skippedDuplicates: number;
    skippedInvalid: number;
    totalCount: number;
  }>;
}

export function GalleryStage({
  items,
  onBackHome,
  onStartBooth,
  onDeleteItems,
  onClearAll,
  onImportBackup,
}: GalleryStageProps) {
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<GalleryItem | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  const canSharePng = useSyncExternalStore(
    subscribeNoop,
    () => canNativeShareFiles("image/png"),
    () => false
  );
  const canShareGif = useSyncExternalStore(
    subscribeNoop,
    () => canNativeShareFiles("image/gif"),
    () => false
  );

  useEffect(() => {
    if (!lightboxItem) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxItem(null);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [lightboxItem]);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    await onDeleteItems(Array.from(selectedIds));
    setSelectedIds(new Set());
    setSelectionMode(false);
  };

  const handleConfirmClearAll = async () => {
    await onClearAll();
    setSelectedIds(new Set());
    setSelectionMode(false);
    setConfirmClearAll(false);
    setLightboxItem(null);
  };

  const handleExportBackup = () => {
    if (items.length === 0) return;
    const json = serializeGalleryBackup(items);
    const blob = new Blob([json], { type: "application/json" });
    triggerBlobDownload(blob, buildGalleryBackupFilename());
    setBackupNotice({
      type: "success",
      text: `Backup ${items.length} kenangan berhasil diunduh.`,
    });
  };

  const handleImportFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsImporting(true);
    setBackupNotice(null);

    try {
      const text = await file.text();
      const result = await onImportBackup(text);
      const parts = [`${result.addedCount} kenangan dipulihkan`];
      if (result.skippedDuplicates > 0) {
        parts.push(`${result.skippedDuplicates} duplikat dilewati`);
      }
      if (result.skippedInvalid > 0) {
        parts.push(`${result.skippedInvalid} item tidak valid dilewati`);
      }
      setBackupNotice({
        type: "success",
        text: `${parts.join(", ")}.`,
      });
    } catch (err) {
      setBackupNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal mengimpor backup.",
      });
    } finally {
      setIsImporting(false);
    }
  };

  const buildItemFilename = (item: GalleryItem) => {
    const ext = item.mimeType === "image/gif" ? "gif" : "png";
    const datePart = item.createdAt.slice(0, 10).replace(/-/g, "");
    return `bidikin-${item.layoutId}-${datePart}-${item.id.slice(0, 6)}.${ext}`;
  };

  const handleShareLightboxItem = async (item: GalleryItem) => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      const response = await fetch(item.dataUrl);
      const blob = await response.blob();
      await shareFileBlob(blob, buildItemFilename(item), item.caption || "Bidikin");
    } catch {
      // Fail gracefully on share sheet errors
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div className="no-print flex min-h-dvh flex-col bg-[var(--studio-bg)] text-[var(--studio-ink)]">
      {/* Header */}
      <header className="border-b border-[var(--studio-border)] bg-[var(--studio-bg)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--studio-muted)] transition-colors hover:bg-[var(--studio-well)] hover:text-[var(--studio-ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Beranda</span>
          </button>

          <div className="text-center">
            <h1 className="text-sm font-semibold tracking-tight">
              Galeri Kenangan
            </h1>
            <p className="font-mono text-[10px] text-[var(--studio-muted)] uppercase">
              {items.length} TERSIMPAN LOKAL DI BROWSER
            </p>
          </div>

          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectionMode((prev) => !prev);
                  setSelectedIds(new Set());
                  setConfirmClearAll(false);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  selectionMode
                    ? "border-[var(--studio-ink)] bg-[var(--studio-btn-bg)] text-[var(--studio-btn-ink)]"
                    : "border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)] hover:bg-[var(--studio-well)]"
                }`}
              >
                <CheckSquare className="h-3.5 w-3.5" />
                <span>Pilih</span>
              </button>
            )}

            <button
              type="button"
              onClick={onStartBooth}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--studio-accent)] px-3 py-1.5 text-xs font-semibold text-[#F7F6F2] transition-colors hover:bg-[var(--studio-accent-hover)]"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Mulai Bidik</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        {/* Bulk Selection / Clear Toolbar */}
        {(selectionMode || confirmClearAll) && items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] px-4 py-3">
            {selectionMode ? (
              <>
                <span className="font-mono text-xs font-medium">
                  {selectedIds.size} dipilih
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(
                        selectedIds.size === items.length
                          ? new Set()
                          : new Set(items.map((i) => i.id))
                      )
                    }
                    className="rounded-md border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--studio-well)]"
                  >
                    {selectedIds.size === items.length
                      ? "Batal Pilih Semua"
                      : "Pilih Semua"}
                  </button>

                  <button
                    type="button"
                    disabled={selectedIds.size === 0}
                    onClick={() => void handleDeleteSelected()}
                    className="inline-flex items-center gap-1 rounded-md bg-[var(--studio-accent)] px-3 py-1.5 text-xs font-semibold text-[#F7F6F2] disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus Terpilih</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="rounded-md border border-[var(--studio-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--studio-muted)] hover:text-[var(--studio-ink)]"
                  >
                    Hapus Semua
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="text-xs font-medium">
                  Hapus seluruh {items.length} foto dari galeri browser ini?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="rounded-md border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-1.5 text-xs font-medium"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmClearAll()}
                    className="rounded-md bg-[var(--studio-accent)] px-3 py-1.5 text-xs font-semibold text-[#F7F6F2]"
                  >
                    Ya, Hapus Semua
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Editorial Grid */}
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--studio-border)] bg-[var(--studio-well)]">
              <Camera className="h-5 w-5 text-[var(--studio-muted)]" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">
                Belum ada kenangan tersimpan
              </h2>
              <p className="max-w-sm text-xs text-[var(--studio-muted)]">
                Setiap photostrip, Polaroid, Boomerang, dan Cinemagraph yang
                selesai dibuat akan tersimpan di galeri lokal browser ini.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartBooth}
              className="mt-1 inline-flex items-center gap-2 rounded-full bg-[var(--studio-accent)] px-5 py-2.5 text-xs font-semibold text-[#F7F6F2] hover:bg-[var(--studio-accent-hover)]"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Mulai Bidik</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((item) => {
              const isSelected = selectedIds.has(item.id);
              return (
                <div
                  key={item.id}
                  className={`group flex flex-col overflow-hidden rounded-xl border bg-[var(--studio-surface)] transition-colors ${
                    isSelected
                      ? "border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)]"
                      : "border-[var(--studio-border)] hover:border-[var(--studio-border-strong)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      selectionMode
                        ? toggleSelectId(item.id)
                        : setLightboxItem(item)
                    }
                    className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden bg-[var(--studio-well)] p-3"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.caption || getGalleryLayoutBadge(item.layoutId)}
                      className="max-h-full max-w-full rounded-[2px] object-contain shadow-[0_10px_22px_-12px_rgba(0,0,0,0.35)]"
                    />

                    <span className="absolute top-2.5 left-2.5 rounded border border-[var(--studio-border)] bg-[var(--studio-elevated)]/95 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wide text-[var(--studio-ink)]">
                      {getGalleryLayoutBadge(item.layoutId)}
                    </span>

                    {selectionMode && (
                      <span className="absolute top-2.5 right-2.5 rounded bg-[var(--studio-elevated)] p-1 text-[var(--studio-ink)] shadow-sm">
                        {isSelected ? (
                          <Check className="h-3.5 w-3.5 text-[var(--studio-accent)]" />
                        ) : (
                          <Square className="h-3.5 w-3.5 text-[var(--studio-muted)]" />
                        )}
                      </span>
                    )}
                  </button>

                  <div className="flex items-center justify-between gap-2 border-t border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold">
                        {item.caption || "BIDIKIN"}
                      </div>
                      <div className="font-mono text-[10px] text-[var(--studio-muted)]">
                        {formatRelativeTimeId(item.createdAt)}
                      </div>
                    </div>

                    {!selectionMode && (
                      <button
                        type="button"
                        onClick={() =>
                          triggerDataUrlDownload(
                            item.dataUrl,
                            buildItemFilename(item)
                          )
                        }
                        aria-label="Unduh item galeri"
                        title="Unduh"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--studio-border)] bg-[var(--studio-bg)] text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Amankan Kenangan — Backup & Restore Card */}
        <section
          aria-label="Backup dan pulihkan galeri"
          className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 sm:p-5"
        >
          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFileChange(e)}
            className="sr-only"
            aria-label="Impor file backup JSON"
          />

          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--studio-accent)]" />
                <h2 className="text-xs font-semibold tracking-wide uppercase">
                  Amankan Kenangan
                </h2>
              </div>
              <p className="max-w-xl text-xs leading-relaxed text-[var(--studio-muted)]">
                Semua foto disimpan 100% secara lokal di IndexedDB browser
                perangkatmu. Ekspor file backup JSON sebelum membersihkan cache
                atau berpindah perangkat.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={items.length === 0}
                onClick={handleExportBackup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--studio-ink)] transition-colors hover:bg-[var(--studio-well)] disabled:opacity-40"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>Simpan Backup</span>
              </button>

              <button
                type="button"
                disabled={isImporting}
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--studio-btn-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--studio-btn-ink)] transition-colors hover:bg-[var(--studio-btn-hover)] disabled:opacity-40"
              >
                <FileUp className="h-3.5 w-3.5" />
                <span>{isImporting ? "Mengimpor…" : "Impor Backup"}</span>
              </button>
            </div>
          </div>

          {backupNotice && (
            <p
              role="status"
              className={`mt-3 rounded-md border px-3 py-2 text-xs ${
                backupNotice.type === "error"
                  ? "border-[#D94826]/30 bg-[#D94826]/10 text-[var(--studio-accent)]"
                  : "border-[var(--studio-border)] bg-[var(--studio-elevated)] text-[var(--studio-ink)]"
              }`}
            >
              {backupNotice.text}
            </p>
          )}
        </section>
      </main>

      {/* Crisp Lightbox Modal */}
      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Detail foto galeri"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] text-[var(--studio-ink)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--studio-border)] px-4 py-3">
              <div>
                <div className="text-xs font-semibold">
                  {lightboxItem.caption || "BIDIKIN"}
                </div>
                <div className="font-mono text-[10px] text-[var(--studio-muted)]">
                  {getGalleryLayoutBadge(lightboxItem.layoutId)} ·{" "}
                  {formatRelativeTimeId(lightboxItem.createdAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Tutup lightbox"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] hover:bg-[var(--studio-well)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-[var(--studio-well)] p-5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxItem.dataUrl}
                alt={lightboxItem.caption || "Bidikin memory"}
                className="max-h-[62dvh] w-auto max-w-full rounded-[2px] object-contain shadow-[0_18px_38px_-16px_rgba(0,0,0,0.45)]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--studio-border)] bg-[var(--studio-elevated)] px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  void onDeleteItems([lightboxItem.id]);
                  setLightboxItem(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--studio-border)] px-3 py-2 text-xs font-medium text-[var(--studio-accent)] transition-colors hover:bg-[var(--studio-well)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus</span>
              </button>

              <div className="flex items-center gap-2">
                {(lightboxItem.mimeType === "image/gif"
                  ? canShareGif
                  : canSharePng) && (
                  <button
                    type="button"
                    disabled={isSharing}
                    onClick={() => void handleShareLightboxItem(lightboxItem)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-bg)] px-3 py-2 text-xs font-medium hover:bg-[var(--studio-well)]"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    triggerDataUrlDownload(
                      lightboxItem.dataUrl,
                      buildItemFilename(lightboxItem)
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--studio-btn-bg)] px-4 py-2 text-xs font-semibold text-[var(--studio-btn-ink)] hover:bg-[var(--studio-btn-hover)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
