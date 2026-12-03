export type TemplateId = "strip-4" | "grid-2x2" | (string & {});

export type FrameColorId =
  | "warm-paper"
  | "classic-white"
  | "charcoal-black"
  | "sage"
  | "soft-butter";

export type FilterId =
  | "original"
  | "warm-analog"
  | "soft-film"
  | "high-contrast-bw"
  | "cool-studio";

export interface SlotConfig {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
}

export interface FooterConfig {
  x: number;
  y: number;
  width: number;
  height: number;
  alignment: "left" | "center" | "space-between";
  showDateStamp: boolean;
  showFrameCount?: boolean;
}

export interface PhotoboothTemplate {
  id: TemplateId;
  name: string;
  subtitle: string;
  dimensions: {
    width: number;
    height: number;
  };
  padding: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  slotCount: number;
  slots: SlotConfig[];
  footer: FooterConfig;
  defaultCaption: string;
}

export interface FrameTheme {
  id: FrameColorId;
  label: string;
  background: string;
  textColor: string;
  mutedTextColor: string;
  borderColor: string;
  slotPlaceholderBg: string;
  swatchHex: string;
}

export interface FilterAdjustments {
  brightness: number; // multiplier, 1 = neutral
  contrast: number; // multiplier, 1 = neutral
  saturation: number; // multiplier, 1 = neutral
  sepia: number; // 0..1
  grayscale: number; // 0..1
  warmth: number; // -1..1 (positive warms R/B balance)
  fade: number; // 0..32 lifts black floor for soft film look
}

export interface FilterPreset {
  id: FilterId;
  label: string;
  shortLabel: string;
  description: string;
  cssFilter: string;
  adjustments: FilterAdjustments;
}

export interface CapturedPhoto {
  slotIndex: number;
  source: HTMLCanvasElement;
  thumbnailUrl: string;
  width: number;
  height: number;
  mirrored: boolean;
  capturedAt: number;
}

export interface StripRenderOptions {
  template: PhotoboothTemplate;
  photos: Array<CapturedPhoto | null>;
  frameColor: FrameColorId;
  filter: FilterId;
  filmGrain: boolean;
  caption: string;
  timestamp: Date;
  showDateStamp?: boolean;
  scale?: number;
}
