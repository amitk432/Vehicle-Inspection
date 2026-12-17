# AI, Computer Vision & Model Governance Validation Guide

## 1. Independent Reference Oracles (`src/ai/`)

Automated AI and CV assertions avoid circular validation by computing metrics independently of `backend/app/vision/`:

- **Image Quality (`independentOracles.ts`)**: `sharp` raw grayscale pixel decoding computes Laplacian sharpness variance, mean brightness, clipped percentage (`>= 250`), and dark percentage (`<= 10`), cross-checked against OpenCV metrics returned by the backend worker (`tests/image_processing/cv-metrics-oracles.spec.ts`).
- **Geometry & Coordinate Invariants (`geometry-properties.spec.ts`)**: `fast-check` property-based tests verify lossless round-trips for screen-to-source coordinate transforms, letterbox forward/inverse scaling (`512`, `640`), bounding-box clipping, IoU symmetry, and Levenshtein fuzzy plate distance.
- **Plate Redaction Privacy Verification**: `measureRegionLaplacian()` verifies pixel sharpness drops inside detected plate boxes on `?variant=redacted` downloads, and `MockNimServer` records decoded outbound base64 JPEG attachments to prove raw full-resolution images are never transmitted externally.

## 2. ONNX Governance & Model Artifacts (`modelGovernance.ts`, `onnxInspector.ts`)

| Artifact | License | Governance Classification | Verification Method |
|---|---|---|---|
| `rf-detr-small-512-coco.onnx` | Apache-2.0 | Production candidate | SHA-256 + `onnxruntime-node` graph check |
| `yolo-v9-t-640-license-plates-end2end.onnx` | MIT | Production candidate | SHA-256 + CPU smoke inference |
| `cct_s_v2_global.onnx` + YAML | MIT | Production candidate | SHA-256 + ONNX load check |
| `siglip_vision_quantized.onnx` & text/config | Apache-2.0 | Production candidate | SHA-256 digest verification |
| `damage-yolo11m-neg-int8.onnx` | AGPL-3.0 / CarDD | **Evaluation-only (G2 blocker)** | Explicitly blocked from commercial production packaging |

## 3. NVIDIA NIM & Screening Safety (`damage-nim-resilience.spec.ts`)

- All automated CI tests route `VI_NIM_BASE` to the local `node:http` `MockNimServer`.
- Validated safety invariants:
  - Malformed JSON, OOB coordinates, and hallucinated damage categories never corrupt inspection state or bypass Zod/API validation.
  - Second-look screening (`screen_findings`) sets `screen="reflection"` while leaving `status="proposed"` — AI never auto-rejects or auto-confirms findings.
