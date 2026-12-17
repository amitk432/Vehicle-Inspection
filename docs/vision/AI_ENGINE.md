# AI engine specification

## 1. Objectives and limits
Use real self-hosted vision inference, not LLM guesses or simulated boxes. Current files are unlabelled and incomplete; no measured damage performance. Detect target vehicle, assess panel coverage, detect known damage when licensed model exists, optionally flag unknown anomalies, consolidate observations and provide human-verifiable evidence. Every result requires inspector verification. No safety or depth inference, no fabricated model confidence. All tasks have capability `unavailable`, `experimental`, `validated` and run state `not_run`, `running`, `succeeded`, `failed`, `skipped_quality`, `unsupported`; empty succeeded is distinct from unavailable/failed.

## 2. Active Studio v2.0 models & planned validation

| Task | Studio v2.0 Implementation (`models/weights/` + `backend/app/vision/`) | Later training / production validation |
|---|---|---|
| Vehicle detection | `rf-detr-small-512-coco.onnx` (Apache-2.0, `open-image-models`), ONNX CPU, COCO `car`/`truck`/`bus` classes; largest box = booth target, others counted as background | Fine-tune / validate with fixed camera ROI polygons for partial/clipped vehicles |
| Plate detection | `yolo-v9-t-640-license-plates-end2end.onnx` (MIT package, `open-image-models`), ONNX CPU; fail-closed gate before any redaction or NIM call | Benchmark Indian & GCC plate layouts; verify weights licence for commercial rollout |
| Plate OCR | `cct_s_v2_global.onnx` + `cct_s_v2_global_plate_config.yaml` (MIT `fast-plate-ocr`), ONNX CPU; auto-groups at mean char prob `>= 0.90`, else suggests within edit distance 2 | Calibrate character error rate and multi-frame consensus |
| Identity & similarity | `siglip_vision_quantized.onnx` + `siglip_text_quantized.onnx` (Apache-2.0 `Xenova/siglip-base-patch16-224`), ONNX CPU; zero-shot catalogue ranking (uncalibrated ~0.1) + `>= 0.80` cosine similarity suggestions | Calibrated vehicle attribute classifier with explicit unknown abstention |
| Known damage (eval) | `damage-yolo11m-neg-int8.onnx` (**AGPL-3.0**, CarDD non-commercial data — **personal/evaluation use only**); 6 classes (`dent`, `scratch`, `crack`, `glass_shatter`, `lamp_broken`, `tire_flat`), raw score, `unrated` severity | Fine-tune Apache-2.0 RF-DETR on CC0 HITL + authorized booth COCO exports (`GET /api/datasets/findings`) with rejected reflection negatives |
| Opt-in VLM & screening | Per-user opt-in NVIDIA NIM (`integrate.api.nvidia.com`) sending **only** plate-blurred vehicle crops (`plates_checked` enforced); second-look `screen_findings` classifies proposals vs reflection/shadow/badge/seam/dirt | Local open-weight VLM evaluation or pure on-prem model once accuracy validated |
| Colour & quality | OpenCV k-means paint estimation + Laplacian sharpness, brightness, clipped/dark %, vehicle coverage % | Per-camera & per-panel calibrated exposure/sharpness thresholds |
| Foreground/panel segmentation | Manual panel dropdown + camera display hint (`CAMERA_PANEL`) | RTMDet-Ins tiny/small dedicated part masks |
| Unknown anomaly | Disabled (`unavailable` in capability design) | Panel/view-conditioned PatchCore/Anomalib with verified healthy examples |

OpenCV Zoo and MMDetection code licenses are permissive but each checkpoint, source dataset and derived weights require separate review. CarDD requires prior consent and separate authorization for commercial use, including commercial-system testing. Do not fetch/use until authorized; no scraping random model weights. See REFERENCES. General vehicle detector does not detect dents. A detector that outputs only boxes is not represented as segmentation. Do not use any third-party paid API without approval.

## 3. Adapter contract
```python
@dataclass(frozen=True)
class InferenceRequest:
    asset_id: str
    run_id: str
    image_path: Path       # trusted internal path, not user-supplied path
    source_size: tuple[int, int]
    transform_id: str
    camera_profile_version: str
    model_version_id: str
    threshold_config_id: str

class VisionAdapter(Protocol):
    def health(self) -> Capability: ...
    def warmup(self) -> None: ...
    def infer(self, request: InferenceRequest) -> InferenceResult: ...
    def close(self) -> None: ...
```
Result schema: task, run_state, model ID/version/hash, backend, preprocessing version, elapsed_ms, warnings, candidates [{class_id,label,raw_score nullable,calibrated_probability nullable,bbox_xyxy,mask_ref nullable,coordinate_space,quality_flags}], error code nullable. Raw model output not probability unless calibrated; do not combine heuristics into a fake probability. Manual annotations `origin=human`, confidence null. Every stage supports CPU fallback if approved and supported; log backend change and real elapsed time. Pin models and settings at run creation. Model checksum mismatch disables model; trusted ONNX preferred to arbitrary pickled checkpoint. Model manifest includes task, input shape, normalization, output mapping, license, weights URL/hash, training data provenance, runtime compatibility, calibration, threshold version, evaluation report, stage status.

## 4. Pipeline
1. Decode validated asset, respect ICC/orientation, record geometry, preserve original. Quality metrics full frame first.
2. Map camera using filename; apply ROI and optional calibrated distortion transform (keep inverse map). Identify foreground with model plus zone overlap, entry/exit evidence, expected scale and prior track. Never choose largest vehicle without lane evidence; clipped foreground fallback to manual ROI/partial target.
3. Segment vehicle and panel where model supports. Preserve labels `unknown_panel`, side confidence and manual correction. Vehicle viewpoint (front/rear/left/right/oblique) distinct from camera label. Panel applicability from body type plus reviewer.
4. Compute per-panel exposure, occlusion, cropped boundaries and sharpness; flag artefacts. Build view-level and panel-level coverage with evidence provenance. Best frames selected by quality and incremental spatial coverage; retain all originals and permit inspector override.
5. ANPR: locate plate inside target ROI/mask, crop from original, correct perspective when corners reliable, OCR multiple variants on separate copies. Normalize whitespace/hyphens/case while preserve raw; use Indian registration patterns as soft validation (including BH, temporary/nonstandard/foreign patterns), never invent missing characters. Track per-character/candidate evidence; consensus only within verified session. Background plate forbidden; unknown or conflict prompts manual correction/temp ID. Plate not identity key. Make/model/colour/body type nullable and source human/model/unknown; no guessed exact model.
6. Damage inference only if real model loaded. For usable panel regions, analyze native-resolution crops/overlapping tiles; map all predictions to original coordinates; nonmax suppression/instance fusion within same image, class-specific thresholds versioned. Include quality flags, mask/box, panel, provenance. No prediction in fully clipped area is not negative evidence. Handle glare, seams, reflected text and red spots as hard negatives. Unknown anomaly is separate candidate region/score, not classified damage.
7. Cross-frame fusion: associate same panel and local defect by validated registration/feature matching, temporal continuity, class/shape; maintain linked observations. Require strong alignment before dedupe; ambiguous observations remain separate for review. Compare motion relative to panel for reflections; do not reject single-frame true defects solely due to no second view. No 3D measurement.
8. Severity and size: reviewer selects minor/moderate/severe or unclassified, small/medium/large/extensive/unknown. Candidate suggestions only with calibrated panel-relative rubric; store rationale and basis (`visual_extent`, `reviewer`, `model_assisted`). No mm or repair cost. Unclassified allowed with reason.
9. Draft: coverage states, confirmed/possible findings, model capability, quality warnings, source grouping confidence, review queue. Failed/unsupported model yields explicit stage not-run, not empty success. Inspector can add, edit, merge/split findings, reject with reason; preserve original prediction and revision history.

## 5. Performance and resources
M2 8GB unified memory: single vision worker, batch 1, lazy models, unload idle models, bounded decode cache, avoid retaining full image tensors, no concurrent training, CPU fallback. Benchmark CPU ONNX first, optional CoreML provider, PyTorch MPS with supported operators; record actual provider and fallback. No assumption of acceleration or compatibility with exact user-reported OS. Evaluate 640/960/1280 input for damage crops, not arbitrary upscaling. Full-frame quality every frame; expensive analysis selected by coverage; cap resource use and report unprocessed areas. Measure wall time after final image including queue and session wait, RSS, system memory pressure/swap, cold/warm start, stage latencies, throughput and failure rates. Processing overlaps capture. If 30s not met, optimize actual bottleneck or provision hardware; never omit required panels silently.

## 6. Training and promotion
Offline separate runner, data authorization and dataset version required. Trigger from approved annotations count (provisional 200, configurable); verify diversity/minimum positives per class and negatives, then manager approval to schedule; do not train on 20 unlabeled images. Model candidate evaluation on frozen vehicle-disjoint holdout, compare per class and conditions; manager sign-off and admin activate atomically; in-flight runs retain pinned version. Rollback retains previous version and manifests. No model retraining during operational capture on 8GB Mac. See DATASET_STRATEGY and MODEL_EVALUATION.
