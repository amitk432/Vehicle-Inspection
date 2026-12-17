import { createHash } from "node:crypto";
import sharp, { type Sharp } from "sharp";

export interface GeneratedImage {
  name: string;
  mimeType: string;
  buffer: Buffer;
  sha256: string;
  width: number;
  height: number;
}

export interface SyntheticVehicleOptions {
  width?: number;
  height?: number;
  bodyColor?: string;
  plateText?: string;
  addScratch?: boolean;
  addReflection?: boolean;
  blurSigma?: number;
  brightnessShift?: number;
  solidColor?: { r: number; g: number; b: number };
  format?: "jpeg" | "png" | "webp";
  name?: string;
  secondPlate?: boolean;
}

function escapeXml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Generates deterministic synthetic vehicle studio imagery (synthetic SVG rasterized by sharp).
 * These fixtures carry zero PII/real vehicles and are intended for pipeline, geometry, CV oracle, and E2E tests.
 */
export async function makeSyntheticVehicleImage(opts: SyntheticVehicleOptions = {}): Promise<GeneratedImage> {
  const width = opts.width ?? 960;
  const height = opts.height ?? 640;
  const format = opts.format ?? "jpeg";
  const bodyColor = opts.bodyColor ?? "#2b4c7e";
  const plateText = opts.plateText ?? "MH12AB1234";
  const name = opts.name ?? `FrontLeft_${plateText}.${format === "jpeg" ? "jpg" : format}`;

  let pipeline: Sharp;
  if (opts.solidColor) {
    pipeline = sharp({
      create: {
        width,
        height,
        channels: 3,
        background: opts.solidColor,
      },
    });
  } else {
    const carX = Math.round(width * 0.14);
    const carY = Math.round(height * 0.28);
    const carW = Math.round(width * 0.72);
    const carH = Math.round(height * 0.48);
    const plateW = Math.round(width * 0.18);
    const plateH = Math.round(height * 0.065);
    const plateX = Math.round((width - plateW) / 2);
    const plateY = Math.round(carY + carH * 0.68);

    const scratchSvg = opts.addScratch
      ? `<line x1="${carX + Math.round(carW * 0.2)}" y1="${carY + Math.round(carH * 0.45)}" x2="${carX + Math.round(carW * 0.42)}" y2="${carY + Math.round(carH * 0.52)}" stroke="#d9d9d9" stroke-width="5" stroke-linecap="round"/>`
      : "";

    const reflectionSvg = opts.addReflection
      ? `<polygon points="${carX + 80},${carY + 40} ${carX + 210},${carY + 30} ${carX + 190},${carY + 115} ${carX + 60},${carY + 110}" fill="rgba(255,255,255,0.62)"/>`
      : "";

    const secondPlateSvg = opts.secondPlate
      ? `<g><rect x="${Math.round(width * 0.03)}" y="${Math.round(height * 0.12)}" width="${Math.round(plateW * 0.6)}" height="${Math.round(plateH * 0.7)}" rx="3" fill="#ffffff" stroke="#111" stroke-width="2"/><text x="${Math.round(width * 0.03 + plateW * 0.3)}" y="${Math.round(height * 0.12 + plateH * 0.5)}" text-anchor="middle" font-family="monospace" font-size="14" font-weight="bold" fill="#111">DL01XY</text></g>`
      : "";

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#dfe6ee"/>
            <stop offset="65%" stop-color="#b9c6d6"/>
            <stop offset="100%" stop-color="#7c8794"/>
          </linearGradient>
          <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#93b4d8"/>
            <stop offset="100%" stop-color="#293a4f"/>
          </linearGradient>
        </defs>
        <rect width="${width}" height="${height}" fill="url(#bg)"/>
        <!-- Booth grid reference lines for texture and Laplacian sharpness -->
        <line x1="0" y1="${Math.round(height * 0.72)}" x2="${width}" y2="${Math.round(height * 0.72)}" stroke="#5c6672" stroke-width="3"/>
        <rect x="${Math.round(width * 0.06)}" y="${Math.round(height * 0.06)}" width="${Math.round(width * 0.88)}" height="${Math.round(height * 0.88)}" fill="none" stroke="#a6b2c0" stroke-width="2" stroke-dasharray="10,8"/>
        <!-- Vehicle shadow -->
        <ellipse cx="${Math.round(width / 2)}" cy="${carY + carH + 14}" rx="${Math.round(carW * 0.48)}" ry="22" fill="rgba(12,18,28,0.42)"/>
        <!-- Roof / Cabin -->
        <path d="M ${carX + Math.round(carW * 0.16)} ${carY + Math.round(carH * 0.36)}
                 L ${carX + Math.round(carW * 0.28)} ${carY}
                 L ${carX + Math.round(carW * 0.72)} ${carY}
                 L ${carX + Math.round(carW * 0.84)} ${carY + Math.round(carH * 0.36)} Z"
              fill="${escapeXml(bodyColor)}" stroke="#162235" stroke-width="3"/>
        <!-- Windshield -->
        <polygon points="${carX + Math.round(carW * 0.21)},${carY + Math.round(carH * 0.33)} ${carX + Math.round(carW * 0.30)},${carY + 14} ${carX + Math.round(carW * 0.70)},${carY + 14} ${carX + Math.round(carW * 0.79)},${carY + Math.round(carH * 0.33)}" fill="url(#glass)" stroke="#1a2433" stroke-width="2"/>
        <!-- Main body / bumper -->
        <rect x="${carX}" y="${carY + Math.round(carH * 0.34)}" width="${carW}" height="${Math.round(carH * 0.56)}" rx="28" fill="${escapeXml(bodyColor)}" stroke="#131c29" stroke-width="3"/>
        <!-- Headlights -->
        <rect x="${carX + 18}" y="${carY + Math.round(carH * 0.42)}" width="${Math.round(carW * 0.16)}" height="${Math.round(carH * 0.14)}" rx="10" fill="#eef4ff" stroke="#223" stroke-width="2"/>
        <rect x="${carX + carW - Math.round(carW * 0.16) - 18}" y="${carY + Math.round(carH * 0.42)}" width="${Math.round(carW * 0.16)}" height="${Math.round(carH * 0.14)}" rx="10" fill="#eef4ff" stroke="#223" stroke-width="2"/>
        <!-- Grille -->
        <rect x="${carX + Math.round(carW * 0.28)}" y="${carY + Math.round(carH * 0.44)}" width="${Math.round(carW * 0.44)}" height="${Math.round(carH * 0.17)}" rx="8" fill="#1e242d" stroke="#8b97a8" stroke-width="2"/>
        <!-- Wheels -->
        <rect x="${carX + 26}" y="${carY + Math.round(carH * 0.80)}" width="74" height="58" rx="14" fill="#14181f"/>
        <rect x="${carX + carW - 100}" y="${carY + Math.round(carH * 0.80)}" width="74" height="58" rx="14" fill="#14181f"/>
        <!-- Primary Plate -->
        <rect x="${plateX}" y="${plateY}" width="${plateW}" height="${plateH}" rx="5" fill="#ffffff" stroke="#111111" stroke-width="3"/>
        <text x="${Math.round(width / 2)}" y="${plateY + Math.round(plateH * 0.68)}" text-anchor="middle" font-family="monospace" font-size="${Math.max(14, Math.round(plateH * 0.56))}" font-weight="bold" fill="#0f172a">${escapeXml(plateText)}</text>
        ${secondPlateSvg}
        ${scratchSvg}
        ${reflectionSvg}
      </svg>`;
    pipeline = sharp(Buffer.from(svg));
  }

  if (opts.blurSigma && opts.blurSigma > 0) {
    pipeline = pipeline.blur(opts.blurSigma);
  }
  if (opts.brightnessShift !== undefined && opts.brightnessShift !== 1) {
    pipeline = pipeline.modulate({ brightness: opts.brightnessShift });
  }

  let buffer: Buffer;
  let mimeType: string;
  if (format === "png") {
    buffer = await pipeline.png().toBuffer();
    mimeType = "image/png";
  } else if (format === "webp") {
    buffer = await pipeline.webp({ quality: 92 }).toBuffer();
    mimeType = "image/webp";
  } else {
    buffer = await pipeline.jpeg({ quality: 92 }).toBuffer();
    mimeType = "image/jpeg";
  }

  const sha256 = createHash("sha256").update(buffer).digest("hex");
  return { name, mimeType, buffer, sha256, width, height };
}

export async function makeFourAngleSet(plateText = "KA01AB9999"): Promise<GeneratedImage[]> {
  return [
    await makeSyntheticVehicleImage({ name: `FrontLeft_${plateText}.jpg`, plateText, bodyColor: "#1d4ed8", addScratch: true }),
    await makeSyntheticVehicleImage({ name: `FrontRight_${plateText}.jpg`, plateText, bodyColor: "#1e40af" }),
    await makeSyntheticVehicleImage({ name: `RearLeft_${plateText}.jpg`, plateText, bodyColor: "#2563eb" }),
    await makeSyntheticVehicleImage({ name: `RearRight_${plateText}.jpg`, plateText, bodyColor: "#1d4ed8", addReflection: true }),
  ];
}

export function makeCorruptFiles(): {
  zeroByte: { name: string; buffer: Buffer; mimeType: string };
  truncatedJpeg: { name: string; buffer: Buffer; mimeType: string };
  spoofedTextAsJpg: { name: string; buffer: Buffer; mimeType: string };
  unsupportedExt: { name: string; buffer: Buffer; mimeType: string };
} {
  return {
    zeroByte: { name: "empty.jpg", buffer: Buffer.alloc(0), mimeType: "image/jpeg" },
    truncatedJpeg: {
      name: "truncated.jpg",
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
      mimeType: "image/jpeg",
    },
    spoofedTextAsJpg: {
      name: "not_really_an_image.jpg",
      buffer: Buffer.from("<html><body>alert(1)</body></html>", "utf8"),
      mimeType: "image/jpeg",
    },
    unsupportedExt: {
      name: "capture.bmp",
      buffer: Buffer.from("BM fake bitmap", "utf8"),
      mimeType: "image/bmp",
    },
  };
}
