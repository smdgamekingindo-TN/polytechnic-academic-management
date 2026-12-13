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
