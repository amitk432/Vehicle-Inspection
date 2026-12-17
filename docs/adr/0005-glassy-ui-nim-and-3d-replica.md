# ADR 0005 · Glassy Dashboard v57 UI, Profile NVIDIA NIM Key, and 3D Car Replicas

Date: 2026-12-15 · Status: Approved by user

## Context
The user requested:
1. Adopting the Glassy Dashboard v57 visual design (`https://codexrui.com/components/glassy-dashboard-v57`, `screen-capture.webm`, and reference screenshot) across the web app with Dark, Light, and System theme support.
2. A full-application Dashboard summarizing all inspections, unique cars, imperfections, and activity.
3. Bulk image upload processing to identify car make/model/body type/color and imperfections (scratches, dents, color fades, etc.), rendered onto body-matched 3D car replicas with per-car summaries.
4. Optional NVIDIA NIM Vision API integration (`integrate.api.nvidia.com`) configured via a Profile UI key (encrypted in local SQLite, never `.env`) with license plate blurring before outbound transmission.
5. Staged UI & schema placeholders for future external live/stored image APIs.

## Decisions
- **Deviation from strict offline-only inference:** By explicit user approval, NVIDIA NIM Vision API is supported as an **opt-in** provider when a user enters and enables their NIM API key in Settings → Profile & NVIDIA NIM. By default (`nim_mask_plates = True`), lower-center plate regions are Gaussian-blurred on temporary copies before sending. Offline local Python analysis (`Pillow` + `NumPy`) remains the default fallback when NIM is disabled or unconfigured.
- **Secret storage:** NIM API keys are encrypted at rest using Fernet (`cryptography`) with a local key file (`data/db/.local_key`, `0o600`), stored in `user_preferences.nim_key_enc`, and returned masked (`nvapi-••••1234`) in API responses.
- **3D car replicas:** Instead of heavy photogrammetry, `Showroom` (`apps/web/app/vehicle/geometry.ts`, `stage.ts`) dynamically scales and tints the Three.js vehicle geometry by detected `body_type` (`sedan`, `suv`, `hatchback`, `mpv`, `pickup`, `coupe`) and `colour_hex`, plotting each imperfection at its panel 3D anchor.
- **Database migration:** Added Alembic revision `0005` (`user_preferences`, `car_analyses`, `connector_configs`).

## Consequences
- Existing local-only workflows remain intact when NIM is disabled.
- Live external image connectors (`REST API`, `S3/MinIO`, `SMB`) are represented in UI and schema as `planned` until the user's live API endpoints are provided.
