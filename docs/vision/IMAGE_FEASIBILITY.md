# Image feasibility report | Direct file inspection

**Measured on 12 December 2026.** Basis: 20 named WebP images in the latest batch and four earlier WhatsApp WebP samples. Files inspected with Pillow and NumPy, original byte hashes and WebP RIFF chunks. This is file-level and visual feasibility, not an AI inference benchmark. No damage labels or live stream available. Do not infer all 20 images are from the same inspection (user unsure).

## 1. Verified file properties
| Metric | 20 named images | 4 earlier WhatsApp images |
|---|---:|---:|
| Resolution | 1920×1080 | 1600×900 |
| Aspect ratio | 16:9 | 16:9 |
| Format | single-frame lossy WebP (VP8) | single-frame lossy WebP (VP8) |
| Total bytes | 1,267,938 | 274,148 |
| Mean kB (decimal) | 63.397 | 68.537 |
| Min/max kB | 41.072 / 75.076 | 60.734 / 74.330 |
| Distinct SHA-256 | 20 | 4 |
| EXIF capture metadata | absent | absent |
| ICC profile | present | present |

All 24 files have distinct hashes. RIFF chunks VP8X, ICCP, VP8; no EXIF or XMP capture timestamps. Pillow decoder timing fields are not camera timestamps. Filesystem upload modification times are not verified capture times. Compression quality setting unknown. Measurements are on decoded RGB as delivered, without ICC conversion for this diagnostic; operational pipeline can record a separate colour-managed metric version.

## 2. Camera grouping and exposure
| Source prefix | Count | Frame indices | Mean near-white % |
|---|---:|---|---:|
| FrontRight | 10 | 20–29 | 15.84 |
| RearLeft | 10 | 02, 03, 05–12 | 0.30 |

Frame 04 is not present in supplied RearLeft sample. Unknown whether omitted in download or capture. Prefix and numeric suffix observed; live global filename uniqueness user-confirmed but untested. No verified alignment across cameras, session IDs, camera timestamps or complete entrance/exit sequence. Source camera label != actual vehicle panel. Dynamic registry and unknown mapping required.

## 3. Per-file inventory
Near-white % = pixels where R, G and B are each >=250 divided by all frame pixels ×100; not exact sensor clipping, includes white paint, lights and floor. Exposure averages are mean of per-frame ratios. SHA-256 of untouched bytes.

| Filename | Bytes | Size | Near-white % | SHA-256 |
|---|---:|---|---:|---|
| `FrontRight-20.webp` | 56,986 | 1920×1080 | 18.87 | `1ca741dbd2ed695bd4ddd86647000e8fb2010c8d164e2aca14275e4a316c728f` |
| `FrontRight-21.webp` | 61,082 | 1920×1080 | 16.79 | `79ac755e2356d16e334be4538e7c40e7601c3309ff5dd061e5bce4d98041c1a3` |
| `FrontRight-22.webp` | 64,348 | 1920×1080 | 15.27 | `afd765dd3dd1fab0ae32a84ead9ac1da8e13b1f0e779251e542f79ce79b6f055` |
| `FrontRight-23.webp` | 65,810 | 1920×1080 | 15.00 | `1b668737b2f4e4cd52468b352369292727955d8bd899b1f946f7eea7423e7e6b` |
| `FrontRight-24.webp` | 65,104 | 1920×1080 | 14.41 | `cba4488302897d05665f26957b7d50dc864cdf696e1ac56e567c81f6dfd443b8` |
| `FrontRight-25.webp` | 66,696 | 1920×1080 | 15.12 | `a4ec2914457a3d138ad4a56f6db9c300993679722e81fda94eb8fac9385b99cd` |
| `FrontRight-26.webp` | 71,470 | 1920×1080 | 15.82 | `aef86bc084742dfebf59c206e11891ab827697c40ad126963a1a4853ba1db6f6` |
| `FrontRight-27.webp` | 75,076 | 1920×1080 | 15.43 | `5daf6e53099ebc16d069bf214e23c20a05b4769bbf7073d6951ad29febc02480` |
| `FrontRight-28.webp` | 74,452 | 1920×1080 | 15.88 | `25991da0ce987c8fadfdcb28c14fa11e549ad5f58b1fbd8e7826f19c4d7037b0` |
| `FrontRight-29.webp` | 74,874 | 1920×1080 | 15.79 | `40fbf931a213a594bdc6d6d694bc1424a28471ccf10f7364be778d1298cd9c7c` |
| `RearLeft-02.webp` | 73,364 | 1920×1080 | 0.36 | `46781aa6ff61309460985545ccad1d74f6707d7079cfd315a8d195509ae5da3c` |
| `RearLeft-03.webp` | 73,502 | 1920×1080 | 0.42 | `2d8ae890b16bc20a67aa0054280c7e6340506e7575053cfb8d39ff5e21e17af8` |
| `RearLeft-05.webp` | 65,398 | 1920×1080 | 0.34 | `c04c5325801445f354e742cc52140398c408155f350e76ed998e9f200cef198a` |
| `RearLeft-06.webp` | 57,534 | 1920×1080 | 0.22 | `51f5eba0ad936d5afcef3f49e41f128622d0b931cf700d690740b2ea78d60967` |
| `RearLeft-07.webp` | 61,472 | 1920×1080 | 0.25 | `bee7d508aadf928b48d9bf7a536a330af5d9fb0a76239ada05ecc337034a186b` |
| `RearLeft-08.webp` | 64,392 | 1920×1080 | 0.55 | `7a6d48cd29eb65f4210bbbf28f361330f69cf88bb2dd4019a7c95d5f5f8ca870` |
| `RearLeft-09.webp` | 62,990 | 1920×1080 | 0.48 | `d4ebcf20d550e42171d4cf2e1353e81aeefd697c0dad902f6dcc9072be918def` |
| `RearLeft-10.webp` | 50,606 | 1920×1080 | 0.15 | `f3caefc6cdc2d168a0889c83fc039e2b41a92553dc08fb3c294adb6af7e33061` |
| `RearLeft-11.webp` | 41,710 | 1920×1080 | 0.11 | `856f5818c90887ff382653b1d34168595af41c8cbdfdf7f42c177713121b82eb` |
| `RearLeft-12.webp` | 41,072 | 1920×1080 | 0.11 | `797c2d0f18625ff54cb8c4f87841afd3ec6e44b756f9b9f7bdfa8f8b53058e1d` |
| `WhatsApp Image 2026-12-12 at 12.35.46 (1).webp` | 69,886 | 1600×900 | 25.48 | `840c001eabb9045f92ad4f8bc69cb281aeb765c996fbec3eac241cebea588017` |
| `WhatsApp Image 2026-12-12 at 12.35.46.webp` | 74,330 | 1600×900 | 25.02 | `048a3139ebb506c36c7153c1e9e0332084ba25707697da5a26c0bddf3f999f6d` |
| `WhatsApp Image 2026-12-12 at 12.35.47 (1).webp` | 60,734 | 1600×900 | 15.22 | `73bc81dbd48a14c0cf1323f5e6e986c50f89dc1e7c447533fe786f2ecaece9cd` |
| `WhatsApp Image 2026-12-12 at 12.35.47.webp` | 69,198 | 1600×900 | 24.18 | `e6859c677d0f375c7e5a3da0c9d20d58133d0c8b69c24af902e1d35298c57aab` |

## 4. Visual observations and implications
- FrontRight sequence: white foreground vehicle rear-side quarter progressively leaves frame, large bright white paint areas and cropped rear wheel/bumper, parked cars behind. Later frames have limited target surface. No target plate visible in these 10. Strong brightness can obscure fine defects; whole-frame near-white not exact panel quality.
- RearLeft sequence: white foreground vehicle enters progressively, front fender/wheel/front door visible in portions; dark wheels and lower surfaces, reflections and red point-like light spots on body/wheel. Apparent source of red spots unknown; flag as candidates, not proven damage or equipment type. Normal panel seams/handles/curves can resemble scratches. No target plate visible in these 10. Parked cars behind could cause false vehicle/plate association. Neither group provides complete required coverage.
- Earlier 4 images: visually appear to show one dark BMW-style SUV and a dark sedan in multiple positions (not verified exact models or identity). Bright headlamps/ceiling reflections, wide angle and background cars; front plate visible in some but oblique/blurred. These are not confirmed Indian plate examples; do not use for ANPR accuracy. No complete front/rear/left/right sequence.
- No confirmed damage or verified undamaged labels in supplied data. Cannot reliably identify a specific true dent/scratch or certify absence; large defects potentially visible where usable, small scratches and shallow dents particularly difficult with fixed lighting/compression. Need complete sequences from every camera, known damage and clean panels verified by inspector, actual vehicle grouping, capture timings and camera ROI profiles. Minimum detectable size, true ANPR accuracy, per-class accuracy and latency remain deferred.

## 5. Reproduction procedure (to implement as `make inventory`)
```python
from pathlib import Path
from PIL import Image
import hashlib, numpy as np
for f in sorted(Path('data/samples').glob('*.webp')):
    raw = f.read_bytes()
    with Image.open(f) as im:
        rgb = np.asarray(im.convert('RGB'))
        bright = 100 * np.all(rgb >= 250, axis=2).mean()
        print(f.name, im.size, len(raw), round(bright, 2),
              hashlib.sha256(raw).hexdigest(), len(im.getexif()), im.n_frames)
```
Use actual parser and decode validation in implementation. Current report does not measure sharpness, panel-level exposure, model performance, capture rate or session duration; those are POC tests. No original photos included in package. Record exact files present on Mac and compare hashes before replay; changed bytes mean different input, not a failed algorithm.

## 6. Capacity illustration
Assuming 4 cameras at 1 FPS each, 30 s/vehicle and 100 vehicles/day, 120 images/vehicle, 12,000/day. At 63.397 kB mean: 7.608 MB/vehicle, 0.761 GB/day, 22.82 GB/30d, 68.47 GB/90d, 136.94 GB/180d, 277.68 GB/365d raw. Estimates exclude derivatives, backups, model/data storage, free space. Capture duration and per-camera rate not verified; hardware and retention require real traces.
