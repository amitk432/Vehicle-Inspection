import fs from "node:fs";
import path from "node:path";
import { sha256File } from "./onnxInspector";

export interface ExpectedModelArtifact {
  fileName: string;
  sha256: string;
  license: string;
  commercialAllowed: boolean;
  classification: "production_candidate" | "evaluation_only";
  notes: string;
}

/**
 * Approved model ledger matching backend/scripts/fetch_models.py and ADR 0007.
 */
export const EXPECTED_MODELS: ExpectedModelArtifact[] = [
  {
    fileName: "rf-detr-small-512-coco.onnx",
    sha256: "674fb2fe151f49f569de3f3e91f512cb2b8159ad37c65223334a5cc3dc40febd",
    license: "Apache-2.0",
    commercialAllowed: true,
    classification: "production_candidate",
    notes: "COCO foreground vehicle localization.",
  },
  {
    fileName: "yolo-v9-t-640-license-plates-end2end.onnx",
    sha256: "c3c1026ca7d0585dd88084d68182dd897113712fa734ae1557ca70174440c076",
    license: "MIT",
    commercialAllowed: true,
    classification: "production_candidate",
    notes: "Number plate localization for privacy redaction & OCR.",
  },
  {
    fileName: "cct_s_v2_global.onnx",
    sha256: "384bbbd2cea3ef54761d3df70822ef3a349ee1a112aeafddbe0e3ba06bc6e47b",
    license: "MIT",
    commercialAllowed: true,
    classification: "production_candidate",
    notes: "Plate OCR reader.",
  },
  {
    fileName: "cct_s_v2_global_plate_config.yaml",
    sha256: "0335c74a305173bb6f393efed0fde03cadeaa0b649ed8e19f431016d8232d0a6",
    license: "MIT",
    commercialAllowed: true,
    classification: "production_candidate",
    notes: "Plate OCR alphabet config.",
  },
  {
    fileName: "siglip_vision_quantized.onnx",
    sha256: "ef14a954f3d57e1806666432bd9785004c1dc27100aa260eee0cb0f10a5de058",
    license: "Apache-2.0",
    commercialAllowed: true,
    classification: "production_candidate",
    notes: "768-dim visual embeddings for similarity & make/model suggestion.",
  },
  {
    fileName: "siglip_text_quantized.onnx",
    sha256: "ad0329b1f35acc66d8953ff2559ce358da8eb0a7011794cf951523d63a4dbce2",
    license: "Apache-2.0",
    commercialAllowed: true,
    classification: "production_candidate",
    notes: "Text embeddings for make/model catalogue ranking.",
  },
  {
    fileName: "siglip_tokenizer.json",
    sha256: "4a17c975210be5ab4c36b47d8dae4eefb866dbfb1e676e394aad85dc30a3ae08",
    license: "Apache-2.0",
    commercialAllowed: true,
    classification: "production_candidate",
    notes: "SigLIP tokenizer config.",
  },
  {
    fileName: "siglip_preprocessor.json",
    sha256: "21ee046a8a52a65e5f9c177bf840bfb39ea66c9c54cf2760630efd58e0a3ec80",
    license: "Apache-2.0",
    commercialAllowed: true,
    classification: "production_candidate",
    notes: "SigLIP preprocessor config.",
  },
  {
    fileName: "damage-yolo11m-neg-int8.onnx",
    sha256: "8ce4fd14a2bdfde54dda0aab3ebc1f8b58e23ce1f5d6429337e4675338b4e75c",
    license: "AGPL-3.0 (CarDD non-commercial data)",
    commercialAllowed: false,
    classification: "evaluation_only",
    notes: "Evaluation-only local damage detector; blocked for commercial production packaging until replaced (ADR 0007 / G2).",
  },
];

export interface GovernanceAuditEntry {
  fileName: string;
  present: boolean;
  digestMatch: boolean;
  actualSha256: string | null;
  license: string;
  commercialAllowed: boolean;
  classification: string;
}

export function auditModelsDirectory(modelsDir: string): {
  entries: GovernanceAuditEntry[];
  missingFiles: string[];
  hashMismatches: string[];
  commercialBlockers: string[];
} {
  const entries: GovernanceAuditEntry[] = [];
  const missingFiles: string[] = [];
  const hashMismatches: string[] = [];
  const commercialBlockers: string[] = [];

  for (const spec of EXPECTED_MODELS) {
    const full = path.join(modelsDir, spec.fileName);
    if (!fs.existsSync(full)) {
      missingFiles.push(spec.fileName);
      entries.push({
        fileName: spec.fileName,
        present: false,
        digestMatch: false,
        actualSha256: null,
        license: spec.license,
        commercialAllowed: spec.commercialAllowed,
        classification: spec.classification,
      });
      continue;
    }
    const actualSha256 = sha256File(full);
    const digestMatch = actualSha256 === spec.sha256;
    if (!digestMatch) hashMismatches.push(spec.fileName);
    if (!spec.commercialAllowed) commercialBlockers.push(spec.fileName);

    entries.push({
      fileName: spec.fileName,
      present: true,
      digestMatch,
      actualSha256,
      license: spec.license,
      commercialAllowed: spec.commercialAllowed,
      classification: spec.classification,
    });
  }

  return { entries, missingFiles, hashMismatches, commercialBlockers };
}
