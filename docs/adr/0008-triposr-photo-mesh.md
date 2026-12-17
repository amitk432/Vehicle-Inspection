# ADR 0008 — TripoSR photo mesh per car

Status: accepted (2026-12-15, user chose "AI image-to-3D (TripoSR)")

## Context
The user asked for a 3D model per car "like the actual car". The procedural replica (ADR 0005) only follows the car's dimensions and body type. Getting the real shape takes either photogrammetry or a single-image 3D model. Photogrammetry needs many overlapping views, and the fixed booth gives about 8 angles with large gaps, so it is not viable.

## Decision
- **Code:** TripoSR, vendored at `backend/third_party/triposr` @ 107cefdc (MIT). Local changes are listed in `PATCHES.md`.
- **Weights:**
  - `stabilityai/TripoSR` @ 5b521936b01fbe1890f6f9baed0254ab6351c04a (MIT). `model.ckpt` SHA-256 is `429e2c6b…0ee`.
  - The DINO ViT config comes from `facebook/dino-vitb16` @ f205d5d8.
  - All three files are listed with their hashes in `fetch_models.py`.
- **Checkpoint safety:** the checkpoint is a pickle. The user approved it. It is loaded with `torch.load(weights_only=True)`, so it can only produce tensors and cannot run code.
- **Dependencies:** they are optional and listed in `requirements-3d.txt` (torch, transformers 5, trimesh, scikit-image). Without them, the `mesh3d` capability shows as *missing*, the API returns 422, and the procedural replica stays available.
- **Where it runs:** the `mesh_car` job runs in the AI worker, never in the API, on MPS if available, otherwise on CPU.
  - Input: the car's most complete view (front cameras first, vehicle box clear of the frame edges). It uses the **plate-blurred** derivative, segmented with GrabCut and seeded by the detector box.
  - Output: `derived/meshes/{car_id}.glb` plus a `.json` sidecar with the source image, device, vertex count, provenance and SHA-256.
  - The build is recorded in the audit log (`mesh_built`).
- **Viewer:**
  - "Photo mesh" is the default view when a mesh exists; "Replica" stays as an alternative.
  - The mesh is turned from Z-up to Y-up, yawed so its longest footprint lies along X with the end nearest the source camera at the front, and scaled to the car's length.
  - Pins are placed by panel, as on the replica.

## Limits (measured on the QCD sample, M2 8 GB)
- Time: about 26–74 s per car once loaded; 145 s for the first build, which includes loading the model.
- Quality: one photo means the sides the camera did not see are invented. The minivan is recognisable from the front, with blobby sides. A white SUV in an over-exposed frame segments poorly and gives a poor mesh.
- The mesh is labelled "for locating imperfections, not evidence". Pins on it are indicative; it is never used for measurement or in the report.

## Alternatives rejected
- Photogrammetry: too few overlapping views.
- Paid/cloud image-to-3D APIs: they would mean external image uploads and cost.
- TRELLIS / larger models: too large for 8 GB of unified memory.

## Amendment (2026-12-15)
- The photo mesh is now the only 3D view; the Replica toggle is removed (user request). The dimension body is shown only when a car has no usable photo.
- Source photo: front views first, then the widest clearance between the car box and the frame edges (at least 2 % on every side). The first rule ("largest car") picked cut-off close-ups and produced a shard for the RAV4.
- The cut-out uses the convex hull of the GrabCut blob, so the dark grille, glass and tyres stay in.
- Pins are ray-cast from the dimension body's panel anchors onto the mesh surface.

## Amendment 2 (2026-12-15): superseded in the UI by realistic body-type models
At the user's request, the viewer now shows realistic CC0 body-type models (`frontend/public/models/cars`, provenance in LICENSE.md), fitted to the car's dimensions and paint. They are generic shapes, not the exact make. Exact-make models are usually licence-restricted or need a marketplace account, which the studio does not hold. The `mesh_car` job and its endpoints remain, but nothing in the UI calls them.

## Amendment 3 (2026-12-15): weights deleted
At the user's request, the TripoSR weights (1.6 GB) were deleted to bring free disk back above the 30 GiB reserve, and removed from `fetch_models.py`. The `mesh3d` capability now reports *missing*, and `POST /cars/{id}/mesh` returns 422. The `requirements-3d.txt` packages (torch, transformers, trimesh, scikit-image, omegaconf, einops) and their exclusive dependencies were also uninstalled from `backend/.venv` (1.4 GB → 392 MB); the file stays for anyone re-enabling TripoSR.
