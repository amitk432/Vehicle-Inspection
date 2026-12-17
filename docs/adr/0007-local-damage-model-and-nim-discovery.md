# ADR 0007 · Local damage model (evaluation) and NIM model discovery

Date: 2026-12-15 · Status: Approved by user ("Both": add a model now for personal use, and plan clean training)

## Context
There is no permissively licensed car-damage model. Every public candidate is an Ultralytics YOLO fine-tune, so its weights are AGPL-3.0, and most are trained on CarDD, which is non-commercial research only. The user's use is personal.

## Decision
- **Model.**
  - File: `damage-yolo11m-neg-int8.onnx`, from `sosa123454321/cekicin-damage-yolo11m-neg-onnx`, pinned to revision `ee27c255…`. SHA-256 `8ce4fd14…4e75c`, 20.6 MB, int8.
  - It is fetched and hash-checked by `backend/fetch_models.py`.
  - Format: ONNX only. No pickled checkpoints.
  - Classes: dent, scratch, crack, glass shatter, broken lamp, flat tyre. There is **no paint-fade class**.
- **Use.**
  - `damage_scan` is a per-car worker job. It runs automatically after a car's photos change, and also from the **Local scan** button on the car page.
  - It runs on vehicle crops: letterbox to 640, then NMS. The threshold is 0.25; lamp and tyre need at least 0.6.
  - Each detection becomes a finding with status `proposed` and origin `local`. It stores the raw, uncalibrated score (new `findings.score` column, migration 0002). Severity is `unrated` and panel is `unspecified`; the model grades neither.
  - Proposals block approval until an inspector decides on each one.
  - A rescan does not re-propose a box overlapping a finding that an inspector already confirmed or rejected.
- **NIM model list.**
  - Test connection now lists `/v1/models` for the user's key.
  - It then probes each chat model with a red test square. A model is kept only if it answers "red".
  - The dropdown shows that probed list. The fixed list had two models (gemma-3-12b, cosmos-reason2) that return 404 for this key.

## Evidence (15 Dec 2026, M2 CPU)
- The model produced 37 detections over 103 booth photos, taking about 0.56 s per photo including vehicle detection.
- A visual check of the two highest scores (0.85 "scratch", 0.71 "dent") showed both were reflections on glossy paint. This means false positives are common in this booth. Treat the model as a triage aid, not evidence.

## Consequences and plan
- This model is for personal and evaluation use only. Using it commercially would need an Ultralytics licence and CarDD permission.
- **Replacement plan** (clean licence):
  - Fine-tune RF-DETR (Apache-2.0) on the CC0 Humans-in-the-Loop car damage dataset, which the user requests through the HITL web form.
  - Add booth findings that inspectors confirmed or rejected; export them from Settings → Data as COCO.
  - The rejected reflections are the hard negatives this booth needs.
