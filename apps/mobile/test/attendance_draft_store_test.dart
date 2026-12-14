import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:pams_mobile/attendance_draft_store.dart';

void main() {
  late AttendanceDraftStore store;
  late Directory tempDirectory;

  setUpAll(sqfliteFfiInit);

  setUp(() async {
    tempDirectory = await Directory.systemTemp.createTemp('pams-drafts-');
    store = AttendanceDraftStore(
      factory: databaseFactoryFfi,
      databasePath: p.join(tempDirectory.path, 'attendance-test.db'),
    );
  });

  tearDown(() async {
    await store.close();
    await tempDirectory.delete(recursive: true);
  });

  test('persists and restores an attendance draft', () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: [
        {'studentId': 'student-1', 'status': 'PRESENT'},
        {'studentId': 'student-2', 'status': 'ABSENT'},
      ],
    );

    final drafts = await store.draftsForUser('teacher-1');
    expect(drafts, hasLength(1));
    expect(drafts.single['status'], 'pending');
    expect(drafts.single['records'], [
      {'studentId': 'student-1', 'status': 'PRESENT'},
      {'studentId': 'student-2', 'status': 'ABSENT'},
    ]);
  });

  test('isolates drafts by teacher account', () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: const [],
    );

    expect(await store.draftsForUser('teacher-2'), isEmpty);
  });

  test('updates an existing pending draft instead of duplicating it', () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: [
        {'studentId': 'student-1', 'status': 'PRESENT'},
      ],
    );
    await store.saveDraft(
      id: 'new-draft-id-is-ignored-for-existing-draft',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: [
        {'studentId': 'student-1', 'status': 'ABSENT'},
      ],
    );

    final drafts = await store.draftsForUser('teacher-1');
    expect(drafts, hasLength(1));
    expect(drafts.single['id'], 'draft-1');
    expect(drafts.single['records'], [
      {'studentId': 'student-1', 'status': 'ABSENT'},
    ]);
  });

  test('does not overwrite a synced attendance register', () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: const [],
    );
    expect(
      await store.markSynced(
        id: 'draft-1',
        userId: 'teacher-1',
        serverSessionId: 'session-1',
      ),
      isTrue,
    );

    await expectLater(
      store.saveDraft(
        id: 'draft-2',
        userId: 'teacher-1',
        assignmentId: 'assignment-1',
        attendanceDate: '2026-12-13',
        records: const [],
      ),
      throwsA(isA<StateError>()),
    );
  });

  test('upgrades an existing version 1 draft database', () async {
    final path = p.join(tempDirectory.path, 'attendance-test.db');
    final oldDatabase = await databaseFactoryFfi.openDatabase(
      path,
      options: OpenDatabaseOptions(
        version: 1,
        onCreate: (db, _) async {
          await db.execute('''
            CREATE TABLE attendance_drafts (
              id TEXT PRIMARY KEY,
              user_id TEXT NOT NULL,
              assignment_id TEXT NOT NULL,
              attendance_date TEXT NOT NULL,
              records_json TEXT NOT NULL,
              status TEXT NOT NULL,
              server_session_id TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              UNIQUE(user_id, assignment_id, attendance_date)
            )
          ''');
        },
      ),
    );
    await oldDatabase.close();

    expect(await store.cachedAssignments('teacher-1'), isNull);
    await store.cacheSessions(
      userId: 'teacher-1',
      sectionId: 'section-1',
      sessions: const [
        {'id': 'session-1', 'attendanceDate': '2026-12-14'},
      ],
    );
    expect(
      (await store.cachedSessions(
        userId: 'teacher-1',
        sectionId: 'section-1',
      ))!['items'],
      const [
        {'id': 'session-1', 'attendanceDate': '2026-12-14'},
      ],
    );
    await store.cacheRoster(
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      sectionId: 'section-1',
      students: const [],
    );
    expect(
      (await store.cachedRoster(
        userId: 'teacher-1',
        assignmentId: 'assignment-1',
      ))!['students'],
      isEmpty,
    );
  });

  test('caches assignments separately for each teacher', () async {
    final assignments = [
      {
        'id': 'assignment-1',
        'sectionId': 'section-1',
        'subject': {'id': 'subject-1', 'name': 'Mathematics'},
      },
    ];
    await store.cacheAssignments(
      userId: 'teacher-1',
      assignments: assignments,
    );

    expect(
      (await store.cachedAssignments('teacher-1'))!['items'],
      assignments,
    );
    expect(await store.cachedAssignments('teacher-2'), isNull);
  });

  test('caches an authorized roster by teacher and assignment', () async {
    final students = [
      {'id': 'student-1', 'pin': '26001', 'fullName': 'Student One'},
    ];
    await store.cacheRoster(
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      sectionId: 'section-1',
      students: students,
    );

    final cached = await store.cachedRoster(
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
    );
    expect(cached!['sectionId'], 'section-1');
    expect(cached['students'], students);
    expect(cached['cachedAt'], isA<String>());
    expect(
      await store.cachedRoster(
        userId: 'teacher-2',
        assignmentId: 'assignment-1',
      ),
      isNull,
    );
    expect(
      await store.cachedRoster(
        userId: 'teacher-1',
        assignmentId: 'assignment-2',
      ),
      isNull,
    );
  });

  test('updates cached roster timestamp and contents on refresh', () async {
    await store.cacheRoster(
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      sectionId: 'section-1',
      students: const [],
    );
    await store.cacheRoster(
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      sectionId: 'section-1',
      students: [
        {'id': 'student-2', 'pin': '26002', 'fullName': 'Student Two'},
      ],
    );

    final cached = await store.cachedRoster(
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
    );
    expect(cached!['students'], [
      {'id': 'student-2', 'pin': '26002', 'fullName': 'Student Two'},
    ]);
  });

  test('queues a submission with a stable idempotency key', () async {
    final records = [
      {'studentId': 'student-1', 'status': 'PRESENT'},
      {'studentId': 'student-2', 'status': 'ABSENT'},
    ];
    final firstId = await store.enqueueDraftForSubmission(
      id: 'draft-queue-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: records,
    );
    final retryId = await store.enqueueDraftForSubmission(
      id: 'new-draft-id',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: records,
    );

    expect(retryId, firstId);
    final queued = await store.queuedOutboxForUser('teacher-1');
    expect(queued, hasLength(1));
    expect(queued.single['idempotency_key'], firstId);
    expect(queued.single['records'], records);
    expect(await store.pendingOutboxCount('teacher-1'), 1);
  });

  test('isolates queued submissions by teacher', () async {
    await store.enqueueDraftForSubmission(
      id: 'draft-queue-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: const [
        {'studentId': 'student-1', 'status': 'PRESENT'}
      ],
    );

    expect(await store.queuedOutboxForUser('teacher-2'), isEmpty);
    expect(await store.pendingOutboxCount('teacher-2'), 0);
  });

  test('increments retry count and blocks permanent failures', () async {
    await store.enqueueDraftForSubmission(
      id: 'draft-queue-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: const [
        {'studentId': 'student-1', 'status': 'PRESENT'}
      ],
    );
    await store.startOutboxAttempt(
        draftId: 'draft-queue-1', userId: 'teacher-1');
    await store.recordOutboxFailure(
      draftId: 'draft-queue-1',
      userId: 'teacher-1',
      error: 'The assignment is no longer available.',
      blocked: true,
    );

    expect(await store.queuedOutboxForUser('teacher-1'), isEmpty);
    expect(await store.pendingOutboxCount('teacher-1'), 0);
    expect(await store.blockedOutboxCount('teacher-1'), 1);
  });

  test('lists blocked submissions with their stored error and payload',
      () async {
    await store.enqueueDraftForSubmission(
      id: 'draft-blocked-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: const [
        {'studentId': 'student-1', 'status': 'PRESENT'}
      ],
    );
    await store.startOutboxAttempt(
        draftId: 'draft-blocked-1', userId: 'teacher-1');
    await store.recordOutboxFailure(
      draftId: 'draft-blocked-1',
      userId: 'teacher-1',
      error: 'Student is no longer enrolled.',
      blocked: true,
    );

    final blocked = await store.blockedOutboxForUser('teacher-1');
    expect(blocked, hasLength(1));
    expect(blocked.single['last_error'], 'Student is no longer enrolled.');
    expect(blocked.single['records'], const [
      {'studentId': 'student-1', 'status': 'PRESENT'},
    ]);
  });

  test('retries a blocked submission with the same idempotency key', () async {
    await store.enqueueDraftForSubmission(
      id: 'draft-blocked-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: const [
        {'studentId': 'student-1', 'status': 'PRESENT'}
      ],
    );
    await store.startOutboxAttempt(
        draftId: 'draft-blocked-1', userId: 'teacher-1');
    await store.recordOutboxFailure(
      draftId: 'draft-blocked-1',
      userId: 'teacher-1',
      error: 'Temporary validation issue.',
      blocked: true,
    );

    expect(
        await store.retryBlockedOutbox(
            draftId: 'draft-blocked-1', userId: 'teacher-2'),
        isFalse);
    expect(
        await store.retryBlockedOutbox(
            draftId: 'draft-blocked-1', userId: 'teacher-1'),
        isTrue);
    final queued = await store.queuedOutboxForUser('teacher-1');
    expect(queued.single['idempotency_key'], 'draft-blocked-1');
    expect(queued.single['attempt_count'], 1);
  });

  test('discarding a blocked submission keeps its draft and allows a new key',
      () async {
    await store.enqueueDraftForSubmission(
      id: 'draft-blocked-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: const [
        {'studentId': 'student-1', 'status': 'PRESENT'}
      ],
    );
    await store.startOutboxAttempt(
        draftId: 'draft-blocked-1', userId: 'teacher-1');
    await store.recordOutboxFailure(
      draftId: 'draft-blocked-1',
      userId: 'teacher-1',
      error: 'Student is no longer enrolled.',
      blocked: true,
    );

    expect(
        await store.discardBlockedOutbox(
            draftId: 'draft-blocked-1', userId: 'teacher-2'),
        isFalse);
    expect(
        await store.discardBlockedOutbox(
            draftId: 'draft-blocked-1', userId: 'teacher-1'),
        isTrue);
    expect(
        (await store.draftsForUser('teacher-1')).single['status'], 'pending');

    await store.enqueueDraftForSubmission(
      id: 'unused-new-draft-id',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: const [
        {'studentId': 'student-1', 'status': 'ABSENT'}
      ],
      idempotencyKey: 'fresh-request-key',
    );
    final queued = await store.queuedOutboxForUser('teacher-1');
    expect(queued, hasLength(1));
    expect(queued.single['idempotency_key'], 'fresh-request-key');
    expect(queued.single['records'], const [
      {'studentId': 'student-1', 'status': 'ABSENT'},
    ]);
  });

  test('lists blocked submissions with their stored error and payload',
      () async {
    await store.enqueueDraftForSubmission(
        id: 'draft-blocked-1',
        userId: 'teacher-1',
        assignmentId: 'assignment-1',
        attendanceDate: '2026-12-13',
        records: const [
          {'studentId': 'student-1', 'status': 'PRESENT'}
        ]);
    await store.startOutboxAttempt(
        draftId: 'draft-blocked-1', userId: 'teacher-1');
    await store.recordOutboxFailure(
        draftId: 'draft-blocked-1',
        userId: 'teacher-1',
        error: 'Student is no longer enrolled.',
        blocked: true);
    final blocked = await store.blockedOutboxForUser('teacher-1');
    expect(blocked, hasLength(1));
    expect(blocked.single['last_error'], 'Student is no longer enrolled.');
    expect(blocked.single['records'], const [
      {'studentId': 'student-1', 'status': 'PRESENT'}
    ]);
  });

  test('retries a blocked submission with the same idempotency key', () async {
    await store.enqueueDraftForSubmission(
        id: 'draft-blocked-1',
        userId: 'teacher-1',
        assignmentId: 'assignment-1',
        attendanceDate: '2026-12-13',
        records: const [
          {'studentId': 'student-1', 'status': 'PRESENT'}
        ]);
    await store.startOutboxAttempt(
        draftId: 'draft-blocked-1', userId: 'teacher-1');
    await store.recordOutboxFailure(
        draftId: 'draft-blocked-1',
        userId: 'teacher-1',
        error: 'Temporary validation issue.',
        blocked: true);
    expect(
        await store.retryBlockedOutbox(
            draftId: 'draft-blocked-1', userId: 'teacher-2'),
        isFalse);
    expect(
        await store.retryBlockedOutbox(
            draftId: 'draft-blocked-1', userId: 'teacher-1'),
        isTrue);
    final queued = await store.queuedOutboxForUser('teacher-1');
    expect(queued.single['idempotency_key'], 'draft-blocked-1');
    expect(queued.single['attempt_count'], 1);
  });

  test('discarding a blocked submission keeps its draft and allows a new key',
      () async {
    await store.enqueueDraftForSubmission(
        id: 'draft-blocked-1',
        userId: 'teacher-1',
        assignmentId: 'assignment-1',
        attendanceDate: '2026-12-13',
        records: const [
          {'studentId': 'student-1', 'status': 'PRESENT'}
        ]);
    await store.startOutboxAttempt(
        draftId: 'draft-blocked-1', userId: 'teacher-1');
    await store.recordOutboxFailure(
        draftId: 'draft-blocked-1',
        userId: 'teacher-1',
        error: 'Student is no longer enrolled.',
        blocked: true);
    expect(
        await store.discardBlockedOutbox(
            draftId: 'draft-blocked-1', userId: 'teacher-2'),
        isFalse);
    expect(
        await store.discardBlockedOutbox(
            draftId: 'draft-blocked-1', userId: 'teacher-1'),
        isTrue);
    expect(
        (await store.draftsForUser('teacher-1')).single['status'], 'pending');
    await store.enqueueDraftForSubmission(
        id: 'unused-new-draft-id',
        userId: 'teacher-1',
        assignmentId: 'assignment-1',
        attendanceDate: '2026-12-13',
        records: const [
          {'studentId': 'student-1', 'status': 'ABSENT'}
        ],
        idempotencyKey: 'fresh-request-key');
    final queued = await store.queuedOutboxForUser('teacher-1');
    expect(queued, hasLength(1));
    expect(queued.single['idempotency_key'], 'fresh-request-key');
    expect(queued.single['records'], const [
      {'studentId': 'student-1', 'status': 'ABSENT'}
    ]);
  });
  test('marks the outbox item synced only after server acknowledgement',
      () async {
    await store.enqueueDraftForSubmission(
      id: 'draft-queue-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: const [
        {'studentId': 'student-1', 'status': 'PRESENT'}
      ],
    );
    expect(
      await store.markSynced(
        id: 'draft-queue-1',
        userId: 'teacher-1',
        serverSessionId: 'server-session-1',
      ),
      isTrue,
    );
    expect(await store.queuedOutboxForUser('teacher-1'), isEmpty);
    expect(await store.pendingOutboxCount('teacher-1'), 0);
    expect((await store.draftsForUser('teacher-1')).single['status'], 'synced');
  });

  test('does not mark another teacher draft as synced', () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-13',
      records: const [],
    );

    expect(
      await store.markSynced(
        id: 'draft-1',
        userId: 'teacher-2',
        serverSessionId: 'session-1',
      ),
      isFalse,
    );
    expect(
      (await store.draftsForUser('teacher-1')).single['status'],
      'pending',
    );
  });
  test('caches session history separately by teacher and section', () async {
    final sessions = [
      {
        'id': 'session-1',
        'attendanceDate': '2026-12-14',
        'teachingAssignment': {'id': 'assignment-1'},
      },
    ];
    await store.cacheSessions(
      userId: 'teacher-1',
      sectionId: 'section-1',
      sessions: sessions,
    );

    final cached = await store.cachedSessions(
      userId: 'teacher-1',
      sectionId: 'section-1',
    );
    expect(cached!['items'], sessions);
    expect(cached['cachedAt'], isA<String>());
    expect(
      await store.cachedSessions(
        userId: 'teacher-2',
        sectionId: 'section-1',
      ),
      isNull,
    );
    expect(
      await store.cachedSessions(
        userId: 'teacher-1',
        sectionId: 'section-2',
      ),
      isNull,
    );
  });

  test('refreshes cached session history without duplicating it', () async {
    await store.cacheSessions(
      userId: 'teacher-1',
      sectionId: 'section-1',
      sessions: const [
        {'id': 'old-session'}
      ],
    );
    await store.cacheSessions(
      userId: 'teacher-1',
      sectionId: 'section-1',
      sessions: const [
        {'id': 'new-session'}
      ],
    );

    final cached = await store.cachedSessions(
      userId: 'teacher-1',
      sectionId: 'section-1',
    );
    expect(cached!['items'], const [
      {'id': 'new-session'}
    ]);
  });

  test('recovers an interrupted submission after reopening the local database',
      () async {
    const records = [
      {'studentId': 'student-1', 'status': 'PRESENT'},
      {'studentId': 'student-2', 'status': 'ABSENT'},
    ];
    await store.enqueueDraftForSubmission(
      id: 'draft-restart-1',
      userId: 'teacher-1',
      assignmentId: 'assignment-1',
      attendanceDate: '2026-12-14',
      records: records,
      idempotencyKey: 'stable-request-after-restart',
    );

    // Simulate the request being sent before the app is terminated and the
    // response is lost. The durable outbox must remain queued.
    await store.startOutboxAttempt(
      draftId: 'draft-restart-1',
      userId: 'teacher-1',
    );
    await store.close();
    store = AttendanceDraftStore(
      factory: databaseFactoryFfi,
      databasePath: p.join(tempDirectory.path, 'attendance-test.db'),
    );

    final recovered = await store.queuedOutboxForUser('teacher-1');
    expect(recovered, hasLength(1));
    expect(recovered.single['idempotency_key'], 'stable-request-after-restart');
    expect(recovered.single['attempt_count'], 1);
    expect(recovered.single['records'], records);

    // A retry after restart increments the attempt count without changing
    // the original request identity or payload.
    await store.startOutboxAttempt(
      draftId: 'draft-restart-1',
      userId: 'teacher-1',
    );
    final retried = await store.queuedOutboxForUser('teacher-1');
    expect(retried.single['idempotency_key'], 'stable-request-after-restart');
    expect(retried.single['attempt_count'], 2);
    expect(retried.single['records'], records);
  });
}
