# Premium UI/UX specification

## 1. Design intent & implemented Studio v2.0 theme
Vehicle Inspection Studio (`frontend/`) implements a desktop-first frosted-glass workspace (`globals.css`) supporting `System`, `Dark` (dusk `#17120f` / `#241c17`), and `Light` (morning `#e6e0d8` / `#f3efea`) themes, persistent header navigation (`Dashboard`, `Cars`, `Intake`, `Review`, `Settings`), live queue status bell, `Ctrl/Cmd+K` global vehicle search, accessible focus-trapped modals, and reduced-motion respect. Built with Next.js 16 App Router, React 19, TypeScript, Three.js 0.187.0 (CC0 body-type GLB models painted and scaled to catalogue dimensions with ray-cast severity pins), custom inline SVG icon set, and full-resolution SVG box annotation.

## 2. Studio v2.0 implemented route inventory

| Route | Purpose |
|---|---|
| `/login` | First-admin bootstrap (when DB empty) or local credential sign-in; no self-signup |
| `/` | Dashboard: operator summary, recent inspection tiles, detailed DB KPIs, new-cars calendar, review inbox, 30-day activity small multiples, defect/severity/panel/make breakdowns, system capabilities & disk usage, recent audit feed |
| `/intake` | Chunked drag-and-drop multipart upload with genuine XHR byte progress, live batch status pills, link to watch-folder settings |
| `/review` | Pending cars approval queue, unassigned image inbox grouped by near-plate or SigLIP appearance suggestions, manual bulk assignment, failed/no-vehicle retry |
| `/cars` | Searchable, status-filterable grid of vehicle inspection tiles with colour-coded review state |
| `/cars/[id]` | Full per-car workspace: identity/candidate selector, body type & mm dimension sliders, interactive 3D body viewer with clickable finding pins and camera cones, similarity-deduplicated photo gallery + full-screen photo carousel, compact proposal list + keyboard-driven pop-up reviewer (`←` `→` `C` `R`), full-res box annotator, local YOLO11m / NIM scan / AI second-look triggers, car merge, approval modal, and immutable report links |
| `/cars/[id]/report/[version]` | Printable immutable inspection report snapshot (outcome, confirmed findings, SHA-256 original image manifest, disclaimer) |
| `/settings` | Tabbed settings: `Profile` (name/password/theme), `NVIDIA NIM` (per-user encrypted key + model probe), `Live sources` (watch-folder management + planned REST/S3), `Models` (capabilities & installed ONNX inventory), `Users` (admin role/activation), `Data` (COCO JSON export) |

---

## 3. Target enterprise UI tokens and future screens (reference baseline)
| Token | Light | Dark |
|---|---|---|
| Canvas | #F5F7FA | #0B1220 |
| Surface | #FFFFFF | #111B2B |
| Elevated | #FFFFFF | #172334 |
| Text | #111827 | #F1F5F9 |
| Muted | #475569 | #A7B4C6 |
| Border | #DCE3EB | #334155 |
| Primary | #1D4ED8 | #60A5FA |
| Verified | #047857 | #34D399 |
| Warning | #92400E | #FBBF24 |
| Damage | #B91C1C | #FCA5A5 |
| Unknown | #64748B | #94A3B8 |

Use semantic theme variables; verify contrast (4.5:1 normal text, 3:1 controls/focus) rather than assuming all combinations pass. Primary action filled; destructive requires reason/confirmation; secondary outline; disabled explains why. Font system stack or locally licensed Inter, 14px base, 12px captions, 20–28px page headings, tabular numbers; spacing 4/8/12/16/24/32; radius 8–12px; subtle shadow, no decorative animations. Keyboard focus 2px visible; 44px touch targets where practical; reduced-motion mode; use text+icon/shape alongside colour. Dark canvas independent of theme for image fidelity; overlays adjustable opacity. Local logo asset only, no external fonts required.

## 4. Target app shell (future expansion)
Desktop >1280px: collapsible 220px sidebar, 56px topbar, main content; inspector workspace can full-screen with side panels. Sidebar sections Operations (Overview, Live, Import, Inspections, Review), Evidence (Vehicles, Reports), AI Studio (Dataset, Models, Training), Administration (Sources, Cameras, Users, Audit, Settings). Role-filtered navigation, but backend is enforcement. Topbar global inspection search, site badge, source health/queue, theme toggle, user menu. 768–1279 collapse sidebar and right panel; mobile stacked gallery/read-only details and uploads, no claim of full precision polygon editing on small screen; accessible fallback forms. PWA install prompt where browser supports, manifest/icon, offline shell message; no service-worker caching private images/reports/API, never queue approval offline.

## 5. Target screen inventory and states
| Route | Main layout / key actions |
|---|---|
| /login | Brand, accessible fields, error/rate-limit state, no signup |
| /dashboard | Real KPIs, throughput timeline, confirmed category distribution, incomplete and review backlog, source/model health; date/mode filter, empty state |
| /live | Source status, current lane session, camera cards with latest image (not pretend video), timeline and elapsed time, last received, pending jobs, manual start/finish reason, uncertainty alert, replay indicator |
| /import | Drag/drop multi-file, list name/size/camera/quality, progress per item, invalid error, batch grouping UI, create/select inspection, retry |
| /inspections | Search/filters/status/result/source mode/plate/time, sortable paginated table, review action; show incomplete+damage badge independently |
| /inspections/[id] | Full workspace below; metadata, original images, predictions, coverage, history, review and approve |
| /review | Assigned/unassigned pending review queue, priority by age and uncertainty, filters and claim assignment; no auto-approval |
| /vehicles | Plate/temp ID, attrs and past inspection records, editable via workflow; no automatic previous-damage comparison |
| /reports | Approved/draft/revision state, preview, PDF/CSV/XLSX generation state, download, amendment link; draft watermark |
| /datasets | Authorized eligible annotations, positive/negative/uninspectable, filter, dataset versions, split counts, freeze/export gates |
| /models | Actual capability per task/class, runtime/hash/license/status, model comparison, approve/activate/rollback by role |
| /training | Count trigger and readiness, scheduled jobs, approval, progress/error/eval report; unavailable runner explicitly shown |
| /settings/sources | Allowed path, type/local/network, scan/reconnect, health/last-seen, parser preview, replay mode restricted |
| /settings/cameras | Dynamic registry, sample image, ROI polygon, entry/exit flag, exposure thresholds, aliases, preview/save version |
| /settings/users | Account activation, role grant, reset; permission explanation |
| /settings/audit | Filtered immutable event table, detail diff, restricted export |
| /settings | Branding, English report preview, retention settings/preview, capability configuration, disk and backups status |

## 6. Inspection workspace detailed wireframe
```
┌ inspection ID / vehicle / source / status / coverage / deadline ──────┐
│ left: views + frames │ center: original / overlay / compare │ findings │
│ camera group         │ native-res zoom, pan, canvas          │ filters  │
│ thumbnails + flags   │ bbox / polygon / select / undo        │ severity │
│ missing frame warning│ quality overlay toggle, zoom reset   │ evidence │
│ panel selector       │ image index, source and model         │ decision │
├──────────────────────┴───────────────────────────────────────┴──────────┤
│ coverage vehicle map / verification checklist / notes / approve button │
└─────────────────────────────────────────────────────────────────────────┘
```
Left 240px, centre flexible, right 320px (collapsible); bottom 2D panel map, timeline and status. Clicking finding selects evidence frame and zooms to region; panel selects corresponding frames and finding list. Original/AI/quality toggles, mask opacity 0–100%, side-by-side same source synchronized zoom (cross-view only if user chooses). Display actual pixel dimensions and crop provenance. Overlay transforms use canonical source coords; zoom/pan/resize do not change stored geometry. Keyboard: +/- zoom, 0 fit, arrows frame prev/next when canvas focused, V select, B box, P polygon, Esc cancel, Ctrl/Cmd+Z undo unsaved edit, Ctrl/Cmd+S save; show shortcut help, do not trap text inputs. Accessible coordinate/label form alternative to drag. Unsaved edits prompt on navigation. Conflict shows latest revision + retry/compare, never silently overwrite. Use original resolution loading on demand, thumbnails lazy, no all-frame full-res memory load.

Finding detail: category, panel, observed shape, severity, size, evidence list, origin AI/human, raw model score explicitly labelled if present, calibrated probability only if validated, model capability, warnings, notes, accept/reject/modify/merge/split. For unsupported model show “AI damage model not available — manual inspection required,” not 0 detections. Unknown anomaly candidate distinct from confirmed damage. Human correction never changes original AI observation. Quality warnings show affected panel/image; inspector can supplement evidence. Panel coverage map pattern/label for not inspected, partial, poor quality, usable, not applicable; separate verified icon, confirmed damage count. Roof out of scope. Vehicle left/right always from vehicle direction, not screen.

Approval modal: reviewer sees vehicle identity state, all applicable panels verified or explicitly incomplete, unresolved findings, capability, reason required for incomplete. Confirm approval locks report revision; button disabled with precise missing requirements, permission check server. Draft vs approved prominent; if damage + incomplete show both, outcome incomplete. After approval show report generation progress/retry and amendment action. No damage-free claim, display “No damage detected in reviewed usable evidence.”

## 7. Loading, error and accessibility acceptance
Skeleton for first load; true queued/processing progress by stage (indeterminate if unknown), no fake percentages. Empty dashboard zero with guidance, no demo records in production. Offline/stale banner + last sync; disable unsafe actions. Ingestion error retry with request ID; unavailable model manual review alternative; duplicate/conflict prompt; low disk warning; permission denied clear. Toast for noncritical actions and inline form errors; screen-reader live regions for state changes, not continuous noise. Focus restored on modal close, escape, labelled icons, semantic table, high-contrast themes, reduced motion. Test desktop 1440/1280, tablet 768, mobile 390; keyboard-only review and WCAG checks. Screenshots at both themes and empty/error/real sample state. No external image sharing or remote analytics.
