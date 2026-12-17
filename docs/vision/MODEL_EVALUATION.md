# AI evaluation and release gates

## 1. Ground-truth and experiment design
The current 20 named and four earlier images have no known damage truth or full session coverage. Cannot compute precision, recall, minimum detectable size or 30-second runtime from these alone. Measure reproducible file properties and real inference outputs without scoring truth. Obtain complete multi-camera captures, operator session boundaries, vehicle identity and inspector physical inspection + camera-visible annotation. Two reviewers adjudicate ambiguous defects. Label visible defect vs known physical but not visible; report both camera-visible performance and physical misses due to acquisition. Exclude uncertain labels from primary metric with explicit counts; do not label uninspectable region as negative. Freeze independent vehicle-group test manifest before training and threshold tuning; use validation only for selection. No tuning on held-out data. Track camera, colour, body style, defect class/size, glare, clipped/partial, distance and manual-vs-camera source.

## 2. Metrics and definitions
| Task | Metric / denominator |
|---|---|
| Foreground | target vehicle recall/precision and false parked-car assignment per frame; mask IoU; stratify partial vehicle |
| Panel | mIoU per applicable panel on visible pixels, boundary errors, side confusion; coverage status confusion and false usable rate |
| Detection | per-class precision TP/(TP+FP), recall TP/(TP+FN), F1, AP50/AP50:95, mask IoU; report counts and confidence intervals |
| Tiny scratches | mask/line proximity tolerance agreed with reviewer; standard IoU metrics plus documented supplementary metric; report size/contrast strata |
| Inspection-level | confirmed visible defects missed / all verified visible defects; any missed defect per vehicle; false positives per vehicle; detection of damage/no visible damage/incomplete; no counting repeat frames as independent defects |
| Dedupe | correctly merged duplicate observations / true duplicates, false merges of distinct defects, missed merges; never optimize one without other |
| Session grouping | asset assignment accuracy, wrong-vehicle contamination, split/merge rate, missed sessions, end boundary timing and late frames |
| ANPR | plate detection recall, exact normalized string match on readable target plates, character error rate, unreadable/unknown rate and background plate false association; report eligible denominator |
| Attributes | exact class accuracy plus abstention/unknown coverage, separate make/model/body/colour |
| Severity/size | reviewer agreement, macro F1/weighted kappa by ordinal category, unknown rate; no physical dimension claims |
| Anomaly | image/region AUROC/AUPRC plus operating point false positives per vehicle and unknown recall on held-out defect types; no confidence-as-probability assumption |
| Calibration | reliability curves, ECE/Brier for calibrated probabilities; raw scores otherwise |
| Operations | end-to-end latency P50/P95/P99, deadline miss rate, throughput, queue max age, stage failures, peak RSS and memory pressure, review time and corrections |

One-to-one prediction/GT matching by class and mask/box IoU threshold (proposed IoU>=0.5 standard detection measure); report multi-threshold AP. For ambiguous thin shapes predefine alternate metric; do not substitute after results. Cluster bootstrap confidence intervals by vehicle/session, report sample counts and no metric for zero denominator. Compare baseline and candidate on identical held-out data and model/config digest; note coverage and abstention (cannot inflate precision by dropping difficult frames silently). Repeated observations grouped for inspection metric. Confusion matrix, error gallery, representative failures, runtime distribution and environment included.

## 3. Feasibility protocol on Mac
Record OS/build, architecture, CPU/GPU provider, RAM/free disk, dependency/model versions and hashes. Run inventory script over 24 files; verify exact hashes, full-frame near-white fractions, camera parser, missing frame. Label manual ROI or verify actual detector on sample foregrounds, compare CPU ONNX vs optional CoreML/MPS for same inputs, model output parity tolerance and cold/warm latency. Benchmark 640/960/1280 crop inputs on authorized candidate where available, one model at a time. Record actual stage latency, system memory pressure and swap; do not infer benchmark from another GPU. Use replay at 1 FPS/camera with controlled manifest (simulated time, no real cross-camera grouping claim); compare processing selected vs all useful frames; inspect whether coverage lost. Test missing model/failed inference; explicit flags. Save report with commit, hardware, date, dataset manifest and exact commands. No production pass based on unlabelled data.

## 4. Acceptance gates
| Gate | Criteria |
|---|---|
| G0 engineering feasibility | all samples import/hash/parse; real licensed generic detector runs on M2 CPU or documented compatible backend; actual metrics/plots and no fake predictions; review workflow works |
| G1 data readiness | authorized independent vehicle groups, ground truth and sufficient class diversity; reviewer agreement; frozen group-disjoint test, no leakage |
| G2 model candidate | agreed per-class precision/recall, coverage, session, ANPR and false-positive/false-merge limits on holdout; confidence bounds and failure analysis; class-level capability status; no regressions beyond agreed tolerance |
| G3 operational pilot | full camera sequence and source integration verified, target 30 seconds after last frame measured including stabilization/queue/finalization, proposed P95<=30s; every miss flagged; operator sign-off on incomplete flow; reliability/security tests |
| G4 production | signed numerical thresholds, minimum detectable visible size by camera/condition, approved hardware, privacy/retention, backup/restore, monitoring and rollback; manager approval + admin activation |

Earlier proposed 90% damage precision/recall and 98% vehicle recall were planning suggestions, not accepted fixed thresholds; user selected thresholds after feasibility. Fill `thresholds` per task/class and operating conditions in evaluation report with owner/date. If class not validated, keep experimental/manual-only; do not silently claim full scope. Minimum defect size needs measured physical samples and camera pixel scale or controlled reference, not approximate bbox alone. Severity rubric sign-off required.

## 5. Drift and monitoring
Track weekly or configurable review correction rates per class/camera, distribution of quality flags/vehicle colors, false positives per reviewed vehicle, missed defects from human additions, uninspectable rate, session mismatch and latency. Review trends against baseline; changes in fixed lighting/camera cleaning/config can shift distribution. Flag for dataset collection, not automatic training. Candidate approval includes shadow/replay evaluation, rollback criteria and release notes. Roll back on severe regression, new background false assignments, integrity failure or sustained deadline misses; pin existing reports to old model. Human review mandatory regardless of metrics.
