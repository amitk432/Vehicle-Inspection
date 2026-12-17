# Security & Privacy Testing Guide

## 1. Mandatory Release Blockers (P0)

1. **Privacy Fail-Closed Gate (`TC-PRIV-001`)**: Requests to `/api/images/{id}/file?variant=redacted` must return HTTP `409 Conflict` whenever `plates_checked=0`.
2. **Outbound NIM Crop Inspection (`TC-PRIV-002`)**: `MockNimServer` intercepts every outbound payload and verifies full-resolution originals are never transmitted and dimensions are clamped (`<= 1024px`, `<= 180 KB`).
3. **Unauthenticated Evidence Denial (`TC-PRIV-003`)**: Original, thumbnail, and redacted routes return HTTP `401` without an authenticated session.
4. **Encrypted Keys (`TC-PRIV-002`)**: User NIM API keys stored in `user_settings.nim_api_key_enc` are Fernet-encrypted at rest and never appear in plaintext inside SQLite or DOM.

## 2. OWASP & RBAC Probes (`tests/security/`, `tests/authorization/`)

- Verifies `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `X-Request-ID`, `Cache-Control: no-store`.
- Verifies CSRF header enforcement (`x-csrf-token`) and strict `Origin` header validation on mutating requests.
- Verifies complete role hierarchy (`viewer < operator < inspector < admin`) server-side and validates non-implemented `"manager"` role rejection (`422`).
- Scans repository source and generated test artifacts for leaked secret patterns and strips local sensitive paths before CI archival.
