# Architecture Decision Records (ADRs)

Record each decision with date, status, context, decision, alternatives and consequences. The entries below are initial proposed decisions.

## ADR-001: Offline-first mobile client
- **Status:** Proposed
- **Context:** Classroom internet may be unreliable; attendance and marks must remain usable.
- **Decision:** Flutter client uses local persistence and a durable synchronization queue.
- **Consequences:** More complex conflict and device-security design; better resilience during outages.

## ADR-002: Modular monolith backend
- **Status:** Proposed
- **Context:** Initial deployment is for one college and must be maintainable with limited operational overhead.
- **Decision:** One TypeScript API with clear domain modules and PostgreSQL.
- **Alternatives:** Microservices, direct mobile-to-database access.
- **Consequences:** Simpler deployment; modules must maintain boundaries to avoid a monolith becoming tangled.

## ADR-003: Teacher-reviewed biometric attendance
- **Status:** Proposed; production feature gated
- **Context:** College wants teacher-operated continuous classroom scanning to reduce proxy attendance.
- **Decision:** Face matches create candidates; teacher reviews and submits attendance. No automatic absence for unrecognized students.
- **Consequences:** Requires camera, model, liveness, privacy and fallback evaluation. A scan does not prove full-period presence.

## ADR-004: No student login in initial scope
- **Status:** Proposed baseline from college brief
- **Context:** Source brief lists Admin, HOD and Teachers and says student login is not required.
- **Decision:** Do not build student accounts in the first release unless the college changes the requirement.
- **Consequences:** Student-facing functions remain out of scope initially.

## ADR-005: College-managed email/password authentication
- **Status:** Accepted for the initial authentication foundation
- **Context:** PAMS requires Admin, HOD and Teacher identities with server-enforced college and department scope. Public self-registration is not appropriate for institutional accounts.
- **Decision:** Use Argon2id password hashes, 15-minute HS256 JWT access tokens, opaque rotating refresh tokens stored as SHA-256 hashes, login rate limiting and active-account lookup on authenticated requests. The first Admin is created through a one-time trusted CLI bootstrap; Admins provision HOD and Teacher accounts. HOD branch access is explicit, and Teacher accounts link to teacher profiles.
- **Alternatives:** Google-only sign-in, public self-registration, long-lived bearer tokens.
- **Consequences:** Requires secure secret management and protected client token storage. Password reset, MFA, email verification, audit events and a production-grade web cookie/BFF flow remain follow-up security work. Teacher operations must verify current teaching assignments, not rely only on role.
