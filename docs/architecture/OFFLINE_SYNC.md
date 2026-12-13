# Offline-First Data and Synchronization Design

## 1. Principles

1. Local confirmed writes are durable before the app reports success.
2. The local database is the working store while offline; the server is the central authoritative store after successful synchronization.
3. Every mutation is uniquely identifiable and safe to retry.
4. Network availability is not assumed.
5. Conflicts are explicit; attendance and marks are never silently overwritten.

## 2. Local data

Cache only the minimum data required for the signed-in user's authorized work: assigned classes, rosters, subjects, timetable, relevant academic rules and pending work. Protect local data using platform security controls and encrypted storage where appropriate. Define cache expiry and remote logout/revocation behavior.

## 3. Outbox operation shape (conceptual)

```json
{
  "operationId": "UUID",
  "entityType": "AttendanceRecord",
  "entityId": "UUID",
  "operation": "upsert",
  "baseVersion": 4,
  "clientCreatedAt": "2026-01-01T09:00:00Z",
  "payload": {},
  "status": "pending"
}
```

The actual contract must be versioned and validated. Do not place face images or raw biometric templates in the sync outbox.

## 4. Sync lifecycle

- `pending`: persisted locally, not yet sent.
- `in_flight`: request sent; awaiting server response.
- `synced`: server acknowledged and returned canonical version.
- `conflict`: server detected incompatible concurrent change.
- `rejected`: validation/authorization failed; user action may be required.

Retry transient network/server failures with bounded exponential backoff and jitter. A repeated operation ID must return the original outcome rather than create a duplicate.

## 5. Conflict policy

- Attendance: compare session, student, record version and correction history. Conflicting edits require authorized review.
- Marks: any change after submission/finalization requires explicit correction workflow and audit reason.
- Timetable: published versions are immutable snapshots; edits create a new draft/version.
- Reference data: server updates may refresh local caches; preserve unsynced dependent edits and surface incompatible changes.

Do not use generic last-write-wins for academic records.

## 6. Reliability requirements

- Persist writes transactionally with their outbox entry.
- App restart must not lose pending operations.
- Server acknowledgement must be stored before marking an operation synced.
- Sync must support pagination and resumable batches.
- Expose last successful sync, pending count and unresolved errors to the user.
- Test duplicate delivery, app termination mid-sync, expired tokens, partial batch failure, device clock drift and simultaneous edits.

## 7. Device lifecycle and security

Define what happens on logout, account revocation, device loss, app reinstall and academic-year rollover. Sensitive cached records must be removed or rendered inaccessible when authorization is revoked, subject to safe handling of unsynced work and college policy.
