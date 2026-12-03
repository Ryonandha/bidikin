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
} from "../src/lib/photobooth/canvas-engine";
import {
  FRAME_THEME_LIST,
  getFrameTheme,
  getTemplate,
  listTemplates,
  registerTemplate,
} from "../src/lib/photobooth/templates";
import {
  buildDefaultFilename,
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

test("templates define valid 1200x3600 strip-4 and 1800x2400 grid-2x2 layouts plus dynamic registration", () => {
  const strip4 = getTemplate("strip-4");
  assert.deepEqual(strip4.dimensions, { width: 1200, height: 3600 });
  assert.equal(strip4.slots.length, 4);

  const grid = getTemplate("grid-2x2");
  assert.deepEqual(grid.dimensions, { width: 1800, height: 2400 });
  assert.equal(grid.slots.length, 4);

  for (const tpl of [strip4, grid]) {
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

test("frame themes include all 5 analog paper options with readable contrast", () => {
  assert.equal(FRAME_THEME_LIST.length, 5);
  assert.equal(getFrameTheme("charcoal-black").textColor, "#F7F6F2");
  assert.equal(getFrameTheme("warm-paper").textColor, "#18181B");
  assert.equal(getFrameTheme("sage").label, "Sage");
  assert.equal(getFrameTheme("soft-butter").label, "Soft Butter");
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

test("export service builds filenames, supports ShareProvider extension, and exposes typed Phase 2 stub", async () => {
  const sampleDate = new Date(2026, 11, 3, 2, 49, 5);
  assert.equal(formatStripTimestamp(sampleDate), "2026.12.03 · 02:49");
  assert.equal(
    buildDefaultFilename("grid-2x2", sampleDate),
    "photostrip-grid-2x2-20261203-024905.png"
  );

  const stubProvider = createNotConfiguredShareProvider();
  await assert.rejects(
    () =>
      stubProvider.upload(new Blob(["png"], { type: "image/png" }), {
        templateId: "strip-4",
        frameColor: "warm-paper",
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

