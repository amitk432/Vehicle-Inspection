import sharp from "sharp";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

export type Box = [number, number, number, number];

export interface ImageQualityReference {
  width: number;
  height: number;
  sharpnessLaplacianVar: number;
  brightnessMean: number;
  clippedPct: number;
  darkPct: number;
}

/**
 * Pure independent CV quality metric reference oracle decoding raw image pixels via sharp
 * without sharing any code with backend Python/OpenCV `measure.py`.
 */
export async function computeIndependentQualityMetrics(buffer: Buffer): Promise<ImageQualityReference> {
  const { data, info } = await sharp(buffer).grayscale().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const total = w * h;
  let sum = 0;
  let clipped = 0;
  let dark = 0;

  for (let i = 0; i < total; i++) {
    const v = data[i];
    sum += v;
    if (v >= 250) clipped++;
    if (v <= 10) dark++;
  }

  // Discrete 3x3 4-neighbor Laplacian variance on interior pixels
  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const lap = data[idx - w] + data[idx + w] + data[idx - 1] + data[idx + 1] - 4 * data[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      count++;
    }
  }

  const meanLap = count > 0 ? lapSum / count : 0;
  const varianceLap = count > 0 ? lapSqSum / count - meanLap * meanLap : 0;

  return {
    width: w,
    height: h,
    sharpnessLaplacianVar: Math.max(0, varianceLap),
    brightnessMean: total > 0 ? sum / total : 0,
    clippedPct: total > 0 ? (clipped / total) * 100 : 0,
    darkPct: total > 0 ? (dark / total) * 100 : 0,
  };
}

/**
 * Independent intersection-over-union oracle on canonical [x1, y1, x2, y2] boxes.
 */
export function boxIoU(a: Box, b: Box): number {
  const xA = Math.max(a[0], b[0]);
  const yA = Math.max(a[1], b[1]);
  const xB = Math.min(a[2], b[2]);
  const yB = Math.min(a[3], b[3]);
  const inter = Math.max(0, xB - xA) * Math.max(0, yB - yA);
  if (inter <= 0) return 0;
  const areaA = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
  const areaB = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const denom = areaA + areaB - inter;
  return denom > 0 ? inter / denom : 0;
}

export function normalizeAndClipBox(raw: Box, imgWidth: number, imgHeight: number): Box | null {
  const x1 = Math.max(0, Math.min(imgWidth, Math.min(raw[0], raw[2])));
  const y1 = Math.max(0, Math.min(imgHeight, Math.min(raw[1], raw[3])));
  const x2 = Math.max(0, Math.min(imgWidth, Math.max(raw[0], raw[2])));
  const y2 = Math.max(0, Math.min(imgHeight, Math.max(raw[1], raw[3])));
  if (x2 - x1 < 1 || y2 - y1 < 1) return null;
  return [x1, y1, x2, y2];
}

export function sourceToScreen(pt: [number, number], sourceDims: [number, number], displayDims: [number, number]): [number, number] {
  return [(pt[0] / sourceDims[0]) * displayDims[0], (pt[1] / sourceDims[1]) * displayDims[1]];
}

export function screenToSource(pt: [number, number], displayDims: [number, number], sourceDims: [number, number]): [number, number] {
  return [(pt[0] / displayDims[0]) * sourceDims[0], (pt[1] / displayDims[1]) * sourceDims[1]];
}

export function letterboxTransform(srcW: number, srcH: number, targetSize: number): { scale: number; padX: number; padY: number } {
  const scale = Math.min(targetSize / srcW, targetSize / srcH);
  const newW = srcW * scale;
  const newH = srcH * scale;
  return {
    scale,
    padX: (targetSize - newW) / 2,
    padY: (targetSize - newH) / 2,
  };
}

export function reverseLetterboxBox(box: Box, srcW: number, srcH: number, targetSize: number): Box {
  const { scale, padX, padY } = letterboxTransform(srcW, srcH, targetSize);
  const mapped: Box = [
    (box[0] - padX) / scale,
    (box[1] - padY) / scale,
    (box[2] - padX) / scale,
    (box[3] - padY) / scale,
  ];
  return [
    Math.max(0, Math.min(srcW, mapped[0])),
    Math.max(0, Math.min(srcH, mapped[1])),
    Math.max(0, Math.min(srcW, mapped[2])),
    Math.max(0, Math.min(srcH, mapped[3])),
  ];
}

/**
 * Independent Levenshtein edit distance oracle for fuzzy Indian plate matching.
 */
export function levenshtein(a: string, b: string): number {
  const s = a.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  const t = b.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  const m = s.length;
  const n = t.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

/**
 * Measures high-frequency edge variance inside a normalized plate region [x1..x2, y1..y2] (0..1)
 * to verify plate pixelation/blur actually suppressed readable sharp characters compared to unredacted crop.
 */
export async function measureRegionLaplacian(imageBuf: Buffer, normBox: Box): Promise<number> {
  const meta = await sharp(imageBuf).metadata();
  const W = meta.width ?? 1;
  const H = meta.height ?? 1;
  const left = Math.max(0, Math.min(W - 4, Math.round(normBox[0] * W)));
  const top = Math.max(0, Math.min(H - 4, Math.round(normBox[1] * H)));
  const width = Math.max(4, Math.min(W - left, Math.round((normBox[2] - normBox[0]) * W)));
  const height = Math.max(4, Math.min(H - top, Math.round((normBox[3] - normBox[1]) * H)));

  const crop = await sharp(imageBuf).extract({ left, top, width, height }).toBuffer();
  const metrics = await computeIndependentQualityMetrics(crop);
  return metrics.sharpnessLaplacianVar;
}

/**
 * Visual screenshot comparison producing pixel difference ratio and diff PNG buffer.
 */
export function comparePngScreenshots(
  baselineBuf: Buffer,
  actualBuf: Buffer,
  threshold = 0.12,
): { mismatchRatio: number; mismatchPixels: number; totalPixels: number; diffPng: Buffer } {
  const imgA = PNG.sync.read(baselineBuf);
  const imgB = PNG.sync.read(actualBuf);
  if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
    throw new Error(`Screenshot dimension mismatch: baseline ${imgA.width}x${imgA.height} vs actual ${imgB.width}x${imgB.height}`);
  }
  const diff = new PNG({ width: imgA.width, height: imgA.height });
  const mismatchPixels = pixelmatch(imgA.data, imgB.data, diff.data, imgA.width, imgA.height, { threshold });
  const totalPixels = imgA.width * imgA.height;
  return {
    mismatchRatio: totalPixels > 0 ? mismatchPixels / totalPixels : 0,
    mismatchPixels,
    totalPixels,
    diffPng: PNG.sync.write(diff),
  };
}
