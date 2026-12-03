# Bidikin — Online Analog Photobooth

A tactile, zero-backend online photobooth built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Lucide React**.

Repository: https://github.com/Ryonandha/bidikin

## Features

- **3-Stage Studio Flow (`landing` → `booth` → `studio` / `boomerang` / `gallery`)**:
  - **Landing (`src/components/photobooth/LandingStage.tsx`):** Editorial entrance with **Mulai Bidik**, **Upload Foto dari Galeri**, and **Buka Galeri**.
  - **Camera Booth (`src/components/photobooth/CameraStage.tsx`, `SettingsDrawer.tsx`, `src/hooks/useCamera.ts`):**
    - `1×3 Strip` (`1200×2800`), `1×4 Strip` (`1200×3600`), `2×2 Postcard` (`1800×2400`), `Polaroid` (`1200×1500`), and **Boomerang** (6-frame burst → 10-frame ping-pong `540×540` GIF).
    - `3s`/`5s` countdown, optional Indonesian **Voice Countdown** (`speechSynthesis`), **Virtual Flash**, **Grid Komposisi (3×3)**, **Getar HP** haptics, **Auto-save Foto Polos**, **Darkroom Mode**, and **Reduce Motion**.
    - Silently captures 2 candid moments per slot for the 35mm **Behind the Scenes** contact sheet.
  - **Print Studio & Boomerang Studio (`src/components/photobooth/StripPreviewPanel.tsx`, `BoomerangStudio.tsx`):**
    - `Foto | GIF` live preview, paper colors, 4 graphic designs, custom `.PNG` overlays, **Download Slot Guide**, per-slot horizontal flip & reorder, **Download PNG**, **Print Langsung** (`@media print`), **Export Animated GIF**, and **Share PNG / GIF**.
  - **Local Memory Gallery (`src/components/photobooth/GalleryStage.tsx`, `src/lib/photobooth/gallery-store.ts`):**
    - Automatic deduplicated save into browser **IndexedDB** with lightbox, multi-select delete, and **Amankan Kenangan** JSON backup/restore (`version: 1`).

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Verification

```bash
npm run lint
npm test
npm run build
```
