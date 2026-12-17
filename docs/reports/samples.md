# Local sample inventory (`QCD Images/`)

Booth test fixtures reside in `QCD Images/` at the repository root (excluded from Git). Previously duplicated copies under `data/samples/` were removed during the December 17 cleanup ([ADR 0009](../adr/0009-repo-cleanup-and-modular-structure.md)).

## Summary (verified 17 December 2026)

- **Location:** `QCD Images/` (mounted read-only at `/watch` in `docker-compose.yml` and used by `backend/tests/conftest.py`).
- **Count:** 103 single-frame JPEG files (`1920×1080`), 24,751,610 bytes total, 101 unique SHA-256 hashes (two duplicate byte pairs exist across numbered filename copies; each capture event stays distinct in the database).
- **Camera prefixes:** 4 corner booth cameras (`FrontLeft`, `FrontRight`, `RearLeft`, `RearRight`) plus unmapped filenames. No ICC profiles or EXIF capture timestamps are present.
- **Studio full-run baseline (15 December 2026):** Processing all 103 images produced 6 plate-keyed vehicle groups (`8095441`, `GE2W3M`, etc.), 18 auto-assigned frames, 18 frames with similarity/near-plate suggestions, and 67 plate-less views requiring manual assignment (see [implementation status](../implementation-status.md)).

## Earlier 24-file WebP feasibility baseline

File-level properties and near-white measurements of the original 20 named WebP files and 4 WhatsApp WebP samples are preserved in [IMAGE_FEASIBILITY.md](../vision/IMAGE_FEASIBILITY.md). No JPEG hashes in `QCD Images/` match the earlier WebP hashes.

These samples are unlabelled engineering fixtures with unknown ground truth. Do not claim model precision/recall or use unknown frames for model training without recorded data authorization.
