export interface GifFrameInput {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  /** Delay in centiseconds (1/100 s), e.g., 55 = 550ms */
  delayCs: number;
}

interface ColorBox {
  colors: Array<{ r: number; g: number; b: number; count: number }>;
  rMin: number;
  rMax: number;
  gMin: number;
  gMax: number;
  bMin: number;
  bMax: number;
}

function createColorBox(
  colors: Array<{ r: number; g: number; b: number; count: number }>
): ColorBox {
  let rMin = 255;
  let rMax = 0;
  let gMin = 255;
  let gMax = 0;
  let bMin = 255;
  let bMax = 0;

  for (const c of colors) {
    if (c.r < rMin) rMin = c.r;
    if (c.r > rMax) rMax = c.r;
    if (c.g < gMin) gMin = c.g;
    if (c.g > gMax) gMax = c.g;
    if (c.b < bMin) bMin = c.b;
    if (c.b > bMax) bMax = c.b;
  }

  return { colors, rMin, rMax, gMin, gMax, bMin, bMax };
}

function buildMedianCutPalette(frames: GifFrameInput[]): Uint8Array {
  // Sample quantized 5-bit buckets across frames for fast, accurate skin & paper tones
  const histogram = new Map<number, number>();
  const lastFrame = frames[frames.length - 1];
  const sampleSources = frames.length > 1 ? [frames[0], lastFrame] : [lastFrame];

  for (const frame of sampleSources) {
    const data = frame.rgba;
    const totalPixels = frame.width * frame.height;
    const stride = Math.max(1, Math.floor(totalPixels / 25000));
    for (let p = 0; p < totalPixels; p += stride) {
      const idx = p * 4;
      const r5 = data[idx] >> 3;
      const g5 = data[idx + 1] >> 3;
      const b5 = data[idx + 2] >> 3;
      const key = (r5 << 10) | (g5 << 5) | b5;
      histogram.set(key, (histogram.get(key) ?? 0) + 1);
    }
  }

  const buckets: Array<{ r: number; g: number; b: number; count: number }> = [];
  for (const [key, count] of histogram.entries()) {
    buckets.push({
      r: ((key >> 10) & 31) * 8 + 4,
      g: ((key >> 5) & 31) * 8 + 4,
      b: (key & 31) * 8 + 4,
      count,
    });
  }

  const boxes: ColorBox[] = [
    createColorBox(
      buckets.length > 0 ? buckets : [{ r: 247, g: 246, b: 242, count: 1 }]
    ),
  ];

  while (boxes.length < 256) {
    let splitIdx = -1;
    let maxRange = -1;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (box.colors.length < 2) continue;
      const range = Math.max(
        box.rMax - box.rMin,
        box.gMax - box.gMin,
        box.bMax - box.bMin
      );
      if (range > maxRange) {
        maxRange = range;
        splitIdx = i;
      }
    }

    if (splitIdx === -1 || maxRange <= 0) break;

    const target = boxes.splice(splitIdx, 1)[0];
    const rRange = target.rMax - target.rMin;
    const gRange = target.gMax - target.gMin;
    const bRange = target.bMax - target.bMin;

    const channel: "r" | "g" | "b" =
      rRange >= gRange && rRange >= bRange
        ? "r"
        : gRange >= bRange
          ? "g"
          : "b";

    target.colors.sort((a, b) => a[channel] - b[channel]);
    const mid = Math.floor(target.colors.length / 2);
    boxes.push(createColorBox(target.colors.slice(0, mid)));
    boxes.push(createColorBox(target.colors.slice(mid)));
  }

  const palette = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const box = boxes[i];
    if (!box || box.colors.length === 0) continue;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let total = 0;
    for (const c of box.colors) {
      rSum += c.r * c.count;
      gSum += c.g * c.count;
      bSum += c.b * c.count;
      total += c.count;
    }
    palette[i * 3] = Math.round(rSum / total);
    palette[i * 3 + 1] = Math.round(gSum / total);
    palette[i * 3 + 2] = Math.round(bSum / total);
  }

  return palette;
}

function buildPaletteLookup(palette: Uint8Array): Uint8Array {
  // 5-bit RGB -> palette index lookup (32^3 = 32,768 entries)
  const lut = new Uint8Array(32 * 32 * 32);
  for (let r5 = 0; r5 < 32; r5++) {
    const r = r5 * 8 + 4;
    for (let g5 = 0; g5 < 32; g5++) {
      const g = g5 * 8 + 4;
      for (let b5 = 0; b5 < 32; b5++) {
        const b = b5 * 8 + 4;
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < 256; i++) {
          const dr = r - palette[i * 3];
          const dg = g - palette[i * 3 + 1];
          const db = b - palette[i * 3 + 2];
          const dist = dr * dr + dg * dg + db * db;
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
            if (dist === 0) break;
          }
        }
        lut[(r5 << 10) | (g5 << 5) | b5] = bestIdx;
      }
    }
  }
  return lut;
}

function quantizeFramePixels(
  rgba: Uint8ClampedArray,
  pixelCount: number,
  lut: Uint8Array
): Uint8Array {
  const indexed = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const off = i * 4;
    const key =
      ((rgba[off] >> 3) << 10) |
      ((rgba[off + 1] >> 3) << 5) |
      (rgba[off + 2] >> 3);
    indexed[i] = lut[key];
  }
  return indexed;
}

function lzwEncode(indices: Uint8Array, minCodeSize = 8): number[] {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const output: number[] = [];

  let bitBuffer = 0;
  let bitCount = 0;

  const writeBits = (code: number, width: number) => {
    bitBuffer |= code << bitCount;
    bitCount += width;
    while (bitCount >= 8) {
      output.push(bitBuffer & 0xff);
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let table = new Map<number, number>();

  const resetTable = () => {
    table = new Map<number, number>();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  writeBits(clearCode, codeSize);
  if (indices.length === 0) {
    writeBits(eoiCode, codeSize);
    if (bitCount > 0) output.push(bitBuffer & 0xff);
    return output;
  }

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const existing = table.get(key);

    if (existing !== undefined) {
      prefix = existing;
    } else {
      writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        table.set(key, nextCode);
        if (nextCode === 1 << codeSize && codeSize < 12) {
          codeSize += 1;
        }
        nextCode += 1;
      } else {
        writeBits(clearCode, codeSize);
        resetTable();
      }
      prefix = k;
    }
  }

  writeBits(prefix, codeSize);
  writeBits(eoiCode, codeSize);
  if (bitCount > 0) {
    output.push(bitBuffer & 0xff);
  }

  return output;
}

function pushSubBlocks(bytes: number[], payload: number[]): void {
  for (let offset = 0; offset < payload.length; offset += 255) {
    const chunk = payload.slice(offset, offset + 255);
    bytes.push(chunk.length);
    for (const b of chunk) bytes.push(b);
  }
  bytes.push(0x00); // Block terminator
}

function pushUint16LE(bytes: number[], value: number): void {
  bytes.push(value & 0xff, (value >> 8) & 0xff);
}

/**
 * Encodes RGBA frames into a standalone animated GIF89a byte array
 * with median-cut 256-color palette quantization and zero external dependencies.
 */
export function encodeAnimatedGif(
  frames: GifFrameInput[],
  options: { loopCount?: number } = {}
): Uint8Array {
  if (frames.length === 0) {
    throw new Error("At least one frame is required to encode an animated GIF.");
  }

  const { width, height } = frames[0];
  const palette = buildMedianCutPalette(frames);
  const lut = buildPaletteLookup(palette);
  const bytes: number[] = [];

  // 1. Header: GIF89a
  bytes.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61);

  // 2. Logical Screen Descriptor
  pushUint16LE(bytes, width);
  pushUint16LE(bytes, height);
  bytes.push(0xf7, 0x00, 0x00); // Global Color Table = 256 colors

  // 3. Global Color Table
  for (let i = 0; i < palette.length; i++) {
    bytes.push(palette[i]);
  }

  // 4. Netscape 2.0 Application Extension (0 = infinite loop)
  const loopCount = options.loopCount ?? 0;
  bytes.push(0x21, 0xff, 0x0b);
  for (const ch of "NETSCAPE2.0") {
    bytes.push(ch.charCodeAt(0));
  }
  bytes.push(0x03, 0x01);
  pushUint16LE(bytes, loopCount);
  bytes.push(0x00);

  // 5. Image Frames
  for (const frame of frames) {
    if (frame.width !== width || frame.height !== height) {
      throw new Error("All GIF frames must share identical dimensions.");
    }

    // Graphic Control Extension
    bytes.push(0x21, 0xf9, 0x04, 0x04);
    pushUint16LE(bytes, Math.max(2, Math.round(frame.delayCs)));
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    pushUint16LE(bytes, 0);
    pushUint16LE(bytes, 0);
    pushUint16LE(bytes, width);
    pushUint16LE(bytes, height);
    bytes.push(0x00);

    // LZW Compressed Image Data
    const minCodeSize = 8;
    bytes.push(minCodeSize);
    const indexed = quantizeFramePixels(frame.rgba, width * height, lut);
    const compressed = lzwEncode(indexed, minCodeSize);
    pushSubBlocks(bytes, compressed);
  }

  // 6. GIF Trailer
  bytes.push(0x3b);

  return new Uint8Array(bytes);
}
