import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as ort from "onnxruntime-node";

export interface OnnxInspectionResult {
  fileName: string;
  sizeBytes: number;
  sha256: string;
  inputNames: readonly string[];
  outputNames: readonly string[];
  smokeInferenceOk: boolean;
  outputShapes: Record<string, readonly number[]>;
}

export function sha256File(filePath: string): string {
  const hash = createHash("sha256");
  const fd = fs.openSync(filePath, "r");
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

function defaultDimsForModel(fileName: string, name: string): number[] {
  if (fileName.includes("rf-detr")) return [1, 3, 512, 512];
  if (fileName.includes("plate")) return [1, 3, 640, 640];
  if (fileName.includes("damage-yolo")) return [1, 3, 640, 640];
  if (fileName.includes("siglip-vision")) return [1, 3, 224, 224];
  if (name.includes("input_ids") || name.includes("token")) return [1, 64];
  return [1, 3, 224, 224];
}

export async function inspectOnnxArtifact(filePath: string, runSmokeInference = true): Promise<OnnxInspectionResult> {
  const fileName = path.basename(filePath);
  const stat = fs.statSync(filePath);
  const sha256 = sha256File(filePath);

  const session = await ort.InferenceSession.create(filePath, {
    executionProviders: ["cpu"],
    logSeverityLevel: 3,
  });

  const inputNames = session.inputNames;
  const outputNames = session.outputNames;
  const outputShapes: Record<string, readonly number[]> = {};
  let smokeInferenceOk = false;

  if (runSmokeInference) {
    const feeds: Record<string, ort.Tensor> = {};
    for (const inName of inputNames) {
      const dims = defaultDimsForModel(fileName, inName);
      const count = dims.reduce((acc, v) => acc * v, 1);
      if (inName.includes("input_ids") || fileName.includes("siglip-text")) {
        const data = new BigInt64Array(count);
        data[0] = 1n;
        feeds[inName] = new ort.Tensor("int64", data, dims);
      } else {
        const data = new Float32Array(count).fill(0.5);
        feeds[inName] = new ort.Tensor("float32", data, dims);
      }
    }
    const outputs = await session.run(feeds);
    for (const outName of outputNames) {
      if (outputs[outName]) {
        outputShapes[outName] = outputs[outName].dims;
      }
    }
    smokeInferenceOk = Object.keys(outputShapes).length === outputNames.length;
  }

  return {
    fileName,
    sizeBytes: stat.size,
    sha256,
    inputNames,
    outputNames,
    smokeInferenceOk,
    outputShapes,
  };
}
