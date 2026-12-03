# Bidikin — Online Analog Photobooth

A tactile 3-stage, zero-backend online photobooth built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Lucide React**.

Repository: https://github.com/Ryonandha/bidikin

## 3-Stage Studio Flow

1. **Landing (`src/components/photobooth/LandingStage.tsx`)**: Editorial studio entrance with direct **Mulai Bidik** camera entry or **Upload Foto dari Galeri**.
2. **Booth (`src/components/photobooth/CameraStage.tsx`, `SettingsDrawer.tsx`, `src/hooks/useCamera.ts`)**:
   - Full-focus viewfinder with `3s`/`5s` countdown, **Virtual Flash** full-screen illumination, **Grid Komposisi (3×3)**, mirror & camera flip, and live `Film Look` filters.
   - Silently captures 2 lightweight **Behind the Scenes (Candid)** frames per slot during webcam countdowns.
   - Persistent 4-slot photo buffer (`src/lib/photobooth/session-buffer.ts`) so switching between layouts preserves all captured slots.
3. **Print Studio (`src/components/photobooth/StripPreviewPanel.tsx`, `CandidContactSheetModal.tsx`)**:
   - `Foto` / `GIF` live preview switcher with paper slide-down reveal animation.
   - **Behind the Scenes** 35mm contact sheet modal to save candid frames or swap one into any strip slot.
   - Frame colors (`Warm Paper`, `Classic White`, `Charcoal Black`, `Sage`, `Soft Butter`), 4 graphic designs (`35mm Film`, `Editorial Grid`, `Thermal Receipt`, `Gingham Soft`), custom `.PNG` overlay upload, `Terakhir Dipakai` quick strip, and **Download Slot Guide**.
   - Per-slot **Flip Horizontal**, reorder (`↑`/`↓`), retake, and gallery replace controls.
   - Export via **Download PNG**, **Print Langsung** (`@media print`), **Export Animated GIF** (`src/lib/photobooth/gif-encoder.ts`), and native **Share PNG**.

## Layouts

- `strip-3`: 1×3 Strip (`1200×2800` px)
- `strip-4`: 1×4 Strip (`1200×3600` px)
- `grid-2x2`: 2×2 Postcard (`1800×2400` px)
- `polaroid`: Polaroid (`1200×1500` px)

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
