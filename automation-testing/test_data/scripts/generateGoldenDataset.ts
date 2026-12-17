import fs from "node:fs";
import path from "node:path";
import { makeSyntheticVehicleImage } from "../../src/factories/imageFactory";
import { AUTOMATION_ROOT } from "../../src/core/environmentGuard";

async function main(): Promise<void> {
  const outDir = path.join(AUTOMATION_ROOT, "test_data", "synthetic_images");
  fs.mkdirSync(outDir, { recursive: true });
  const fixtures = [
    await makeSyntheticVehicleImage({ name: "FrontLeft_MH12AB1234.jpg", plateText: "MH12AB1234", addScratch: true }),
    await makeSyntheticVehicleImage({ name: "FrontRight_KA01CD5678.jpg", plateText: "KA01CD5678", bodyColor: "#14532d" }),
    await makeSyntheticVehicleImage({ name: "RearRight_DL09EF4321.jpg", plateText: "DL09EF4321", addReflection: true }),
    await makeSyntheticVehicleImage({ name: "Rear_BLUR_001.jpg", plateText: "UNREADABLE", blurSigma: 12 }),
  ];

  const checksums: Record<string, string> = {};
  for (const fx of fixtures) {
    fs.writeFileSync(path.join(outDir, fx.name), fx.buffer);
    checksums[fx.name] = fx.sha256;
  }
  fs.writeFileSync(path.join(outDir, "checksums.json"), JSON.stringify(checksums, null, 2));
  console.log(`Generated ${fixtures.length} synthetic golden fixture(s) into ${outDir}`);
}

void main();
