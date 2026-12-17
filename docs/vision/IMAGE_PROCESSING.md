# Image processing and evidence specification

## 1. Decode and geometry
Accept single-frame WebP, JPEG, PNG; inspect magic bytes and actual decoder format, dimensions, decompression limits, ICC and EXIF orientation, reject animations/multi-frame files unless explicit future support. Provisional 20 MB/file, 24 MP decoded, batch limit 200 files/1GB (configurable with streaming). Preserve byte-exact original and SHA-256. Decode to canonical oriented RGB/sRGB where profile available; record original-to-canonical transform, no destructive writes. Display original-equivalent oriented image, masks and boxes in canonical source pixel coordinate system, use explicit original/oriented width/height and transform. No silently resized evidence. Use thumbnails for gallery, full-res endpoint for review. Derived crops store source asset/hash, bbox, resize/pad/rotation/lens parameters, algorithm/config version. Inverse map outputs; validate within bounds; noninvertible transform not acceptable for evidence overlay.

## 2. Quality metrics
| Metric | Definition and use |
|---|---|
| Near-white proportion | count all RGB channels >=250 / total pixels; full frame plus panel mask; not exact clipping |
| Near-black proportion | count all channels <=5 / valid pixels; flag dark low-detail regions, not black paint itself |
| Channel clipping | per-channel fraction at 0/255; sensor clipping cannot be established from compressed pixels alone |
| Sharpness | variance of Laplacian on grayscale, fixed scale or normalized ROI; camera-specific threshold calibrated; texture confounds |
| Local contrast | percentile range P95-P5 and robust tile variance; avoid treating smooth paint as blur automatically |
| Occlusion / crop | panel intersects frame boundary or obstruction mask; uncertain coverage marked partial |
| Glare | near-bright compact/elongated regions, saturation, gradient and temporal behavior; not proof of defect |
| Target occupancy | mask area and overlap with camera ROI; include foreground partial vehicles |
| Novelty | pHash/SSIM for candidate redundancy only after ROI/registration; add incremental panel evidence |

Record raw metrics and thresholds, quality version, ROI type `full_frame` or `panel`, masks and warning codes. Quality statuses `usable`, `partial`, `poor_quality`, `unknown`; not binary damage decisions. Sample measurement threshold >=250 is fixed for reproduction, but operational thresholds must be calibrated per camera/paint/region; whole-frame metrics biased by lights/floor/background. Prefer a visible high-quality subregion over rejecting whole frame. Show warning overlays with toggle and accessible textual reason.

## 3. Camera profiles and frame selection
Per camera registry: alias/parser, ROI polygon in normalized coords, typical movement/entry/exit, optional reference empty background, lens calibration matrix/distortion and resolution, exposure/blur thresholds, allowed viewpoints, timestamps, version. Without known lens calibration, skip undistortion and mark geometry approximate. Use OpenCV calibration only from authorized calibration data; cannot change fixed camera installation. Background subtraction may support target presence only; parked vehicles and moving lights can confuse it. Confirm camera with filename/manual mapping; visual classifier fallback only with confidence and review. Determine camera ordering within known session. Use frame indices only within camera/session; file observed timestamp separate. Missing index warning not proof of missing capture.

Selection algorithm: (1) generate candidate quality and panel coverage masks; (2) score by sharpness/visibility/exposure/novelty; (3) greedy choose highest incremental usable panel coverage with configured maximum and allow additional frames for unique evidence; (4) keep uncertain candidates accessible and report unprocessed regions when budget exhausted. Never fixed six frames if coverage inadequate. Persist selection reason and model run, allow inspector to add rejected frame. For 4×30s example 120 frames; six per camera gives 24 selected images (illustrative 80% reduction, not validated). Tiles may increase number of inferences.

## 4. Panel crops and tiling
Crop original oriented image to panel bbox plus margin (provisional 5–10%); maintain mask context to avoid confusing seams with scratches. For large crop, overlapping tiles (proposed 20% overlap, benchmark 640/960/1280) include edge padding; output map from tile-local coordinates through inverse resize and crop offsets. Merge within same source image by class-aware IoU/mask overlap and edge consistency. Thin scratches can have low bbox IoU: use line/mask proximity with validated thresholds. Never use overlap fusion across distinct frames without alignment. Persist both mask artifact and source bbox; display image at native pixel resolution. Keep interpolation details for preprocessing and nearest-neighbor mask geometry. Do not hallucinate detail with generative super-resolution.

## 5. Reflections, red spots, and clipped pixels
Bright red point-like artifacts visible in white SUV sequence; origin unknown. Candidate flag via HSV wrap-around red ranges, local brightness, connected component size/shape, temporal alignment; no automatic removal or exclusion of all red pixels (red paint/tail lights/real damage). Specular highlight flags may use bright low-saturation regions and temporal variability relative to panel, but clipping can mask real damage. CLAHE on luminance optionally for diagnostic view/OCR, not replacement evidence; do not treat contrast-enhanced features as proof without original comparison. Tone adjustments are reversible display preferences or separately versioned derivatives. Use known negatives: door seams, handles, fuel flap, wheel spokes, reflections, projected dots, shadows, badges, dirt, water, compression, design creases. Save hard negatives in approved dataset. Record uncertain/poor quality and request manual close-up evidence.

## 6. Multi-frame matching
Compare only within a confirmed/provisional same vehicle grouping; ORB/AKAZE + RANSAC or optical flow for overlapping local panel patches, reject poor inlier count/reprojection or nonrigid/reflective mismatch. Different viewpoints and curved panels invalidate planar homography; fall back to inspector matching. Store registration confidence/method, no global stitched car promised. Link observations to a finding; never delete originals. Multi-view evidence may support persistence but a real defect may be visible in only one angle. Cross-session damage comparison out of scope.

## 7. Acceptance
Byte hash unchanged; missing frames flagged; original/derived toggle; crop transform round-trip within one pixel for integer affine transforms (test non-linear with agreed tolerance); panel saturation measured independently; selected-frame evidence traceable; red spots/normal seams not automatically confirmed damage; unsupported model outputs explicit; manual override audited. Reproduce measured input findings in IMAGE_FEASIBILITY with actual code and report; no fabricated image labels.
