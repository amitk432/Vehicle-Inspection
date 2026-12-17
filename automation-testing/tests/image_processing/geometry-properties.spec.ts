import fc from "fast-check";
import { expect, test } from "../../src/fixtures/studioFixture";
import { tagCase } from "../../src/core/testMeta";
import {
  boxIoU,
  letterboxTransform,
  levenshtein,
  normalizeAndClipBox,
  reverseLetterboxBox,
  screenToSource,
  sourceToScreen,
  type Box,
} from "../../src/ai/independentOracles";

test.describe("Property-Based Geometry, Coordinate & Fuzzy Plate Invariants (fast-check)", () => {
  test(
    "TC-PROP-001 | Screen <-> source coordinate transforms round-trip within tolerance under arbitrary viewports",
    tagCase({
      tcId: "TC-PROP-001",
      reqId: "FR-16",
      module: "Geometry",
      priority: "P0",
      suites: ["image_processing", "boundary", "positive"],
    }),
    async () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 640, max: 4000 }),
          fc.integer({ min: 480, max: 3000 }),
          fc.integer({ min: 320, max: 2000 }),
          fc.integer({ min: 200, max: 1500 }),
          fc.double({ min: 0, max: 1, noNaN: true }),
          fc.double({ min: 0, max: 1, noNaN: true }),
          (srcW, srcH, dispW, dispH, rx, ry) => {
            const origPt: [number, number] = [rx * srcW, ry * srcH];
            const scr = sourceToScreen(origPt, [srcW, srcH], [dispW, dispH]);
            const back = screenToSource(scr, [dispW, dispH], [srcW, srcH]);
            return Math.abs(back[0] - origPt[0]) < 1e-6 && Math.abs(back[1] - origPt[1]) < 1e-6;
          },
        ),
        { numRuns: 200 },
      );
    },
  );

  test(
    "TC-PROP-002 | Letterbox forward + inverse transform recovers valid boxes within 1px",
    tagCase({
      tcId: "TC-PROP-002",
      reqId: "FR-09,FR-12",
      module: "Geometry",
      priority: "P1",
      suites: ["image_processing", "ai", "boundary"],
    }),
    async () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 320, max: 2000 }),
          fc.integer({ min: 240, max: 1500 }),
          fc.constantFrom(512, 640),
          fc.double({ min: 0.05, max: 0.4, noNaN: true }),
          fc.double({ min: 0.5, max: 0.95, noNaN: true }),
          (w, h, target, f1, f2) => {
            const box: Box = [w * f1, h * f1, w * f2, h * f2];
            const { scale, padX, padY } = letterboxTransform(w, h, target);
            const inLetterbox: Box = [
              box[0] * scale + padX,
              box[1] * scale + padY,
              box[2] * scale + padX,
              box[3] * scale + padY,
            ];
            const recovered = reverseLetterboxBox(inLetterbox, w, h, target);
            return (
              Math.abs(recovered[0] - box[0]) < 1e-4 &&
              Math.abs(recovered[1] - box[1]) < 1e-4 &&
              Math.abs(recovered[2] - box[2]) < 1e-4 &&
              Math.abs(recovered[3] - box[3]) < 1e-4
            );
          },
        ),
        { numRuns: 200 },
      );
    },
  );

  test(
    "TC-PROP-003 | Box normalization rejects zero-area/inverted OOB geometries & IoU is symmetric",
    tagCase({
      tcId: "TC-PROP-003",
      reqId: "FR-16",
      module: "Geometry",
      priority: "P1",
      suites: ["image_processing", "boundary", "negative"],
    }),
    async () => {
      expect(normalizeAndClipBox([500, 500, 500, 700], 1000, 1000)).toBeNull(); // zero width
      expect(normalizeAndClipBox([-50, -20, 1200, 900], 1000, 800)).toEqual([0, 0, 1000, 800]);
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 400 }),
          fc.integer({ min: 0, max: 400 }),
          fc.integer({ min: 410, max: 800 }),
          fc.integer({ min: 410, max: 800 }),
          (x1, y1, x2, y2) => {
            const a: Box = [x1, y1, x2, y2];
            const b: Box = [x1 + 10, y1 + 5, x2 - 5, y2 - 10];
            return Math.abs(boxIoU(a, b) - boxIoU(b, a)) < 1e-9 && boxIoU(a, a) === 1;
          },
        ),
      );
      expect(levenshtein("MH12AB1234", "MH12AB1234")).toBe(0);
      expect(levenshtein("MH12AB1234", "MH12AC1284")).toBe(2);
    },
  );
});
