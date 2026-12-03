# Custom Static Frame Overlays

Place transparent PNG overlay templates here (matching exact canvas sizes):
- `strip-4`: `1200x3600` px transparent PNG
- `grid-2x2`: `1800x2400` px transparent PNG

Register themes in `src/lib/photobooth/templates.ts` via `registerFrameTheme()` with `kind: "overlay"` and `overlayByLayout`.
