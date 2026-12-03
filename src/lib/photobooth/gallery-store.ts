import type { GalleryItem, GalleryLayoutId } from "./types";

export const GALLERY_DB_NAME = "bidikin-gallery";
export const GALLERY_DB_VERSION = 1;
export const GALLERY_STORE_NAME = "memories";
export const GALLERY_BACKUP_VERSION = 1;

export interface GalleryBackupPayload {
  version: typeof GALLERY_BACKUP_VERSION;
  app: "bidikin";
  exportedAt: string;
  items: GalleryItem[];
}

const VALID_LAYOUT_IDS = new Set<GalleryLayoutId>([
  "strip-3",
  "strip-4",
  "grid-2x2",
  "polaroid",
  "boomerang",
  "cinemagraph",
]);

const memoryFallbackStore = new Map<string, GalleryItem>();

export function createGalleryItemId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `bidikin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isValidGalleryItem(value: unknown): value is GalleryItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;

  if (typeof item.id !== "string" || item.id.trim().length === 0) return false;
  if (typeof item.createdAt !== "string" || Number.isNaN(Date.parse(item.createdAt))) {
    return false;
  }
  if (
    typeof item.layoutId !== "string" ||
    !VALID_LAYOUT_IDS.has(item.layoutId as GalleryLayoutId)
  ) {
    return false;
  }
  if (item.mimeType !== "image/png" && item.mimeType !== "image/gif") {
    return false;
  }
  if (typeof item.caption !== "string") return false;
  if (typeof item.themeId !== "string") return false;
  if (
    typeof item.dataUrl !== "string" ||
    !item.dataUrl.startsWith("data:image/")
  ) {
    return false;
  }
  if (
    typeof item.thumbnailDataUrl !== "string" ||
    !item.thumbnailDataUrl.startsWith("data:image/")
  ) {
    return false;
  }

  return true;
}

export function sortGalleryItemsNewestFirst(
  items: readonly GalleryItem[]
): GalleryItem[] {
  return [...items].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
}

export function serializeGalleryBackup(
  items: readonly GalleryItem[],
  exportedAt: Date = new Date()
): string {
  const payload: GalleryBackupPayload = {
    version: GALLERY_BACKUP_VERSION,
    app: "bidikin",
    exportedAt: exportedAt.toISOString(),
    items: sortGalleryItemsNewestFirst(items),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseGalleryBackup(rawJson: string): {
  items: GalleryItem[];
  skippedInvalid: number;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("File backup bukan JSON yang valid.");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Format file backup tidak dikenali.");
  }

  const record = parsed as Record<string, unknown>;
  if (record.version !== GALLERY_BACKUP_VERSION) {
    throw new Error(
      `Versi backup tidak didukung (ditemukan versi ${String(record.version)}).`
    );
  }

  if (!Array.isArray(record.items)) {
    throw new Error("File backup tidak memiliki daftar kenangan (items).");
  }

  const validItems: GalleryItem[] = [];
  let skippedInvalid = 0;

  for (const entry of record.items) {
    if (isValidGalleryItem(entry)) {
      validItems.push(entry);
    } else {
      skippedInvalid += 1;
    }
  }

  return { items: validItems, skippedInvalid };
}

export function mergeGalleryItems(
  existing: readonly GalleryItem[],
  incoming: readonly GalleryItem[]
): {
  merged: GalleryItem[];
  addedItems: GalleryItem[];
  addedCount: number;
  skippedDuplicates: number;
} {
  const seenIds = new Set(existing.map((item) => item.id));
  const addedItems: GalleryItem[] = [];
  let skippedDuplicates = 0;

  for (const candidate of incoming) {
    if (seenIds.has(candidate.id)) {
      skippedDuplicates += 1;
      continue;
    }
    seenIds.add(candidate.id);
    addedItems.push(candidate);
  }

  return {
    merged: sortGalleryItemsNewestFirst([...existing, ...addedItems]),
    addedItems,
    addedCount: addedItems.length,
    skippedDuplicates,
  };
}

export function buildGalleryBackupFilename(date: Date = new Date()): string {
  const stamp = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("");
  return `bidikin-gallery-backup-${stamp}.json`;
}

export function formatRelativeTimeId(
  isoDate: string,
  now: Date = new Date()
): string {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return "";

  const diffSec = Math.max(0, Math.floor((now.getTime() - ts) / 1000));
  if (diffSec < 60) return "Barusan";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return "Kemarin";
  if (diffDay < 7) return `${diffDay} hari lalu`;

  const d = new Date(ts);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
  ];
  return `${String(d.getDate()).padStart(2, "0")} ${months[d.getMonth()] ?? ""} ${d.getFullYear()}`;
}

export function getGalleryLayoutBadge(layoutId: GalleryLayoutId): string {
  switch (layoutId) {
    case "strip-3":
      return "1×3 STRIP";
    case "strip-4":
      return "1×4 STRIP";
    case "grid-2x2":
      return "POSTCARD";
    case "polaroid":
      return "POLAROID";
    case "boomerang":
      return "BOOMERANG";
    case "cinemagraph":
      return "CINEMAGRAPH";
  }
}

function openGalleryDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(GALLERY_DB_NAME, GALLERY_DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(GALLERY_STORE_NAME)) {
          const store = db.createObjectStore(GALLERY_STORE_NAME, {
            keyPath: "id",
          });
          store.createIndex("createdAt", "createdAt", { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listGalleryItems(): Promise<GalleryItem[]> {
  const db = await openGalleryDb();
  if (!db) {
    return sortGalleryItemsNewestFirst(Array.from(memoryFallbackStore.values()));
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(GALLERY_STORE_NAME, "readonly");
      const store = tx.objectStore(GALLERY_STORE_NAME);
      const req = store.getAll();

      req.onsuccess = () => {
        const raw = Array.isArray(req.result) ? req.result : [];
        const valid = raw.filter(isValidGalleryItem);
        resolve(sortGalleryItemsNewestFirst(valid));
      };
      req.onerror = () => {
        resolve(
          sortGalleryItemsNewestFirst(Array.from(memoryFallbackStore.values()))
        );
      };
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(
        sortGalleryItemsNewestFirst(Array.from(memoryFallbackStore.values()))
      );
    }
  });
}

export async function saveGalleryItem(item: GalleryItem): Promise<GalleryItem> {
  memoryFallbackStore.set(item.id, item);

  const db = await openGalleryDb();
  if (!db) return item;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(GALLERY_STORE_NAME, "readwrite");
      const store = tx.objectStore(GALLERY_STORE_NAME);
      store.put(item);
      tx.oncomplete = () => {
        db.close();
        resolve(item);
      };
      tx.onerror = () => {
        db.close();
        resolve(item);
      };
    } catch {
      db.close();
      resolve(item);
    }
  });
}

export async function deleteGalleryItems(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  for (const id of ids) {
    memoryFallbackStore.delete(id);
  }

  const db = await openGalleryDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(GALLERY_STORE_NAME, "readwrite");
      const store = tx.objectStore(GALLERY_STORE_NAME);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearGalleryItems(): Promise<void> {
  memoryFallbackStore.clear();

  const db = await openGalleryDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(GALLERY_STORE_NAME, "readwrite");
      tx.objectStore(GALLERY_STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function importGalleryBackup(rawJson: string): Promise<{
  addedCount: number;
  skippedDuplicates: number;
  skippedInvalid: number;
  totalCount: number;
}> {
  const { items: parsedItems, skippedInvalid } = parseGalleryBackup(rawJson);
  const existing = await listGalleryItems();
  const { merged, addedItems, addedCount, skippedDuplicates } =
    mergeGalleryItems(existing, parsedItems);

  if (addedItems.length > 0) {
    for (const item of addedItems) {
      await saveGalleryItem(item);
    }
  }

  return {
    addedCount,
    skippedDuplicates,
    skippedInvalid,
    totalCount: merged.length,
  };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Gagal mengonversi file menjadi data URL."));
      }
    };
    reader.onerror = () =>
      reject(new Error("Gagal membaca blob untuk disimpan ke galeri."));
    reader.readAsDataURL(blob);
  });
}

export function createCanvasThumbnailDataUrl(
  sourceCanvas: HTMLCanvasElement,
  maxWidth = 360
): string {
  const scale = Math.min(1, maxWidth / Math.max(1, sourceCanvas.width));
  const w = Math.max(1, Math.round(sourceCanvas.width * scale));
  const h = Math.max(1, Math.round(sourceCanvas.height * scale));
  const thumb = document.createElement("canvas");
  thumb.width = w;
  thumb.height = h;
  const ctx = thumb.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(sourceCanvas, 0, 0, w, h);
  }
  return thumb.toDataURL("image/jpeg", 0.86);
}
