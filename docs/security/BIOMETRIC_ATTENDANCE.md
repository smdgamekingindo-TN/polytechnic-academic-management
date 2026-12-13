# Teacher-Operated Face Attendance — Product and Safety Specification

**Status:** Proposed feature; not approved for production collection.  
**Agreed interaction:** Teacher opens the app, selects a class/subject/session, starts the camera and moves the phone to show the classroom. The app continuously detects multiple faces and proposes matches.

## 1. Intended workflow

1. Teacher authenticates and selects branch, semester, section, subject and session.
2. App loads the authorized roster and locally available approved biometric templates.
3. Teacher explicitly starts a camera session and receives a clear camera-active indicator.
4. Camera stream is processed on-device where technically feasible; frame processing is throttled to manage heat, battery and performance.
5. Detector locates faces; quality checks reject unusable frames; recognition compares candidate embeddings with the enrolled roster.
6. Liveness/anti-spoofing checks are evaluated. A face match alone is not sufficient proof against spoofing.
7. A candidate is added once per student/session, with confidence and verification metadata kept for review.
8. Teacher reviews recognized, unresolved and duplicate candidates and manually resolves exceptions.
9. Teacher submits the attendance session; the final records are saved locally and synchronized.
10. App clearly shows pending-sync and server-confirmed states.

## 2. Attendance states

- `not_seen`: no usable observation during the scan.
- `candidate`: possible identity; not yet accepted.
- `verified`: identity passed configured checks and is ready for teacher review.
- `present_submitted`: teacher submitted the record.
- `synced`: server accepted the record.
- `needs_review`: ambiguous match, low quality, liveness failure or conflicting evidence.
- `manual_override`: teacher used an approved alternative verification path; reason and actor are audited.

Do not automatically mark `not_seen` students absent. Camera coverage can miss students; a teacher must review the roster and complete attendance.

## 3. Matching and anti-spoofing safeguards

- Evaluate face quality, pose, blur, lighting and minimum face size before matching.
- Calibrate thresholds on a representative, consented evaluation set; do not choose a threshold solely for convenience.
- Evaluate false acceptance and false rejection rates separately.
- Use liveness/anti-spoofing as a risk-reduction signal, not a guarantee.
- Prevent duplicate counting by stable student ID and attendance session ID.
- Rate-limit repeated uncertain matches and avoid treating repeated frames as independent proof.
- Provide manual fallback for face coverings, disability, camera failure, model uncertainty or student objection.
- Do not use emotion, race, gender or other unrelated inference.

## 4. Privacy and data minimization

- Complete legal and college governance review before collecting biometric data.
- Provide clear notice describing purpose, data, retention, access, sharing, rights and complaint contact.
- Establish an appropriate lawful basis/consent process, with a specific process for students under 18 and guardian involvement where required.
- Provide a genuinely usable non-biometric alternative without punitive disadvantage.
- Prefer on-device matching and protected templates over central storage of face images.
- Do not continuously record or retain classroom video by default.
- Do not store camera frames unless a separately approved, necessary and time-limited process exists.
- Encrypt biometric templates, isolate access, log administrative access and define deletion on withdrawal/retention expiry.
- Do not use biometric data to train models or for unrelated purposes without separate approval.

## 5. Offline behavior

- Only approved, current templates for the authorized roster may be available offline.
- Protect local template storage and define device revocation and cache expiry.
- Attendance events must be persisted locally with unique operation IDs.
- Do not sync raw video or face frames.
- If the app cannot verify template freshness or device authorization under policy, disable biometric matching and use the approved manual workflow.

## 6. Operational constraints

Continuous scanning while a teacher moves a phone may miss faces, create blur, or see the same person repeatedly. Test across classroom sizes, lighting, seating layouts, camera models and actual low/mid-range Android devices. Monitor thermal throttling and battery consumption. A single scan must not be marketed as proof that a student stayed for the entire period.

## 7. Release gates

Biometric attendance must remain feature-flagged off until all are complete:
- College authorization and documented purpose.
- Legal/privacy assessment and approved notice/consent/alternative process.
- Data protection impact/risk assessment as advised by counsel.
- Enrollment and deletion procedures.
- Security review of template storage and device loss.
- Independent evaluation of accuracy and spoof resistance in realistic conditions.
- Teacher correction/audit workflow and incident response.
- Pilot approval and documented success criteria.
