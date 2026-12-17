# 0003 · Simulated capture and human-confirmed inspection membership

12 December 2026 · Development scope

## Source boundary

Only the local sample directory is eligible. No request accepts a filesystem path. Each run receives a UUID, a separate replay batch and a private inbox under `data/replay-inbox/<database>/<run>`. The manifest in SQLite records the names, hashes, sizes and planned relative timing. Sorting by parsed camera and numeric frame supplies a deterministic replay order. No cross-camera synchronization, timestamp or vehicle identity is inferred.

One supervised process publishes copies with an fsynced temporary file and atomic no-replace link. The scanner only reads the inbox. Both reuse the existing 30 GiB development reserve. The scanner reconciles the current run at startup and polls while active. Native watchdog notifications are deferred because the package is unavailable locally. There is no live or network watcher. Polling cannot recover intermediate generations that disappear between checks.

For each path, require unchanged device, inode, size, modification and change timestamps for one second, no symlinks, then verify the open descriptor and path before and after reading. Changed bytes receive a new generation. Repeated observations of an unchanged generation reuse the prior event. Content storage remains independent of event identity. The ledger, accepted or rejected item, quality job when applicable and outbox event share a transaction. A restart repeats stability checks. A missing or changed manifest file blocks or fails the run. Inspect the error and restore access or cancel. Cancellation preserves accepted events. Completion describes capture only. Quality jobs may still be running.

## Membership and events

A partial unique index protects each development lane, manual and replay, during collecting and finalizing. This single-site build scopes reads and changes to the initiating account. Only operators and inspectors can assign evidence. Replay launch and cancellation require administrator or operator access. No account gains additional roles during migration.

Frames remain unassigned until a person confirms membership. The replay idle timer defaults to ten seconds since the last membership action. It prompts for exit confirmation and never approves a report. A confirmed additional frame can return finalizing to collecting. A frame added after finish increments the revision and flags the inspection for review. Split and merge preserve an audit trail of affected IDs. Target and source versions must match. An approved or superseded record rejects edits. Membership changes advance the revision used for future review invalidation. Model runs, report snapshots and amendments belong to later phases.

Scoped short SSE responses use Last-Event-ID to resume from the durable outbox. The client refreshes authoritative records and polls as a fallback. The current dev outbox is unpruned. Reconnection after retention and a production retention policy remain open. Queue failures back off for one and two seconds, then become visible after three attempts. A version-checked retry requires the owner's operational role.

## Migration and verification

Stop the existing development processes before applying revision 0003. SQLite rebuilds the batch table inside BEGIN IMMEDIATE, disables foreign keys only on the migration connection and checks references before commit. Downgrade requires restoring a verified backup to avoid accidental deletion of replay records. The test suite uses temporary databases and directories, a 2 GiB test reserve and a separate insufficient-space case. No test changes the application reserve.
