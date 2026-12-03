import type { FilterId, FilterPreset } from "./types";

export const FILTER_PRESETS: Record<FilterId, FilterPreset> = {
  original: {
    id: "original",
    label: "Original",
    shortLabel: "ORIG",
    description: "True-to-sensor neutral color",
    cssFilter: "none",
    adjustments: {
      brightness: 1,
      contrast: 1,
      saturation: 1,
      sepia: 0,
      grayscale: 0,
      warmth: 0,
      fade: 0,
    },
  },
  "warm-analog": {
    id: "warm-analog",
    label: "Warm Analog",
    shortLabel: "WARM",
    description: "Golden highlights and rich midtones",
    cssFilter: "sepia(0.16) saturate(1.12) contrast(1.06) brightness(1.02)",
    adjustments: {
      brightness: 1.02,
      contrast: 1.06,
      saturation: 1.12,
      sepia: 0.16,
      grayscale: 0,
      warmth: 0.05,
      fade: 4,
    },
  },
  "soft-film": {
    id: "soft-film",
    label: "Soft Film",
    shortLabel: "SOFT",
    description: "Lifted shadows with gentle color fade",
    cssFilter: "contrast(0.92) brightness(1.05) saturate(0.88) sepia(0.08)",
    adjustments: {
      brightness: 1.04,
      contrast: 0.92,
      saturation: 0.88,
      sepia: 0.08,
      grayscale: 0,
      warmth: 0.02,
      fade: 14,
    },
  },
  "high-contrast-bw": {
    id: "high-contrast-bw",
    label: "High-Contrast B&W",
    shortLabel: "B&W",
    description: "Crisp silver-gelatin monochrome",
    cssFilter: "grayscale(1) contrast(1.26) brightness(1.02)",
    adjustments: {
      brightness: 1.02,
      contrast: 1.26,
      saturation: 1,
      sepia: 0,
      grayscale: 1,
      warmth: 0,
      fade: 2,
    },
  },
  "cool-studio": {
    id: "cool-studio",
    label: "Cool Studio",
    shortLabel: "COOL",
    description: "Clean daylight balance with crisp contrast",
    cssFilter: "saturate(0.94) contrast(1.08) brightness(1.02) hue-rotate(-6deg)",
    adjustments: {
      brightness: 1.02,
      contrast: 1.08,
      saturation: 0.94,
      sepia: 0,
      grayscale: 0,
      warmth: -0.07,
      fade: 0,
    },
  },
};

export const FILTER_PRESET_LIST: FilterPreset[] = [
  FILTER_PRESETS.original,
  FILTER_PRESETS["warm-analog"],
  FILTER_PRESETS["soft-film"],
  FILTER_PRESETS["high-contrast-bw"],
  FILTER_PRESETS["cool-studio"],
];

export function getFilterPreset(id: FilterId): FilterPreset {
  return FILTER_PRESETS[id] ?? FILTER_PRESETS.original;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return value;
}

/**
 * Deterministic pixel-level color pipeline so exported strips match across
 * all browsers (including mobile Safari where CanvasRenderingContext2D.filter
 * may be unsupported or inconsistent).
 */
export function applyFilterToImageData(
  imageData: ImageData,
  filterId: FilterId
): ImageData {
  if (filterId === "original") {
    return imageData;
  }

  const { adjustments } = getFilterPreset(filterId);
  const { brightness, contrast, saturation, sepia, grayscale, warmth, fade } =
    adjustments;

  const data = imageData.data;
  const contrastFactor = contrast;
  const fadeScale = fade > 0 ? (255 - fade) / 255 : 1;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    // 1. Brightness
    if (brightness !== 1) {
      r *= brightness;
      g *= brightness;
      b *= brightness;
    }

    // 2. Subtle temperature shift (warmth > 0 warms highlights, < 0 cools)
    if (warmth !== 0) {
      r *= 1 + warmth * 0.45;
      g *= 1 + warmth * 0.08;
      b *= 1 - warmth * 0.45;
    }

    // 3. Saturation (Rec.709 luma)
    if (saturation !== 1) {
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = luma + (r - luma) * saturation;
      g = luma + (g - luma) * saturation;
      b = luma + (b - luma) * saturation;
    }

    // 4. Sepia blend
    if (sepia > 0) {
      const sr = r * 0.393 + g * 0.769 + b * 0.189;
      const sg = r * 0.349 + g * 0.686 + b * 0.168;
      const sb = r * 0.272 + g * 0.534 + b * 0.131;
      r = r * (1 - sepia) + sr * sepia;
      g = g * (1 - sepia) + sg * sepia;
      b = b * (1 - sepia) + sb * sepia;
    }

    // 5. Grayscale blend
    if (grayscale > 0) {
      const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = r * (1 - grayscale) + gray * grayscale;
      g = g * (1 - grayscale) + gray * grayscale;
      b = b * (1 - grayscale) + gray * grayscale;
    }

    // 6. Contrast around midpoint
    if (contrastFactor !== 1) {
      r = (r - 128) * contrastFactor + 128;
      g = (g - 128) * contrastFactor + 128;
      b = (b - 128) * contrastFactor + 128;
    }

    // 7. Analog shadow lift (fade)
    if (fade > 0) {
      r = fade + r * fadeScale;
      g = fade + g * fadeScale;
      b = fade + b * fadeScale;
    }

    data[i] = clampByte(r);
    data[i + 1] = clampByte(g);
    data[i + 2] = clampByte(b);
  }

  return imageData;
}
