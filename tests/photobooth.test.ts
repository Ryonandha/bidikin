import assert from "node:assert/strict";
import test from "node:test";
import {
  applyFilterToImageData,
  FILTER_PRESET_LIST,
} from "../src/lib/photobooth/filters";
import {
  captureVideoFrame,
  computeCoverCrop,
  drawImageCover,
  formatStripTimestamp,
  generateSlotGuideCanvas,
  loadPhotoFromFile,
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
  buildDefaultFilename,
  buildSlotGuideFilename,
  createNotConfiguredShareProvider,
  exportStrip,
  type ShareProvider,
} from "../src/lib/photobooth/export-service";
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

test("templates define valid strip-3, strip-4, and grid-2x2 layouts plus dynamic registration", () => {
  const strip3 = getTemplate("strip-3");
  assert.deepEqual(strip3.dimensions, { width: 1200, height: 2800 });
  assert.equal(strip3.slots.length, 3);

  const strip4 = getTemplate("strip-4");
  assert.deepEqual(strip4.dimensions, { width: 1200, height: 3600 });
  assert.equal(strip4.slots.length, 4);

  const grid = getTemplate("grid-2x2");
  assert.deepEqual(grid.dimensions, { width: 1800, height: 2400 });
  assert.equal(grid.slots.length, 4);

  for (const tpl of [strip3, strip4, grid]) {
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

    for (const tpl of [strip3, strip4, grid2x2]) {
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
          const expectedItem = `ITEM: ${String(tpl.slotCount).padStart(2, "0")} FRAMES`;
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
    buildAnimatedGifFilename("strip-4", sampleDate),
    "bidikin-strip-20261203-0249.gif"
  );
  assert.equal(
    buildSlotGuideFilename("strip-3"),
    "bidikin-strip-3-slot-guide.png"
  );
  assert.equal(
    buildSlotGuideFilename("strip-4"),
    "bidikin-strip-slot-guide.png"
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

test("encodeAnimatedGif produces valid GIF89a header, Netscape loop block, and trailer", () => {
  assert.throws(() => encodeAnimatedGif([]), /At least one frame/);

  const w = 16;
  const h = 16;
  const frameA = new Uint8ClampedArray(w * h * 4);
  const frameB = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h * 4; i += 4) {
    frameA[i] = 247;
    frameA[i + 1] = 246;
    frameA[i + 2] = 242;
    frameA[i + 3] = 255;

    frameB[i] = 217;
    frameB[i + 1] = 72;
    frameB[i + 2] = 38;
    frameB[i + 3] = 255;
  }

  const bytes = encodeAnimatedGif([
    { width: w, height: h, rgba: frameA, delayCs: 50 },
    { width: w, height: h, rgba: frameB, delayCs: 120 },
  ]);

  const header = String.fromCharCode(...bytes.slice(0, 6));
  assert.equal(header, "GIF89a");
  assert.equal(bytes[bytes.length - 1], 0x3b);
  assert.ok(Buffer.from(bytes).includes("NETSCAPE2.0"));
});

test("loadPhotoFromFile rejects non-image uploads cleanly", async () => {
  const textFile = new File(["hello"], "notes.txt", { type: "text/plain" });
  await assert.rejects(
    () => loadPhotoFromFile(textFile, 0),
    /not a supported image file/
  );
});


