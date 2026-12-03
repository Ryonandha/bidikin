# Bidikin Custom Static Frame Overlays

Place transparent PNG overlay templates here (matching exact Bidikin canvas sizes):
- `strip-3`: `1200x2800` px transparent PNG
- `strip-4`: `1200x3600` px transparent PNG
- `grid-2x2`: `1800x2400` px transparent PNG
- `polaroid`: `1200x1500` px transparent PNG

Use **Download Slot Guide** inside Bidikin's Design tab to export a transparent guide (`bidikin-*-slot-guide.png`) for Figma or Canva, then register static themes in `src/lib/photobooth/templates.ts` via `registerFrameTheme()` with `kind: "overlay"` and `overlayByLayout`.
