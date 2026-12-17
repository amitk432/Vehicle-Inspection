# 0004 · Interactive damage mapping and experimental local OCR

12 December 2026 · Development only

## Scope

The user brought the generic 3D view forward from Later and requested GSAP across the application. The approved roadmap still governs inspection outcomes, automation and production gates. The frontend uses GSAP 3.15.1, @gsap/react 2.1.2 and Three.js 0.187.0. The four local [GSAP skills](https://github.com/greensock/gsap-skills) under apps/web/.agents/skills provide project guidance. See [package metadata](../reports/dependencies.md) and the [GSAP license](https://gsap.com/standard-license) before distribution.

The fastback is original parametric geometry. Generate its public fallback from apps/web using `node scripts/render-car.cjs`. WebGL 2 renders on interaction, resize and animation. The viewer caps pixel density, suspends drawing outside the viewport and respects reduced motion. A fallback image preserves the reference view without interactive placement. The model does not reconstruct a particular vehicle. Reference rings and shapes encode category and approximate location only.

## Human review

An owner with operator or inspector access may set a rectangular foreground and human identity for a finished inspection. An inspector may request OCR and add or withdraw human marks. Changes require a session, CSRF token, revision check and reason. Review data is scoped to inspection membership revision. A regroup, split or merge requires fresh review. Historical rows remain in the database. Active marks lock the associated target against replacement. Separate identity corrections preserve the target. Nothing here approves an inspection.

Image coordinates are pixels on the EXIF-oriented original with a top-left origin and exclusive right and bottom bounds. A human mark stores an image pixel and an independent point and unit normal on fastback-1. Human confidence is null. The server validates membership, bounds and numeric ranges. It does not reconstruct mesh intersections or guarantee correspondence between surfaces. The model cannot establish size, damage severity or coverage.

## Camera configuration

An optional private local file at data/db/camera-profiles.json holds an array of records with unique camera_code, positive version, oriented width and height, and zone as at least three normalized [x,y] pairs. Optional viewpoint accepts front, rear, left, right, oblique or unknown. This is local file configuration for development. No site zones are supplied. Operators see a dashed guide only on matching camera and resolution. Profiles are snapshotted at target confirmation. Missing, invalid and mismatched profiles leave manual review available. Calibrated optics, tracking, motion direction and automatic exclusion remain open.

## OCR boundary

Apple Vision revision 3 failed a local CPU smoke. The optional Swift diagnostic can be rebuilt with `make ocr` and is disconnected from application inference. The user approved the existing local Tesseract 5.5.2 English pair solely for experimental inspector-requested crops. See models/manifest.json for local provenance, executable and model digests. No model is activated for automatic detection. The single worker checks both artifacts, verifies source bytes, decodes orientation, crops within the confirmed target and pipes PNG to the pinned CPU executable with a timeout. One single-line pass returns uncalibrated word scores. No OCR content is logged or copied to identity. A successful empty result means the engine found no text. Digest mismatch prevents execution. Lease expiry permits recovery and stale commits are fenced.

Human confirmation is required to exclude background plates. Rectangular containment cannot detect a second vehicle within the selection. Unsupported plate layouts, real-site accuracy, conflict handling, normalization, multiple variants, evaluation and redistribution review remain open. No training, live source, third-party image processing or production deployment was authorized.
