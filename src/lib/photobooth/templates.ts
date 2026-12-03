import type {
  FrameColorId,
  FrameTheme,
  FrameThemeId,
  GraphicDesignId,
  PhotoboothTemplate,
  TemplateId,
} from "./types";

export const SOLID_FRAME_THEMES: Record<FrameColorId, FrameTheme> = {
  "warm-paper": {
    id: "warm-paper",
    kind: "solid",
    label: "Warm Paper",
    background: "#F5F2EA",
    textColor: "#18181B",
    mutedTextColor: "#6B6860",
    borderColor: "#DFDBD0",
    slotPlaceholderBg: "#ECE8DD",
    swatchHex: "#F5F2EA",
  },
  "classic-white": {
    id: "classic-white",
    kind: "solid",
    label: "Classic White",
    background: "#FFFFFF",
    textColor: "#18181B",
    mutedTextColor: "#71717A",
    borderColor: "#E4E4E7",
    slotPlaceholderBg: "#F4F4F5",
    swatchHex: "#FFFFFF",
  },
  "charcoal-black": {
    id: "charcoal-black",
    kind: "solid",
    label: "Charcoal Black",
    background: "#18181B",
    textColor: "#F7F6F2",
    mutedTextColor: "#A1A1AA",
    borderColor: "#2E2E33",
    slotPlaceholderBg: "#232328",
    swatchHex: "#18181B",
  },
  sage: {
    id: "sage",
    kind: "solid",
    label: "Sage",
    background: "#D8E0D3",
    textColor: "#18181B",
    mutedTextColor: "#505A4C",
    borderColor: "#C3CEBD",
    slotPlaceholderBg: "#CBD4C5",
    swatchHex: "#D8E0D3",
  },
  "soft-butter": {
    id: "soft-butter",
    kind: "solid",
    label: "Soft Butter",
    background: "#F5E9C6",
    textColor: "#18181B",
    mutedTextColor: "#6A5F41",
    borderColor: "#E5D6AC",
    slotPlaceholderBg: "#EDE0BA",
    swatchHex: "#F5E9C6",
  },
};

export const GRAPHIC_FRAME_THEMES: Record<GraphicDesignId, FrameTheme> = {
  "film-35mm": {
    id: "film-35mm",
    kind: "graphic",
    label: "35mm Film",
    description: "Sprocket edges & amber stock marks",
    background: "#111113",
    textColor: "#F7F6F2",
    mutedTextColor: "#A19B8F",
    borderColor: "#2B2B30",
    slotPlaceholderBg: "#1B1B1F",
    swatchHex: "#111113",
    accentColor: "#E89B3C",
  },
  "editorial-grid": {
    id: "editorial-grid",
    kind: "graphic",
    label: "Editorial Grid",
    description: "Swiss archival hairlines & crop marks",
    background: "#F6F4EE",
    textColor: "#18181B",
    mutedTextColor: "#6B6860",
    borderColor: "#CFC9BC",
    slotPlaceholderBg: "#ECE8DF",
    swatchHex: "#F6F4EE",
    accentColor: "#D94826",
  },
  "thermal-receipt": {
    id: "thermal-receipt",
    kind: "graphic",
    label: "Thermal Receipt",
    description: "Perforated slip & generated barcode",
    background: "#FAF9F5",
    textColor: "#1A1A1D",
    mutedTextColor: "#636369",
    borderColor: "#D2CFC6",
    slotPlaceholderBg: "#EFEDE6",
    swatchHex: "#FAF9F5",
    accentColor: "#1A1A1D",
  },
  "gingham-soft": {
    id: "gingham-soft",
    kind: "graphic",
    label: "Gingham Soft",
    description: "Pastel neutral check with white mats",
    background: "#FBF9F4",
    textColor: "#18181B",
    mutedTextColor: "#6E695E",
    borderColor: "#DDD6C7",
    slotPlaceholderBg: "#F3EFE5",
    swatchHex: "#EDE6D6",
    accentColor: "#E3DAC7",
    slotMatColor: "#FFFFFF",
  },
};

export const CUSTOM_UPLOAD_OVERLAY_THEME: FrameTheme = {
  id: "custom-upload",
  kind: "overlay",
  label: "Custom Overlay",
  description: "Transparent PNG overlay",
  background: "#FFFFFF",
  textColor: "#18181B",
  mutedTextColor: "#6B6860",
  borderColor: "#E5E2DC",
  slotPlaceholderBg: "#F4F4F5",
  swatchHex: "#FFFFFF",
};

const BASE_FRAME_THEMES: Record<string, FrameTheme> = {
  ...SOLID_FRAME_THEMES,
  ...GRAPHIC_FRAME_THEMES,
  "custom-upload": CUSTOM_UPLOAD_OVERLAY_THEME,
};

const frameThemeRegistry = new Map<string, FrameTheme>(
  Object.entries(BASE_FRAME_THEMES)
);

export const FRAME_THEMES: Record<string, FrameTheme> = BASE_FRAME_THEMES;

export const SOLID_THEME_LIST: FrameTheme[] = [
  SOLID_FRAME_THEMES["warm-paper"],
  SOLID_FRAME_THEMES["classic-white"],
  SOLID_FRAME_THEMES["charcoal-black"],
  SOLID_FRAME_THEMES.sage,
  SOLID_FRAME_THEMES["soft-butter"],
];

export const GRAPHIC_THEME_LIST: FrameTheme[] = [
  GRAPHIC_FRAME_THEMES["film-35mm"],
  GRAPHIC_FRAME_THEMES["editorial-grid"],
  GRAPHIC_FRAME_THEMES["thermal-receipt"],
  GRAPHIC_FRAME_THEMES["gingham-soft"],
];

export const FRAME_THEME_LIST: FrameTheme[] = [
  ...SOLID_THEME_LIST,
  ...GRAPHIC_THEME_LIST,
];

/**
 * Registers or overrides a frame theme (solid, graphic, or static overlay
 * mapped via overlayByLayout under public/frames/).
 */
export function registerFrameTheme(theme: FrameTheme): void {
  frameThemeRegistry.set(theme.id, theme);
  FRAME_THEMES[theme.id] = theme;
}

export function listOverlayThemes(): FrameTheme[] {
  return Array.from(frameThemeRegistry.values()).filter(
    (t) => t.kind === "overlay" && t.id !== "custom-upload"
  );
}

export function getFrameTheme(id: FrameThemeId): FrameTheme {
  return frameThemeRegistry.get(id) ?? SOLID_FRAME_THEMES["warm-paper"];
}

export function resolveThemeOverlayUrl(
  theme: FrameTheme,
  templateId: TemplateId,
  customOverlayUrl?: string | null
): string | null {
  if (theme.kind !== "overlay") return null;
  if (theme.id === "custom-upload") {
    return customOverlayUrl || null;
  }
  return theme.overlayByLayout?.[templateId] ?? customOverlayUrl ?? null;
}

const BASE_TEMPLATES: Record<string, PhotoboothTemplate> = {
  "strip-3": {
    id: "strip-3",
    name: "1×3 Strip",
    subtitle: "1200 × 2800 px",
    dimensions: { width: 1200, height: 2800 },
    padding: { top: 68, right: 72, bottom: 56, left: 72 },
    slotCount: 3,
    // Three 4:3 frames (1056 x 792) with 36px gaps, leaving a 284px footer
    slots: [
      { index: 0, x: 72, y: 68, width: 1056, height: 792, radius: 6 },
      { index: 1, x: 72, y: 896, width: 1056, height: 792, radius: 6 },
      { index: 2, x: 72, y: 1724, width: 1056, height: 792, radius: 6 },
    ],
    footer: {
      x: 72,
      y: 2516,
      width: 1056,
      height: 284,
      alignment: "space-between",
      showDateStamp: true,
      showFrameCount: true,
    },
    defaultCaption: "BIDIKIN",
  },
  "strip-4": {
    id: "strip-4",
    name: "1×4 Strip",
    subtitle: "1200 × 3600 px",
    dimensions: { width: 1200, height: 3600 },
    padding: { top: 68, right: 72, bottom: 56, left: 72 },
    slotCount: 4,
    // Four 4:3 frames (1056 x 792) with 36px gaps, leaving a 256px footer
    slots: [
      { index: 0, x: 72, y: 68, width: 1056, height: 792, radius: 6 },
      { index: 1, x: 72, y: 896, width: 1056, height: 792, radius: 6 },
      { index: 2, x: 72, y: 1724, width: 1056, height: 792, radius: 6 },
      { index: 3, x: 72, y: 2552, width: 1056, height: 792, radius: 6 },
    ],
    footer: {
      x: 72,
      y: 3344,
      width: 1056,
      height: 256,
      alignment: "space-between",
      showDateStamp: true,
      showFrameCount: true,
    },
    defaultCaption: "BIDIKIN",
  },
  "grid-2x2": {
    id: "grid-2x2",
    name: "2×2 Postcard",
    subtitle: "1800 × 2400 px",
    dimensions: { width: 1800, height: 2400 },
    padding: { top: 84, right: 84, bottom: 56, left: 84 },
    slotCount: 4,
    // Four 4:5 frames (792 x 990) in a 2x2 grid with 48px gutters, 288px footer
    slots: [
      { index: 0, x: 84, y: 84, width: 792, height: 990, radius: 6 },
      { index: 1, x: 924, y: 84, width: 792, height: 990, radius: 6 },
      { index: 2, x: 84, y: 1122, width: 792, height: 990, radius: 6 },
      { index: 3, x: 924, y: 1122, width: 792, height: 990, radius: 6 },
    ],
    footer: {
      x: 84,
      y: 2112,
      width: 1632,
      height: 288,
      alignment: "space-between",
      showDateStamp: true,
      showFrameCount: true,
    },
    defaultCaption: "BIDIKIN",
  },
  polaroid: {
    id: "polaroid",
    name: "Polaroid",
    subtitle: "1200 × 1500 px",
    dimensions: { width: 1200, height: 1500 },
    padding: { top: 80, right: 80, bottom: 80, left: 80 },
    slotCount: 1,
    // Single 1040 x 1040 window centered near the top with 380px instant-film chin
    slots: [{ index: 0, x: 80, y: 80, width: 1040, height: 1040, radius: 6 }],
    footer: {
      x: 80,
      y: 1120,
      width: 1040,
      height: 380,
      alignment: "space-between",
      showDateStamp: true,
      showFrameCount: false,
    },
    defaultCaption: "BIDIKIN",
  },
};

const templateRegistry = new Map<string, PhotoboothTemplate>(
  Object.entries(BASE_TEMPLATES)
);

export const DEFAULT_TEMPLATE_ID: TemplateId = "strip-4";

/**
 * Registers or overrides a photobooth template configuration at runtime
 * so custom event layouts can be loaded dynamically in future phases.
 */
export function registerTemplate(template: PhotoboothTemplate): void {
  templateRegistry.set(template.id, template);
}

export function getTemplate(id: TemplateId): PhotoboothTemplate {
  return templateRegistry.get(id) ?? BASE_TEMPLATES["strip-4"];
}

export function listTemplates(): PhotoboothTemplate[] {
  return Array.from(templateRegistry.values());
}
