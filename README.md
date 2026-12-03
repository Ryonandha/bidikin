# Jepretin — Online Photobooth

A fast, zero-backend online photobooth web application built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Lucide React**.

## Features

- **Live Camera Viewfinder (`src/components/photobooth/CameraStage.tsx`, `src/hooks/useCamera.ts`)**:
  - Client-side `getUserMedia` capture with graceful permission-denied, missing-camera, and insecure-context error states.
  - Front/rear camera toggle and horizontal mirror toggle (enabled by default for the front camera, applied identically to live preview and exported strips).
  - Auto-capture sequence with selectable `3s` / `5s` timer, visual countdown overlay, white flash animation, and Web Audio API synthesized mechanical shutter and countdown ticks.
  - Individual per-slot **Retake** controls for replacing any captured frame.
- **Typed Layouts, Graphic Designs & Overlays (`src/lib/photobooth/`)**:
  - `strip-4`: Classic 1×4 vertical photostrip (`1200×3600` PNG export).
  - `grid-2x2`: 2×2 postcard grid (`1800×2400` PNG export).
  - Strict `drawImageCover()` center-crop rendering so portrait and landscape cameras never stretch inside slots.
  - Curated live + export filters (`Original`, `Warm Analog`, `Soft Film`, `High-Contrast B&W`, `Cool Studio`), 5 solid paper colors (`Warm Paper`, `Classic White`, `Charcoal Black`, `Sage`, `Soft Butter`), 4 built-in graphic designs (`35mm Film`, `Editorial Grid`, `Thermal Receipt`, `Gingham Soft`), custom transparent `.PNG` overlay upload (plus static overlay mapping in `public/frames/`), and one-click **Download Slot Guide** export for Figma/Canva frame design.
- **Extensible Export Service (`src/lib/photobooth/export-service.ts`)**:
  - Instant local PNG download (`jepretin-strip-YYYYMMDD-HHmm.png` / `jepretin-postcard-YYYYMMDD-HHmm.png`) plus a typed `ShareProvider` interface for future cloud storage and QR sharing integration.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser and grant camera permission.

## Verification

```bash
npx tsc --noEmit
npm run lint
npm run build
```
