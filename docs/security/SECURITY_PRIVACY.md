# Security and Privacy Baseline

## Identity and access
- Use secure password/session practices and short-lived access tokens with refresh-token rotation.
- Store tokens using Android secure storage; never in plain preferences.
- Enforce role, department, class and subject authorization on every API request.
- Require stronger authentication for privileged administration where feasible.
- Support session/device revocation and account deactivation.

## Data protection
- TLS for all network traffic.
- Encrypt database backups and sensitive fields where appropriate.
- Keep secrets in managed secret stores; rotate them.
- Minimize student data collected and cached.
- Separate biometric templates from ordinary student profile records.
- Never log passwords, tokens, face images, embeddings or full sensitive payloads.

## Auditability
Record actor, action, target, timestamp, device/session reference, reason and relevant before/after metadata for privileged changes to attendance, marks, timetable and user permissions. Restrict audit-log access and protect logs from modification.

## Backup and recovery
- Define backup frequency, retention, recovery point objective (RPO) and recovery time objective (RTO) with the college.
- Encrypt backups and restrict access.
- Test restoration regularly; a successful backup job is not proof of recoverability.
- Define retention and secure deletion for database, object storage, local cache and backups.

## Incident response
Document reporting contacts, triage, containment, evidence preservation, notification obligations, recovery and post-incident review. Rehearse lost-device and exposed-credential scenarios.

## Compliance gate
The college must obtain qualified legal/privacy review for applicable Indian data protection requirements and institutional policies, especially for minors and biometric processing. This document is an engineering baseline, not legal advice or a compliance certification.
