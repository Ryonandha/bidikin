# Bidikin — Online Analog Photobooth

A fast, zero-backend online photobooth web application built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Lucide React**.

Repository: https://github.com/Ryonandha/bidikin

## Features

- **Flexible Live Camera & Gallery Input (`src/components/photobooth/CameraStage.tsx`, `src/hooks/useCamera.ts`)**:
  - Client-side `getUserMedia` capture with graceful permission-denied, missing-camera, and insecure-context error states.
  - Device gallery photo upload (`Upload` / per-slot upload, including direct fallback when camera is offline) with `drawImageCover()` center-crop normalization.
  - Front/rear camera toggle, horizontal mirror toggle (enabled by default for front camera, applied identically to live preview and exports), optional rule-of-thirds composition grid, and per-slot **Retake** + frame reordering (`←` / `→`).
  - Auto-capture sequence with selectable `3s` / `5s` timer, visual countdown overlay, white flash animation, and Web Audio API synthesized mechanical shutter and countdown ticks.
- **Typed Layouts, Graphic Designs & Overlays (`src/lib/photobooth/`)**:
  - `strip-3`: Classic 1×3 vertical photostrip (`1200×2800` PNG export).
  - `strip-4`: Classic 1×4 vertical photostrip (`1200×3600` PNG export).
  - `grid-2x2`: 2×2 postcard grid (`1800×2400` PNG export).
  - Curated live + export filters (`Original`, `Warm Analog`, `Soft Film`, `High-Contrast B&W`, `Cool Studio`), 5 solid paper colors (`Warm Paper`, `Classic White`, `Charcoal Black`, `Sage`, `Soft Butter`), 4 built-in graphic designs (`35mm Film`, `Editorial Grid`, `Thermal Receipt`, `Gingham Soft`), custom transparent `.PNG` overlay upload (plus static overlay mapping in `public/frames/`), and one-click **Download Slot Guide** export for Figma/Canva frame design.
- **Upgraded Export & Phase-2 Ready Sharing (`src/lib/photobooth/export-service.ts`, `gif-encoder.ts`)**:
  - Instant local full-res PNG download (`bidikin-strip-YYYYMMDD-HHmm.png` / `bidikin-strip-3-...` / `bidikin-postcard-...`).
  - Pure client-side sequential reveal **Animated GIF** export (`bidikin-*.gif`) and native mobile/browser **Share PNG** via Web Share API.
  - Typed `ShareProvider` extension interface ready for Phase 2 cloud upload and QR code generation.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser and grant camera permission (or upload photos from your device).

## Verification

```bash
npm run lint
npm test
npm run build
```
