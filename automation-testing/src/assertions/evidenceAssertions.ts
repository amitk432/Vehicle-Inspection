import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { expect } from "@playwright/test";

export function blobDiskPath(dataDir: string, sha256: string): string {
  return path.join(dataDir, "blobs", sha256.slice(0, 2), `${sha256}.bin`);
}

export function assertOriginalBlobImmutable(dataDir: string, expectedSha256: string, expectedBytes: Buffer): void {
  const filePath = blobDiskPath(dataDir, expectedSha256);
  expect(fs.existsSync(filePath), `Expected immutable blob at ${filePath}`).toBeTruthy();
  const actualBuf = fs.readFileSync(filePath);
  const actualHash = createHash("sha256").update(actualBuf).digest("hex");
  expect(actualHash, "Original blob SHA-256 mismatch").toBe(expectedSha256);
  expect(actualBuf.equals(expectedBytes), "Original blob bytes must match uploaded bytes identically").toBeTruthy();
  const mode = fs.statSync(filePath).mode & 0o777;
  expect(mode & 0o222, `Blob file ${filePath} should be read-only (mode ${mode.toString(8)})`).toBe(0);
}

export function calcExpectedOutcome(
  coverageComplete: boolean,
  hasConfirmedDamage: boolean,
): { outcome: "incomplete" | "damage_found" | "no_damage_found"; damage_found: boolean } {
  if (!coverageComplete) {
    return { outcome: "incomplete", damage_found: hasConfirmedDamage };
  }
  return {
    outcome: hasConfirmedDamage ? "damage_found" : "no_damage_found",
    damage_found: hasConfirmedDamage,
  };
}
