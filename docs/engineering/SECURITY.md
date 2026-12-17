# Security, privacy and authorization

## Scope and threat model
Single-site private LAN, local accounts initially, restricted evidence. Vehicle plates and captured people may identify individuals; treat originals, OCR, reports and training derivatives as sensitive. India deployment: privacy owner must verify applicable Digital Personal Data Protection Act/Rules and commencement, service-centre notices, lawful processing, retention and rights handling before live use. This is an engineering specification, not legal approval. User approved internal training only with appropriate authorization, not blanket reuse of all images. No external API uploads, telemetry containing images, public cloud storage or model-sharing by default. Confirm permission for actual source files and training scope before use.

| Threat | Required controls |
|---|---|
| Unauthorized report or image access | Server-side role+resource checks on every endpoint, private artifact streaming, no public filesystem or CDN URLs |
| Password theft/session hijack | Argon2id hash, opaque random session token stored hashed, Secure/HttpOnly/SameSite cookies in HTTPS, idle/absolute expiry, revoke on reset/logout |
| CSRF, injection, XSS | CSRF token + origin checks for unsafe cookie requests, parameterized SQL, output escaping, strict CSP, no untrusted HTML, formula escaping on CSV/XLSX |
| Malicious image/path | Magic/decode validation, limits, safe filenames, no symlink traversal, allowlisted source roots, non-executable storage, sandbox or restricted decode worker, patched libraries |
| Malicious model | Trusted source, checksum/license record, avoid arbitrary pickle/checkpoint execution, admin-only registry, no arbitrary URLs, no automatic download at runtime |
| Race/lost edits | Version checks, transactions, session lane lock, immutable approved snapshot, append audit |
| Insider access or leakage | Least-privilege roles, scoped export, training authorization separate from review, log access and approvals, redaction for training where possible |
| Disk failure/tampering | Encrypted disks/backups, hashes and restore checks, access-controlled service users, immutable evidence policy, audit retention |
| Network share outage | Read-only service account and mount, no writes to source, scan reconciliation, safe retry, health alert |
| PWA cache leakage | Cache only public shell assets, no-store for API/images/reports, clear query/canvas state on logout, offline approval blocked |

## Roles and permissions
| Action | Operator | Inspector | Manager | Admin |
|---|---|---|---|---|
| View scoped inspections/evidence | yes | yes | yes | yes (audit) |
| Import, assign, start/end, split/merge unapproved | yes | yes | no | only with operator role |
| Edit vehicle metadata before approval | yes | yes | no | only with operational role |
| Create/modify finding and verify coverage | no | yes | no | only with inspector role |
| Approve inspection/amend | no | yes | no | only with inspector role |
| View/export approved reports | scoped | yes | yes | yes |
| Approve annotations | no | yes | no | only with inspector role |
| Freeze/export authorized datasets | no | no | yes | yes |
| Approve model/training | no | no | yes | no unless manager role |
| Register/activate/rollback approved model | no | no | no | yes |
| Configure sources/cameras/retention/users | no | no | no | yes |
| Read restricted audit | no | own review history | yes | yes |

Explicit multi-role grants are audited. For production model promotion, proposed separation of approver and activator as different accounts; if one person must hold both roles, obtain manager sign-off for exception. Site scope even single-site to prevent accidental future leak. No hardcoded admin password; first-admin CLI reads password via prompt, never logs. Login rate limit, account lock/throttle, reset flow audited, disable inactive accounts, integration tokens hashed/expiring/revocable. Local localhost dev may use HTTP with explicitly dev-only cookie settings; LAN production must use TLS. Default bind 127.0.0.1 in dev. No direct DB or inference worker ports on LAN.

## Data governance
Record source authorization, purpose, scope, approving person/reference, date, expiry/revocation. Inspection authorization separate from training. Unknown sample label not approved data. Training export checks active authorization and label approval; redact plates/faces/background private details where not needed; preserve mapping provenance under restricted access. Do not use generative redaction that could alter damage; use opaque masks outside required region. Original evidence not overwritten. Store photos and plate text in private paths/database; encrypt full disk and backup; consider field-level encryption of plates if client requires search trade-offs. Never log raw OCR, credentials, images, access tokens, full user-upload paths. Use request/entity IDs.

Retention config by originals, derived masks, reports, audit, backups, training versions. Proposed dev default 90 days originals with automated deletion disabled pending actual policy. Dry-run list and bytes, explicit authorized execute, hold/linked approved reports and dataset dependency checks, transaction/tombstone, storage purge and verification, audit. Revoked training authorization blocks future export and triggers review of existing datasets/models; do not claim removing an image retroactively untrains a model. Client determines remediation. Backup expiry and restore restrictions apply. Maintain privacy request workflow with admin record; do not promise legal compliance without review.

## Operational checklist
- TLS reverse proxy, trusted LAN only, firewall, nonroot Linux containers, separate source read-only mount and writable evidence volume, secrets in permissioned env/secret files (not Git).
- Dependency lock and vulnerability scan, SBOM, reviewed code/weight/data licenses and checksums, no unknown binaries. Apply updates through test/staging.
- Audit actor/time/resource/action/reason/changed fields with restricted read; append-only application policy not cryptographic tamper proof; export signed manifests or immutable backup if required.
- Incident procedure: restrict source access, revoke sessions/token, preserve logs and evidence, notify authorized privacy/IT owners, assess affected data, restore or patch; client determines reporting obligations.
- Test IDOR on images/reports/SSE, CSRF, XSS, path traversal, oversized/corrupt files, password brute force, formula injection, unauthorized model activation/export, rollback and retention hold. See TEST_PLAN.
