export type TemplateId =
  | "strip-3"
  | "strip-4"
  | "grid-2x2"
  | "polaroid"
  | (string & {});

export type CaptureModeId = TemplateId | "boomerang" | "cinemagraph";

export type StudioStage =
  | "landing"
  | "booth"
  | "studio"
  | "boomerang"
  | "cinemagraph"
  | "gallery";

export type FrameThemeKind = "solid" | "graphic" | "overlay";

export type FrameColorId =
  | "warm-paper"
  | "classic-white"
  | "charcoal-black"
  | "sage"
  | "soft-butter";

export type GraphicDesignId =
  | "film-35mm"
  | "editorial-grid"
  | "thermal-receipt"
  | "gingham-soft";

export type OverlayThemeId = "custom-upload" | (string & {});

export type FrameThemeId = FrameColorId | GraphicDesignId | OverlayThemeId;

export type FilterId =
  | "original"
  | "warm-analog"
  | "soft-film"
  | "high-contrast-bw"
  | "cool-studio";

export type BoomerangBorderStyle =
  | "paper-white"
  | "charcoal-black"
  | "borderless";

export type CinemagraphLoopMode = "ping-pong" | "forward";

export type CinemagraphBorderStyle =
  | "borderless"
  | "warm-paper"
  | "charcoal";

export interface CameraSettings {
  countdownSeconds: 3 | 5;
  defaultFacingMode: "user" | "environment";
  mirrorSelfie: boolean;
  showGrid: boolean;
  soundEnabled: boolean;
  virtualFlash: boolean;
  autoSaveRaw: boolean;
  darkroomMode: boolean;
  reduceMotion: boolean;
  voiceCountdown: boolean;
  hapticFeedback: boolean;
}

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
  id: FrameThemeId;
  kind: FrameThemeKind;
  label: string;
  description?: string;
  background: string;
  textColor: string;
  mutedTextColor: string;
  borderColor: string;
  slotPlaceholderBg: string;
  swatchHex: string;
  accentColor?: string;
  slotMatColor?: string;
  /** Built-in static overlay PNG paths under /frames/, mapped by template ID */
  overlayByLayout?: Partial<Record<TemplateId, string>>;
  defaultHideTypography?: boolean;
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
  flipped?: boolean;
  motionFrames?: string[];
  capturedAt: number;
}

export interface CandidPhoto {
  id: string;
  slotIndex: number;
  dataUrl: string;
  width: number;
  height: number;
  mirrored: boolean;
  capturedAt: number;
}

export interface BoomerangFrame {
  index: number;
  canvas: HTMLCanvasElement;
  thumbnailUrl: string;
  width: number;
  height: number;
  capturedAt: number;
}

export type CinemagraphFrame = BoomerangFrame;

export type GalleryLayoutId =
  | "strip-3"
  | "strip-4"
  | "grid-2x2"
  | "polaroid"
  | "boomerang"
  | "cinemagraph";

export interface GalleryItem {
  id: string;
  createdAt: string;
  layoutId: GalleryLayoutId;
  mimeType: "image/png" | "image/gif";
  caption: string;
  themeId: string;
  dataUrl: string;
  thumbnailDataUrl: string;
  width?: number;
  height?: number;
}

export type OverlayLoadStatus = "idle" | "loading" | "loaded" | "error";

export interface StripRenderOptions {
  template: PhotoboothTemplate;
  photos: Array<CapturedPhoto | null>;
  frameTheme?: FrameThemeId;
  /** @deprecated Prefer frameTheme */
  frameColor?: FrameThemeId;
  filter: FilterId;
  filmGrain: boolean;
  caption: string;
  timestamp: Date;
  showDateStamp?: boolean;
  hideTypography?: boolean;
  customOverlayUrl?: string | null;
  onOverlayLoaded?: () => void;
  onOverlayStatusChange?: (status: OverlayLoadStatus) => void;
  scale?: number;
}
