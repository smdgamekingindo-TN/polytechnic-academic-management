# Project Rules and Engineering Standards

These rules apply to all contributors and automated coding agents.

## 1. Source of truth
- The approved PRD and architecture decision records (ADRs) define intended behavior.
- If implementation conflicts with an approved requirement, stop and raise the conflict; do not silently redefine the requirement.
- Record new architectural choices in `docs/architecture/DECISIONS.md`.

## 2. Change workflow
- Use a feature branch for each independent change.
- Open a pull request with problem, approach, tests, screenshots where relevant, migration impact and rollback notes.
- Do not commit directly to `main` except for explicitly approved repository administration fixes.
- Keep pull requests focused and reviewable.

## 3. Quality gates
- Flutter: format, analyze, unit/widget tests and relevant integration tests.
- API: formatting/lint, type-check, unit/integration tests and migration validation.
- Database changes require forward migration and documented rollback/recovery approach.
- CI must pass before merge.
- Do not disable or weaken a failing test just to obtain a green build; explain and fix the underlying issue.

## 4. Security and privacy
- Never commit API keys, signing keys, passwords, tokens, production database URLs or personal student data.
- Never use real student records in automated tests or screenshots; use synthetic fixtures.
- Do not log face images, face embeddings, access tokens or sensitive personal data.
- Biometric features remain disabled until the privacy/security release gate is approved.
- Enforce authorization on the server for every protected operation.

## 5. Data integrity
- Use stable UUID identifiers; do not rely on names or list positions as keys.
- Attendance and marks mutations must be auditable.
- Offline writes must use idempotency keys and durable local storage.
- Never silently overwrite conflicting attendance or marks records.
- Store timestamps in UTC and render in the configured local timezone.
- Use database transactions for multi-record operations that must succeed or fail together.

## 6. API and code conventions
- Use TypeScript strict mode in the API.
- Validate all external input at API boundaries.
- Keep business rules in domain/service layers, not UI widgets or route handlers.
- Use versioned API contracts and explicit error codes.
- Avoid microservices until measured scaling or organizational needs justify them.

## 7. Definition of done
- Requirement and acceptance criteria are addressed.
- Tests cover normal, boundary, failure and offline/retry behavior where applicable.
- Authorization and audit behavior are tested.
- Documentation and migrations are updated.
- No secrets or real personal data are included.
- CI passes and the PR has been reviewed.
