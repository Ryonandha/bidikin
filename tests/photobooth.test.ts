import assert from "node:assert/strict";
import test from "node:test";
import {
  applyFilterToImageData,
  FILTER_PRESET_LIST,
} from "../src/lib/photobooth/filters";
import {
  canAnimateStripGif,
  captureVideoFrame,
  computeCoverCrop,
  drawImageCover,
  formatStripTimestamp,
  generateSlotGuideCanvas,
  getGifRenderBaseOptions,
  loadPhotoFromFile,
  planStripGifSequence,
  renderPhotostrip,
} from "../src/lib/photobooth/canvas-engine";
import { encodeAnimatedGif } from "../src/lib/photobooth/gif-encoder";
import {
  FRAME_THEME_LIST,
  getFrameTheme,
  getTemplate,
  GRAPHIC_THEME_LIST,
  listOverlayThemes,
  listTemplates,
  registerFrameTheme,
  registerTemplate,
  resolveThemeOverlayUrl,
  SOLID_THEME_LIST,
} from "../src/lib/photobooth/templates";
import {
  buildAnimatedGifFilename,
  buildBoomerangGifFilename,
  buildCinemagraphFilename,
  buildDefaultFilename,
  buildSlotGuideFilename,
  createNotConfiguredShareProvider,
  exportStrip,
  type ShareProvider,
} from "../src/lib/photobooth/export-service";
import { buildPingPongSequence } from "../src/lib/photobooth/boomerang";
import {
  buildCinemagraphSequence,
  CINEMAGRAPH_FORWARD_DELAY_CS,
  CINEMAGRAPH_PING_PONG_DELAY_CS,
  hasPaintedMask,
} from "../src/lib/photobooth/cinemagraph";
import {
  buildGalleryBackupFilename,
  formatRelativeTimeId,
  getGalleryLayoutBadge,
  mergeGalleryItems,
  parseGalleryBackup,
  serializeGalleryBackup,
} from "../src/lib/photobooth/gallery-store";
import {
  DEFAULT_CAMERA_SETTINGS,
  sanitizeCameraSettings,
} from "../src/lib/photobooth/settings-config";
import type { CapturedPhoto, GalleryItem } from "../src/lib/photobooth/types";
import {
  createEmptyPhotoBuffer,
  getPhotosForTemplate,
  setPhotoInBuffer,
  swapPhotosInBuffer,
  togglePhotoFlipInBuffer,
} from "../src/lib/photobooth/session-buffer";
import { stopMediaStream } from "../src/hooks/useCamera";

test("computeCoverCrop handles landscape webcam into 4:3 strip slot without stretching", () => {
  const crop = computeCoverCrop(1920, 1080, 1056, 792);
  assert.equal(crop.sHeight, 1080);
  assert.equal(crop.sWidth, 1440);
  assert.equal(crop.sx, 240);
  assert.equal(crop.sy, 0);
});

test("computeCoverCrop handles portrait mobile camera into 4:3 strip slot without stretching", () => {
  const crop = computeCoverCrop(1080, 1920, 1056, 792);
  assert.equal(crop.sWidth, 1080);
  assert.equal(crop.sHeight, 810);
  assert.equal(crop.sx, 0);
  assert.equal(crop.sy, 555);
});

test("computeCoverCrop handles 16:9 camera into 4:5 postcard slot without stretching", () => {
  const crop = computeCoverCrop(1280, 720, 792, 990);
  assert.equal(crop.sHeight, 720);
  assert.equal(crop.sWidth, 576);
  assert.equal(crop.sx, 352);
  assert.equal(crop.sy, 0);
});

test("computeCoverCrop safely guards zero or negative dimensions", () => {
  assert.deepEqual(computeCoverCrop(0, 720, 400, 300), {
    sx: 0,
    sy: 0,
    sWidth: 0,
    sHeight: 0,
  });
  assert.deepEqual(computeCoverCrop(1280, 720, 0, 300), {
    sx: 0,
    sy: 0,
    sWidth: 0,
    sHeight: 0,
  });
});

test("drawImageCover passes exact center-crop arguments to CanvasRenderingContext2D.drawImage", () => {
  const calls: unknown[][] = [];
  const mockCtx = {
    drawImage: (...args: unknown[]) => {
      calls.push(args);
    },
  } as unknown as CanvasRenderingContext2D;

  const mockCanvas = { width: 1920, height: 1080 } as unknown as HTMLCanvasElement;
  drawImageCover(mockCtx, mockCanvas, 72, 68, 1056, 792);

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [mockCanvas, 240, 0, 1440, 1080, 72, 68, 1056, 792]);
});

test("captureVideoFrame preserves mirror consistency between preview and captured canvas", () => {
  const origDocument = globalThis.document;
  const opsByCanvas: Array<{ width: number; height: number; ops: string[] }> = [];

  globalThis.document = {
    createElement: () => {
      const record = { width: 0, height: 0, ops: [] as string[] };
      opsByCanvas.push(record);
      return {
        set width(val: number) {
          record.width = val;
        },
        get width() {
          return record.width;
        },
        set height(val: number) {
          record.height = val;
        },
        get height() {
          return record.height;
        },
        getContext: () => ({
          save: () => record.ops.push("save"),
          translate: (x: number, y: number) => record.ops.push(`translate(${x},${y})`),
          scale: (x: number, y: number) => record.ops.push(`scale(${x},${y})`),
          drawImage: () => record.ops.push("drawImage"),
          restore: () => record.ops.push("restore"),
        }),
        toDataURL: () => "data:image/jpeg;base64,stub",
      };
    },
  } as unknown as Document;

  try {
    const fakeVideo = { videoWidth: 1280, videoHeight: 720 } as unknown as HTMLVideoElement;

    const mirrored = captureVideoFrame(fakeVideo, { slotIndex: 0, mirrored: true });
    assert.equal(mirrored.mirrored, true);
    assert.equal(mirrored.width, 1280);
    assert.equal(mirrored.height, 720);
    assert.deepEqual(opsByCanvas[0].ops, [
      "save",
      "translate(1280,0)",
      "scale(-1,1)",
      "drawImage",
      "restore",
    ]);

    opsByCanvas.length = 0;
    const unmirrored = captureVideoFrame(fakeVideo, { slotIndex: 1, mirrored: false });
    assert.equal(unmirrored.mirrored, false);
    assert.deepEqual(opsByCanvas[0].ops, ["save", "drawImage", "restore"]);
  } finally {
    globalThis.document = origDocument;
  }
});

test("templates define valid strip-3, strip-4, grid-2x2, and polaroid layouts plus dynamic registration", () => {
  const strip3 = getTemplate("strip-3");
  assert.deepEqual(strip3.dimensions, { width: 1200, height: 2800 });
  assert.equal(strip3.slots.length, 3);

  const strip4 = getTemplate("strip-4");
  assert.deepEqual(strip4.dimensions, { width: 1200, height: 3600 });
  assert.equal(strip4.slots.length, 4);

  const grid = getTemplate("grid-2x2");
  assert.deepEqual(grid.dimensions, { width: 1800, height: 2400 });
  assert.equal(grid.slots.length, 4);

  const polaroid = getTemplate("polaroid");
  assert.deepEqual(polaroid.dimensions, { width: 1200, height: 1500 });
  assert.equal(polaroid.slotCount, 1);
  assert.equal(polaroid.slots.length, 1);
  assert.deepEqual(polaroid.slots[0], {
    index: 0,
    x: 80,
    y: 80,
    width: 1040,
    height: 1040,
    radius: 6,
  });

  for (const tpl of [strip3, strip4, grid, polaroid]) {
    for (const slot of tpl.slots) {
      assert.ok(slot.x >= 0 && slot.y >= 0);
      assert.ok(slot.x + slot.width <= tpl.dimensions.width);
      assert.ok(slot.y + slot.height <= tpl.dimensions.height);
    }
    assert.ok(tpl.footer.y + tpl.footer.height <= tpl.dimensions.height);
  }

  registerTemplate({
    ...strip4,
    id: "custom-event",
    name: "Custom Event Strip",
  });
  assert.equal(getTemplate("custom-event").name, "Custom Event Strip");
  assert.ok(listTemplates().some((t) => t.id === "custom-event"));
});

test("frame themes support solid colors, 4 built-in graphic designs, and layout-mapped overlays", () => {
  assert.equal(SOLID_THEME_LIST.length, 5);
  assert.ok(SOLID_THEME_LIST.every((t) => t.kind === "solid"));

  assert.deepEqual(
    GRAPHIC_THEME_LIST.map((t) => t.id),
    ["film-35mm", "editorial-grid", "thermal-receipt", "gingham-soft"]
  );
  assert.ok(GRAPHIC_THEME_LIST.every((t) => t.kind === "graphic"));

  assert.equal(FRAME_THEME_LIST.length, 9);
  assert.equal(getFrameTheme("charcoal-black").textColor, "#F7F6F2");
  assert.equal(getFrameTheme("film-35mm").accentColor, "#E89B3C");
  assert.equal(getFrameTheme("gingham-soft").slotMatColor, "#FFFFFF");

  registerFrameTheme({
    id: "event-overlay-test",
    kind: "overlay",
    label: "Event Overlay",
    background: "#FFFFFF",
    textColor: "#18181B",
    mutedTextColor: "#6B6860",
    borderColor: "#E5E2DC",
    slotPlaceholderBg: "#F4F4F5",
    swatchHex: "#FFFFFF",
    overlayByLayout: {
      "strip-4": "/frames/event-strip.png",
      "grid-2x2": "/frames/event-postcard.png",
    },
  });

  const registered = getFrameTheme("event-overlay-test");
  assert.equal(registered.kind, "overlay");
  assert.ok(listOverlayThemes().some((t) => t.id === "event-overlay-test"));
  assert.equal(
    resolveThemeOverlayUrl(registered, "strip-4"),
    "/frames/event-strip.png"
  );
  assert.equal(
    resolveThemeOverlayUrl(registered, "grid-2x2"),
    "/frames/event-postcard.png"
  );
  assert.equal(
    resolveThemeOverlayUrl(
      getFrameTheme("custom-upload"),
      "strip-4",
      "blob:custom-frame"
    ),
    "blob:custom-frame"
  );
});

test("templates use BIDIKIN default caption across layouts", () => {
  assert.equal(getTemplate("strip-3").defaultCaption, "BIDIKIN");
  assert.equal(getTemplate("strip-4").defaultCaption, "BIDIKIN");
  assert.equal(getTemplate("grid-2x2").defaultCaption, "BIDIKIN");
  assert.equal(getTemplate("polaroid").defaultCaption, "BIDIKIN");
});

test("filter presets apply deterministic pixel transforms", () => {
  assert.deepEqual(
    FILTER_PRESET_LIST.map((f) => f.id),
    ["original", "warm-analog", "soft-film", "high-contrast-bw", "cool-studio"]
  );

  const makeImageData = () =>
    ({
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([120, 80, 40, 255, 10, 10, 10, 255]),
    }) as unknown as ImageData;

  const orig = makeImageData();
  applyFilterToImageData(orig, "original");
  assert.deepEqual(Array.from(orig.data), [120, 80, 40, 255, 10, 10, 10, 255]);

  const bw = makeImageData();
  applyFilterToImageData(bw, "high-contrast-bw");
  assert.equal(bw.data[0], bw.data[1]);
  assert.equal(bw.data[1], bw.data[2]);

  const soft = makeImageData();
  applyFilterToImageData(soft, "soft-film");
  // Lifted black floor should push near-black (10,10,10) noticeably upward
  assert.ok(soft.data[4] > 10);
});

test("renderPhotostrip renders graphic designs, honors hideTypography, and generates transparent slot guides", () => {
  const origDocument = globalThis.document;
  const textCalls: string[] = [];
  const createMockCtx = () => ({
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    closePath: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    fill: () => {},
    stroke: () => {},
    clip: () => {},
    setLineDash: () => {},
    drawImage: () => {},
    createPattern: () => null,
    createImageData: (w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: () => {},
    fillText: (txt: string) => {
      textCalls.push(txt);
    },
  });

  const makeMockCanvas = () =>
    ({
      width: 0,
      height: 0,
      getContext: () => createMockCtx(),
    }) as unknown as HTMLCanvasElement;

  globalThis.document = {
    createElement: () => makeMockCanvas(),
  } as unknown as Document;

  try {
    const strip3 = getTemplate("strip-3");
    const strip4 = getTemplate("strip-4");
    const grid2x2 = getTemplate("grid-2x2");
    const polaroid = getTemplate("polaroid");

    for (const tpl of [strip3, strip4, grid2x2, polaroid]) {
      for (const theme of GRAPHIC_THEME_LIST) {
        textCalls.length = 0;
        const target = makeMockCanvas();
        renderPhotostrip(target, {
          template: tpl,
          photos: Array.from({ length: tpl.slotCount }, () => null),
          frameTheme: theme.id,
          filter: "original",
          filmGrain: false,
          caption: "TOKYO NIGHT",
          timestamp: new Date(2026, 11, 3, 12, 6),
          showDateStamp: true,
        });
        assert.equal(target.width, tpl.dimensions.width);
        assert.equal(target.height, tpl.dimensions.height);
        assert.ok(textCalls.includes("TOKYO NIGHT"));
        if (theme.id === "thermal-receipt") {
          const expectedItem =
            tpl.slotCount === 1
              ? "ITEM: 01 FRAME"
              : `ITEM: ${String(tpl.slotCount).padStart(2, "0")} FRAMES`;
          assert.ok(
            textCalls.some((t) => t.includes(expectedItem)),
            `Expected thermal item text ${expectedItem}`
          );
        }
      }
    }

    // Verify hideTypography suppresses footer caption/date stamp on overlays
    textCalls.length = 0;
    const overlayCanvas = makeMockCanvas();
    renderPhotostrip(overlayCanvas, {
      template: strip4,
      photos: [null, null, null, null],
      frameTheme: "custom-upload",
      filter: "original",
      filmGrain: false,
      caption: "HIDDEN CAPTION",
      timestamp: new Date(2026, 11, 3, 12, 6),
      showDateStamp: true,
      hideTypography: true,
    });
    assert.ok(!textCalls.includes("HIDDEN CAPTION"));

    // Verify transparent slot guide dimensions and slot callouts
    textCalls.length = 0;
    const guide = generateSlotGuideCanvas(grid2x2);
    assert.equal(guide.width, 1800);
    assert.equal(guide.height, 2400);
    assert.ok(textCalls.some((t) => t.includes("BIDIKIN SLOT GUIDE")));
    assert.ok(textCalls.includes("SLOT 01"));
    assert.ok(textCalls.includes("SLOT 04"));
  } finally {
    globalThis.document = origDocument;
  }
});

test("export service builds bidikin filenames, supports ShareProvider extension, and exposes typed Phase 2 stub", async () => {
  const sampleDate = new Date(2026, 11, 3, 2, 49, 5);
  assert.equal(formatStripTimestamp(sampleDate), "2026.12.03 · 02:49");
  assert.equal(
    buildDefaultFilename("strip-3", sampleDate),
    "bidikin-strip-3-20261203-0249.png"
  );
  assert.equal(
    buildDefaultFilename("strip-4", sampleDate),
    "bidikin-strip-20261203-0249.png"
  );
  assert.equal(
    buildDefaultFilename("grid-2x2", sampleDate),
    "bidikin-postcard-20261203-0249.png"
  );
  assert.equal(
    buildDefaultFilename("polaroid", sampleDate),
    "bidikin-polaroid-20261203-0249.png"
  );
  assert.equal(
    buildAnimatedGifFilename("strip-4", sampleDate),
    "bidikin-strip-20261203-0249.gif"
  );
  assert.equal(
    buildAnimatedGifFilename("polaroid", sampleDate),
    "bidikin-polaroid-20261203-0249.gif"
  );
  assert.equal(
    buildSlotGuideFilename("strip-3"),
    "bidikin-strip-3-slot-guide.png"
  );
  assert.equal(
    buildSlotGuideFilename("strip-4"),
    "bidikin-strip-slot-guide.png"
  );
  assert.equal(
    buildSlotGuideFilename("polaroid"),
    "bidikin-polaroid-slot-guide.png"
  );

  const stubProvider = createNotConfiguredShareProvider();
  await assert.rejects(
    () =>
      stubProvider.upload(new Blob(["png"], { type: "image/png" }), {
        templateId: "strip-4",
        frameTheme: "warm-paper",
        filter: "original",
        capturedAt: sampleDate.toISOString(),
        width: 1200,
        height: 3600,
      }),
    /Phase 1/
  );

  const mockBlob = new Blob(["fake-png"], { type: "image/png" });
  const mockCanvas = {
    width: 1200,
    height: 3600,
    toBlob: (cb: (b: Blob | null) => void) => cb(mockBlob),
  } as unknown as HTMLCanvasElement;

  let uploadedWidth = 0;
  const customShare: ShareProvider = {
    id: "mock-share",
    label: "Mock Share",
    async upload(_blob, meta) {
      uploadedWidth = meta.width;
      return { shareUrl: "https://example.test/strip/123" };
    },
  };

  const res = await exportStrip(mockCanvas, {
    templateId: "strip-4",
    download: false,
    shareProvider: customShare,
  });

  assert.equal(uploadedWidth, 1200);
  assert.equal(res.shareResult?.shareUrl, "https://example.test/strip/123");
});

test("stopMediaStream safely stops all tracks on cleanup even if one throws", () => {
  let stoppedA = 0;
  let stoppedB = 0;
  const mockStream = {
    getTracks: () => [
      {
        stop: () => {
          stoppedA += 1;
          throw new Error("track already stopped");
        },
      },
      {
        stop: () => {
          stoppedB += 1;
        },
      },
    ],
  } as unknown as MediaStream;

  stopMediaStream(null);
  stopMediaStream(mockStream);

  assert.equal(stoppedA, 1);
  assert.equal(stoppedB, 1);
});

test("encodeAnimatedGif samples all frames including middle frames for palette accuracy", () => {
  assert.throws(() => encodeAnimatedGif([]), /At least one frame/);

  const w = 16;
  const h = 16;
  const fillSolid = (r: number, g: number, b: number) => {
    const arr = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h * 4; i += 4) {
      arr[i] = r;
      arr[i + 1] = g;
      arr[i + 2] = b;
      arr[i + 3] = 255;
    }
    return arr;
  };

  // Frame 0 = vivid red, Frame 1 (middle!) = vivid green, Frame 2 = vivid blue
  const bytes = encodeAnimatedGif([
    { width: w, height: h, rgba: fillSolid(235, 30, 30), delayCs: 50 },
    { width: w, height: h, rgba: fillSolid(30, 220, 60), delayCs: 50 },
    { width: w, height: h, rgba: fillSolid(30, 60, 235), delayCs: 120 },
  ]);

  const header = String.fromCharCode(...bytes.slice(0, 6));
  assert.equal(header, "GIF89a");
  assert.equal(bytes[bytes.length - 1], 0x3b);
  assert.ok(Buffer.from(bytes).includes("NETSCAPE2.0"));

  // Global Color Table starts at byte 13 (256 * 3 bytes)
  const paletteEntries: Array<[number, number, number]> = [];
  for (let i = 0; i < 256; i++) {
    const offset = 13 + i * 3;
    paletteEntries.push([bytes[offset], bytes[offset + 1], bytes[offset + 2]]);
  }

  const hasCloseColor = (tr: number, tg: number, tb: number) =>
    paletteEntries.some(
      ([r, g, b]) =>
        Math.abs(r - tr) <= 12 &&
        Math.abs(g - tg) <= 12 &&
        Math.abs(b - tb) <= 12
    );

  assert.ok(hasCloseColor(235, 30, 30), "Expected red from frame 0 in palette");
  assert.ok(hasCloseColor(30, 220, 60), "Expected green from middle frame 1 in palette");
  assert.ok(hasCloseColor(30, 60, 235), "Expected blue from frame 2 in palette");
});

test("photo buffer preserves all 4 slots across layout switches (4 -> 3 -> 1 -> 4)", () => {
  const makeStubPhoto = (idx: number) => ({
    slotIndex: idx,
    source: { width: 800, height: 600 } as HTMLCanvasElement,
    thumbnailUrl: `data:image/jpeg;base64,slot${idx}`,
    width: 800,
    height: 600,
    mirrored: true,
    flipped: false,
    capturedAt: 1000 + idx,
  });

  let buffer = createEmptyPhotoBuffer();
  for (let i = 0; i < 4; i++) {
    buffer = setPhotoInBuffer(buffer, i, makeStubPhoto(i));
  }

  // Switch 4 -> 3 -> 1 -> 4
  const strip3Visible = getPhotosForTemplate(buffer, getTemplate("strip-3"));
  assert.equal(strip3Visible.length, 3);
  assert.equal(buffer[3]?.thumbnailUrl, "data:image/jpeg;base64,slot3");

  const polaroidVisible = getPhotosForTemplate(buffer, getTemplate("polaroid"));
  assert.equal(polaroidVisible.length, 1);
  assert.equal(buffer[1]?.thumbnailUrl, "data:image/jpeg;base64,slot1");
  assert.equal(buffer[2]?.thumbnailUrl, "data:image/jpeg;base64,slot2");
  assert.equal(buffer[3]?.thumbnailUrl, "data:image/jpeg;base64,slot3");

  const strip4Restored = getPhotosForTemplate(buffer, getTemplate("strip-4"));
  assert.equal(strip4Restored.length, 4);
  assert.equal(strip4Restored[3]?.thumbnailUrl, "data:image/jpeg;base64,slot3");

  // Swap and per-slot flip remain isolated
  buffer = togglePhotoFlipInBuffer(buffer, 1);
  assert.equal(buffer[1]?.flipped, true);
  assert.equal(buffer[0]?.flipped, false);

  buffer = swapPhotosInBuffer(buffer, 0, 2);
  assert.equal(buffer[0]?.thumbnailUrl, "data:image/jpeg;base64,slot2");
  assert.equal(buffer[2]?.thumbnailUrl, "data:image/jpeg;base64,slot0");
});

test("renderPhotostrip applies per-slot horizontal flip transform when photo.flipped is true", () => {
  const origDocument = globalThis.document;
  const scaleCallsByScratch: string[][] = [];

  const makeCtx = (ops: string[]) => ({
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    imageSmoothingQuality: "high",
    save: () => ops.push("save"),
    restore: () => ops.push("restore"),
    translate: (x: number, y: number) => ops.push(`translate(${x},${y})`),
    scale: (x: number, y: number) => ops.push(`scale(${x},${y})`),
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    closePath: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    fill: () => {},
    stroke: () => {},
    clip: () => {},
    setLineDash: () => {},
    drawImage: () => ops.push("drawImage"),
    createPattern: () => null,
    createImageData: (w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: () => {},
    fillText: () => {},
  });

  const makeMockCanvas = (track = false) => {
    const ops: string[] = [];
    if (track) scaleCallsByScratch.push(ops);
    return {
      width: 0,
      height: 0,
      getContext: () => makeCtx(ops),
    } as unknown as HTMLCanvasElement;
  };

  globalThis.document = {
    createElement: () => makeMockCanvas(true),
  } as unknown as Document;

  try {
    const target = makeMockCanvas(false);
    const stubSource = { width: 1200, height: 900 } as unknown as HTMLCanvasElement;

    renderPhotostrip(target, {
      template: getTemplate("polaroid"),
      photos: [
        {
          slotIndex: 0,
          source: stubSource,
          thumbnailUrl: "data:stub",
          width: 1200,
          height: 900,
          mirrored: true,
          flipped: true,
          capturedAt: 1,
        },
      ],
      frameTheme: "classic-white",
      filter: "original",
      filmGrain: false,
      caption: "BIDIKIN",
      timestamp: new Date(2026, 11, 3, 15, 0),
    });

    assert.ok(
      scaleCallsByScratch.some((ops) => ops.includes("scale(-1,1)")),
      "Expected scratch canvas context to apply horizontal scale(-1,1) for flipped slot"
    );
  } finally {
    globalThis.document = origDocument;
  }
});

test("loadPhotoFromFile rejects non-image uploads cleanly", async () => {
  const textFile = new File(["hello"], "notes.txt", { type: "text/plain" });
  await assert.rejects(
    () => loadPhotoFromFile(textFile, 0),
    /not a supported image file/
  );
});

test("buildPingPongSequence produces 10-frame ping-pong loop from 6 frames and formats boomerang filename", () => {
  assert.deepEqual(buildPingPongSequence([0, 1, 2, 3, 4, 5]), [
    0, 1, 2, 3, 4, 5, 4, 3, 2, 1,
  ]);
  assert.equal(buildPingPongSequence([0, 1, 2, 3, 4, 5]).length, 10);
  assert.deepEqual(buildPingPongSequence(["a", "b"]), ["a", "b"]);
  assert.deepEqual(buildPingPongSequence(["only"]), ["only"]);

  const sampleDate = new Date(2026, 11, 3, 15, 5);
  assert.equal(
    buildBoomerangGifFilename(sampleDate),
    "bidikin-boomerang-20261203-1505.gif"
  );
});

test("gallery backup serializes, validates, deduplicates on merge, and formats relative timestamps", () => {
  const sampleA: GalleryItem = {
    id: "mem-1",
    createdAt: "2026-12-03T08:00:00.000Z",
    layoutId: "strip-4",
    mimeType: "image/png",
    caption: "BIDIKIN",
    themeId: "warm-paper",
    dataUrl: "data:image/png;base64,AAAA",
    thumbnailDataUrl: "data:image/jpeg;base64,BBBB",
    width: 1200,
    height: 3600,
  };
  const sampleB: GalleryItem = {
    id: "mem-2",
    createdAt: "2026-12-03T09:00:00.000Z",
    layoutId: "boomerang",
    mimeType: "image/gif",
    caption: "BOOMERANG",
    themeId: "paper-white",
    dataUrl: "data:image/gif;base64,CCCC",
    thumbnailDataUrl: "data:image/gif;base64,CCCC",
    width: 540,
    height: 540,
  };

  assert.equal(
    buildGalleryBackupFilename(new Date(2026, 11, 3)),
    "bidikin-gallery-backup-20261203.json"
  );

  const json = serializeGalleryBackup([sampleA, sampleB]);
  const parsed = parseGalleryBackup(json);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.skippedInvalid, 0);

  // Merge incoming [sampleA (duplicate), sampleB (new)] into [sampleA]
  const merged = mergeGalleryItems([sampleA], [sampleA, sampleB]);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.skippedDuplicates, 1);
  assert.equal(merged.merged.length, 2);
  // Sorted newest first
  assert.equal(merged.merged[0].id, "mem-2");

  // Reject malformed or unsupported backup versions
  assert.throws(() => parseGalleryBackup("{bad"), /JSON yang valid/);
  assert.throws(
    () => parseGalleryBackup(JSON.stringify({ version: 99, items: [] })),
    /Versi backup tidak didukung/
  );

  // Corrupt entry skipped safely without crashing valid entries
  const mixed = parseGalleryBackup(
    JSON.stringify({
      version: 1,
      items: [sampleA, { id: "", bad: true }],
    })
  );
  assert.equal(mixed.items.length, 1);
  assert.equal(mixed.skippedInvalid, 1);

  const now = new Date("2026-12-03T09:05:00.000Z");
  assert.equal(formatRelativeTimeId("2026-12-03T09:04:40.000Z", now), "Barusan");
  assert.equal(
    formatRelativeTimeId("2026-12-03T09:00:00.000Z", now),
    "5 mnt lalu"
  );
});

test("camera settings defaults and sanitization handle Wave 2 fields and system reduced motion", () => {
  assert.deepEqual(DEFAULT_CAMERA_SETTINGS, {
    countdownSeconds: 3,
    defaultFacingMode: "user",
    mirrorSelfie: true,
    showGrid: false,
    soundEnabled: true,
    virtualFlash: false,
    autoSaveRaw: false,
    darkroomMode: false,
    reduceMotion: false,
    voiceCountdown: false,
    hapticFeedback: true,
  });

  // Syncs reduceMotion from OS preference when not stored
  const withOsReduced = sanitizeCameraSettings(null, true);
  assert.equal(withOsReduced.reduceMotion, true);
  assert.equal(withOsReduced.hapticFeedback, true);

  // Validates invalid fields cleanly while preserving valid overrides
  const sanitized = sanitizeCameraSettings(
    {
      countdownSeconds: 99,
      defaultFacingMode: "environment",
      autoSaveRaw: true,
      darkroomMode: true,
      reduceMotion: false,
      voiceCountdown: true,
      hapticFeedback: false,
    },
    true
  );

  assert.equal(sanitized.countdownSeconds, 3);
  assert.equal(sanitized.defaultFacingMode, "environment");
  assert.equal(sanitized.autoSaveRaw, true);
  assert.equal(sanitized.darkroomMode, true);
  assert.equal(sanitized.reduceMotion, false);
  assert.equal(sanitized.voiceCountdown, true);
  assert.equal(sanitized.hapticFeedback, false);
});

test("canAnimateStripGif and planStripGifSequence support Live Motion, mixed slots, static fallback, and grain suppression", () => {
  const makePhoto = (
    idx: number,
    motionFrames?: string[]
  ): CapturedPhoto => ({
    slotIndex: idx,
    source: { width: 800, height: 600 } as HTMLCanvasElement,
    thumbnailUrl: `data:image/jpeg;base64,thumb${idx}`,
    width: 800,
    height: 600,
    mirrored: true,
    flipped: idx === 1,
    motionFrames,
    capturedAt: 2000 + idx,
  });

  // Preserve motionFrames through swap and per-slot flip
  let buffer = createEmptyPhotoBuffer();
  buffer = setPhotoInBuffer(
    buffer,
    0,
    makePhoto(0, ["m0-0", "m0-1", "m0-2", "m0-3", "m0-4", "m0-final"])
  );
  buffer = setPhotoInBuffer(
    buffer,
    1,
    makePhoto(1, ["m1-0", "m1-1", "m1-2", "m1-3", "m1-4", "m1-final"])
  );
  buffer = togglePhotoFlipInBuffer(buffer, 0);
  assert.equal(buffer[0]?.flipped, true);
  assert.equal(buffer[0]?.motionFrames?.length, 6);

  buffer = swapPhotosInBuffer(buffer, 0, 1);
  assert.equal(buffer[0]?.motionFrames?.[0], "m1-0");
  assert.equal(buffer[1]?.motionFrames?.[0], "m0-0");

  // 1. Live Motion 4-strip with mixed slot (slot 2 uploaded static without motionFrames)
  const strip4 = getTemplate("strip-4");
  const livePhotos: Array<CapturedPhoto | null> = [
    makePhoto(0, ["a0", "a1", "a2", "a3", "a4", "a5"]),
    makePhoto(1, ["b0", "b1", "b2", "b3", "b4", "b5"]),
    makePhoto(2),
    makePhoto(3, ["d0", "d1", "d2", "d3", "d4", "d5"]),
  ];

  assert.equal(canAnimateStripGif(strip4, livePhotos), true);
  const livePlan = planStripGifSequence(strip4, livePhotos);
  assert.equal(livePlan.length, 6);
  // Every slot stays filled on every Live Motion frame (zero empty placeholders)
  for (const frame of livePlan) {
    assert.equal(
      frame.slots.every((s) => s.kind !== "empty"),
      true
    );
    // Static uploaded slot 2 stays cleanly at final pose without flashing blank
    assert.equal(frame.slots[2]?.kind, "final");
  }
  assert.equal(livePlan[0]?.delayCs, 16);
  assert.equal(livePlan[livePlan.length - 1]?.delayCs, 90);
  assert.equal(
    livePlan[livePlan.length - 1]?.slots.every((s) => s.kind === "final"),
    true
  );

  // 2. Polaroid: static upload cannot animate; webcam capture with motionFrames animates cleanly
  const polaroid = getTemplate("polaroid");
  const staticPolaroid = [makePhoto(0)];
  assert.equal(canAnimateStripGif(polaroid, staticPolaroid), false);
  assert.deepEqual(planStripGifSequence(polaroid, staticPolaroid), []);

  const livePolaroid = [makePhoto(0, ["p0", "p1", "p2", "p3", "p4", "p5"])];
  assert.equal(canAnimateStripGif(polaroid, livePolaroid), true);
  const polaroidPlan = planStripGifSequence(polaroid, livePolaroid);
  assert.equal(polaroidPlan.length, 6);
  assert.equal(
    polaroidPlan.every((step) => step.slots[0]?.kind !== "empty"),
    true
  );

  // 3. Static multi-slot upload fallback starts with Slot 0 filled (no all-empty frame)
  const staticStrip4 = [makePhoto(0), makePhoto(1), makePhoto(2), makePhoto(3)];
  assert.equal(canAnimateStripGif(strip4, staticStrip4), true);
  const staticPlan = planStripGifSequence(strip4, staticStrip4);
  assert.equal(staticPlan.length, 4);
  assert.equal(staticPlan[0]?.slots[0]?.kind, "final");
  assert.equal(staticPlan[0]?.slots[1]?.kind, "empty");

  // 4. GIF render options suppress filmGrain so quantization stays clean
  const gifRenderOpts = getGifRenderBaseOptions(
    {
      template: strip4,
      photos: livePhotos,
      frameTheme: "warm-paper",
      filter: "warm-analog",
      filmGrain: true,
      caption: "BIDIKIN",
      timestamp: new Date("2026-12-03T12:00:00Z"),
    },
    0.34
  );
  assert.equal(gifRenderOpts.filmGrain, false);
  assert.equal(gifRenderOpts.scale, 0.34);
});

test("buildCinemagraphSequence, hasPaintedMask, buildCinemagraphFilename, and gallery cinemagraph layout work cleanly", () => {
  // 1. Ping-pong sequence: [0..9, 8..1] (18 frames at 10cs)
  const pingPong = buildCinemagraphSequence(10, "ping-pong");
  assert.equal(pingPong.length, 18);
  assert.deepEqual(
    pingPong.map((s) => s.frameIndex),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5, 4, 3, 2, 1]
  );
  assert.equal(
    pingPong.every((s) => s.delayCs === CINEMAGRAPH_PING_PONG_DELAY_CS),
    true
  );

  // 2. Forward sequence: [0..9] (10 frames at 12cs)
  const forward = buildCinemagraphSequence(10, "forward");
  assert.equal(forward.length, 10);
  assert.deepEqual(
    forward.map((s) => s.frameIndex),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
  );
  assert.equal(
    forward.every((s) => s.delayCs === CINEMAGRAPH_FORWARD_DELAY_CS),
    true
  );
  assert.deepEqual(buildCinemagraphSequence(0, "ping-pong"), []);

  // 3. hasPaintedMask detects empty vs painted RGBA buffers
  const emptyRgba = new Uint8ClampedArray(4 * 10);
  assert.equal(hasPaintedMask(emptyRgba), false);

  const subtleNoiseRgba = new Uint8ClampedArray(4 * 10);
  subtleNoiseRgba[3] = 2; // Below default threshold 8
  assert.equal(hasPaintedMask(subtleNoiseRgba), false);

  const paintedRgba = new Uint8ClampedArray(4 * 10);
  paintedRgba[7] = 180; // Pixel 1 alpha >= 8
  assert.equal(hasPaintedMask(paintedRgba), true);

  // 4. Cinemagraph filename format
  const sampleDate = new Date(2026, 11, 3, 18, 30);
  const filename = buildCinemagraphFilename(sampleDate);
  assert.equal(filename, "bidikin-cinemagraph-20261203-1830.gif");
  assert.match(filename, /^bidikin-cinemagraph-.*\.gif$/);

  // 5. Gallery backup serializer & validator support 'cinemagraph' layout
  const cinemaItem: GalleryItem = {
    id: "cinema-1",
    createdAt: "2026-12-03T18:30:00.000Z",
    layoutId: "cinemagraph",
    mimeType: "image/gif",
    caption: "CINEMAGRAPH",
    themeId: "warm-paper:ping-pong",
    dataUrl: "data:image/gif;base64,R0lGODlh",
    thumbnailDataUrl: "data:image/gif;base64,R0lGODlh",
    width: 540,
    height: 540,
  };
  assert.equal(getGalleryLayoutBadge("cinemagraph"), "CINEMAGRAPH");

  const json = serializeGalleryBackup([cinemaItem], new Date("2026-12-03T18:31:00Z"));
  const parsed = parseGalleryBackup(json);
  assert.equal(parsed.skippedInvalid, 0);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0]?.layoutId, "cinemagraph");
  assert.equal(parsed.items[0]?.mimeType, "image/gif");
});





