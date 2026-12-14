import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:pams_mobile/marks_draft_store.dart';

void main() {
  late MarksDraftStore store;
  late Directory tempDirectory;

  setUpAll(sqfliteFfiInit);

  setUp(() async {
    tempDirectory = await Directory.systemTemp.createTemp('pams-marks-');
    store = MarksDraftStore(
      factory: databaseFactoryFfi,
      databasePath: p.join(tempDirectory.path, 'marks-test.db'),
    );
  });

  tearDown(() async {
    await store.close();
    await tempDirectory.delete(recursive: true);
  });

  test('persists and restores marks draft entries', () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assessmentId: 'assessment-1',
      maxMarks: 25,
      entries: const [
        {'studentId': 'student-1', 'marks': 20},
        {'studentId': 'student-2', 'marks': 0},
      ],
    );

    final drafts = await store.draftsForUser('teacher-1');
    expect(drafts, hasLength(1));
    expect(drafts.single['status'], 'pending');
    expect(drafts.single['max_marks'], 25);
    expect(drafts.single['entries'], const [
      {'studentId': 'student-1', 'marks': 20},
      {'studentId': 'student-2', 'marks': 0},
    ]);
  });

  test('caches and restores assessment data for the same teacher', () async {
    await store.cacheSnapshot(
      userId: 'teacher-1',
      cacheKey: 'assessment-detail:assessment-1',
      payload: {
        'assessment': {'id': 'assessment-1', 'maxMarks': 25},
        'students': [
          {'id': 'student-1', 'fullName': 'Student One'},
        ],
      },
    );

    final cached = await store.cachedSnapshot(
      userId: 'teacher-1',
      cacheKey: 'assessment-detail:assessment-1',
    ) as Map<String, dynamic>;
    expect(cached['assessment']['id'], 'assessment-1');
    expect(cached['students'], [
      {'id': 'student-1', 'fullName': 'Student One'},
    ]);
    expect(
      await store.cachedSnapshot(
        userId: 'teacher-2',
        cacheKey: 'assessment-detail:assessment-1',
      ),
      isNull,
    );
  });

  test('replaces cached snapshots with the latest successful response',
      () async {
    await store.cacheSnapshot(
      userId: 'teacher-1',
      cacheKey: 'assignments',
      payload: [
        {'id': 'assignment-old'}
      ],
    );
    await store.cacheSnapshot(
      userId: 'teacher-1',
      cacheKey: 'assignments',
      payload: [
        {'id': 'assignment-new'}
      ],
    );

    final cached = await store.cachedSnapshot(
      userId: 'teacher-1',
      cacheKey: 'assignments',
    ) as List;
    expect(cached, [
      {'id': 'assignment-new'}
    ]);
  });

  test('isolates drafts by teacher account', () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assessmentId: 'assessment-1',
      maxMarks: 25,
      entries: const [],
    );
    expect(await store.draftsForUser('teacher-2'), isEmpty);
  });

  test('updates the pending draft for an assessment instead of duplicating it',
      () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assessmentId: 'assessment-1',
      maxMarks: 25,
      entries: const [
        {'studentId': 'student-1', 'marks': 10}
      ],
    );
    await store.saveDraft(
      id: 'new-id',
      userId: 'teacher-1',
      assessmentId: 'assessment-1',
      maxMarks: 25,
      entries: const [
        {'studentId': 'student-1', 'marks': 18}
      ],
    );
    final drafts = await store.draftsForUser('teacher-1');
    expect(drafts, hasLength(1));
    expect(drafts.single['id'], 'draft-1');
    expect(drafts.single['entries'], const [
      {'studentId': 'student-1', 'marks': 18},
    ]);
  });

  test('rejects duplicate students and marks outside maximum', () async {
    await expectLater(
      store.saveDraft(
        id: 'draft-1',
        userId: 'teacher-1',
        assessmentId: 'assessment-1',
        maxMarks: 25,
        entries: const [
          {'studentId': 'student-1', 'marks': 10},
          {'studentId': 'student-1', 'marks': 12},
        ],
      ),
      throwsArgumentError,
    );
    await expectLater(
      store.saveDraft(
        id: 'draft-2',
        userId: 'teacher-1',
        assessmentId: 'assessment-1',
        maxMarks: 25,
        entries: const [
          {'studentId': 'student-1', 'marks': 26}
        ],
      ),
      throwsArgumentError,
    );
  });

  test('queues an immutable snapshot and keeps the same idempotency key',
      () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assessmentId: 'assessment-1',
      maxMarks: 25,
      entries: const [
        {'studentId': 'student-1', 'marks': 18}
      ],
    );
    await store.enqueueForSubmission(
      draftId: 'draft-1',
      userId: 'teacher-1',
      idempotencyKey: 'request-1',
    );
    await store.startAttempt(draftId: 'draft-1', userId: 'teacher-1');
    await expectLater(
      store.saveDraft(
        id: 'new-id',
        userId: 'teacher-1',
        assessmentId: 'assessment-1',
        maxMarks: 25,
        entries: const [
          {'studentId': 'student-1', 'marks': 19}
        ],
      ),
      throwsStateError,
    );
    final queued = await store.queuedForUser('teacher-1');
    expect(queued.single['idempotency_key'], 'request-1');
    expect(queued.single['assessment_id'], 'assessment-1');
    expect(queued.single['entries'], const [
      {'studentId': 'student-1', 'marks': 18},
    ]);
    expect(await store.pendingCount('teacher-1'), 1);
  });

  test('blocks a rejected submission and permits explicit retry', () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assessmentId: 'assessment-1',
      maxMarks: 25,
      entries: const [
        {'studentId': 'student-1', 'marks': 18}
      ],
    );
    await store.enqueueForSubmission(
      draftId: 'draft-1',
      userId: 'teacher-1',
      idempotencyKey: 'request-1',
    );
    await store.startAttempt(draftId: 'draft-1', userId: 'teacher-1');
    await store.recordFailure(
      draftId: 'draft-1',
      userId: 'teacher-1',
      error: 'Assessment is finalized.',
      blocked: true,
    );
    expect(await store.pendingCount('teacher-1'), 0);
    expect(await store.blockedCount('teacher-1'), 1);
    expect((await store.blockedForUser('teacher-1')).single['assessment_id'],
        'assessment-1');
    expect(await store.retryBlocked(draftId: 'draft-1', userId: 'teacher-2'),
        isFalse);
    expect(await store.retryBlocked(draftId: 'draft-1', userId: 'teacher-1'),
        isTrue);
    expect((await store.queuedForUser('teacher-1')).single['idempotency_key'],
        'request-1');
  });

  test('discarding a blocked upload keeps the local draft editable', () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assessmentId: 'assessment-1',
      maxMarks: 25,
      entries: const [
        {'studentId': 'student-1', 'marks': 18}
      ],
    );
    await store.enqueueForSubmission(
      draftId: 'draft-1',
      userId: 'teacher-1',
      idempotencyKey: 'request-1',
    );
    await store.startAttempt(draftId: 'draft-1', userId: 'teacher-1');
    await store.recordFailure(
      draftId: 'draft-1',
      userId: 'teacher-1',
      error: 'Assessment is finalized.',
      blocked: true,
    );

    expect(await store.discardBlocked(draftId: 'draft-1', userId: 'teacher-2'),
        isFalse);
    expect(await store.discardBlocked(draftId: 'draft-1', userId: 'teacher-1'),
        isTrue);
    expect(await store.blockedCount('teacher-1'), 0);
    expect(
        (await store.draftsForUser('teacher-1')).single['status'], 'pending');

    await store.saveDraft(
      id: 'new-id',
      userId: 'teacher-1',
      assessmentId: 'assessment-1',
      maxMarks: 25,
      entries: const [
        {'studentId': 'student-1', 'marks': 20}
      ],
    );
    expect((await store.draftsForUser('teacher-1')).single['entries'], const [
      {'studentId': 'student-1', 'marks': 20},
    ]);
  });

  test('marks a draft synced only after acknowledgement and prevents edits',
      () async {
    await store.saveDraft(
      id: 'draft-1',
      userId: 'teacher-1',
      assessmentId: 'assessment-1',
      maxMarks: 25,
      entries: const [
        {'studentId': 'student-1', 'marks': 18}
      ],
    );
    await store.enqueueForSubmission(
      draftId: 'draft-1',
      userId: 'teacher-1',
      idempotencyKey: 'request-1',
    );
    expect(await store.markSynced(draftId: 'draft-1', userId: 'teacher-2'),
        isFalse);
    expect(await store.markSynced(draftId: 'draft-1', userId: 'teacher-1'),
        isTrue);
    expect((await store.draftsForUser('teacher-1')).single['status'], 'synced');
    await expectLater(
      store.saveDraft(
        id: 'new-id',
        userId: 'teacher-1',
        assessmentId: 'assessment-1',
        maxMarks: 25,
        entries: const [
          {'studentId': 'student-1', 'marks': 20}
        ],
      ),
      throwsStateError,
    );
  });

  test(
      'recovers an interrupted marks submission after reopening the local database',
      () async {
    await store.saveDraft(
      id: 'draft-restart-1',
      userId: 'teacher-1',
      assessmentId: 'assessment-restart-1',
      maxMarks: 25,
      entries: const [
        {'studentId': 'student-1', 'marks': 18},
        {'studentId': 'student-2', 'marks': 0},
      ],
    );
    await store.enqueueForSubmission(
      draftId: 'draft-restart-1',
      userId: 'teacher-1',
      idempotencyKey: 'stable-marks-request-after-restart',
    );

    // The request may reach the server even if the app closes before it
    // receives the response. Keep the queued identity and payload durable.
    await store.startAttempt(draftId: 'draft-restart-1', userId: 'teacher-1');
    await store.close();
    store = MarksDraftStore(
      factory: databaseFactoryFfi,
      databasePath: p.join(tempDirectory.path, 'marks-test.db'),
    );

    final recovered = await store.queuedForUser('teacher-1');
    expect(recovered, hasLength(1));
    expect(recovered.single['idempotency_key'],
        'stable-marks-request-after-restart');
    expect(recovered.single['attempt_count'], 1);
    expect(recovered.single['assessment_id'], 'assessment-restart-1');
    expect(recovered.single['entries'], const [
      {'studentId': 'student-1', 'marks': 18},
      {'studentId': 'student-2', 'marks': 0},
    ]);

    await store.startAttempt(draftId: 'draft-restart-1', userId: 'teacher-1');
    final retried = await store.queuedForUser('teacher-1');
    expect(retried.single['idempotency_key'],
        'stable-marks-request-after-restart');
    expect(retried.single['attempt_count'], 2);
    expect(retried.single['entries'], recovered.single['entries']);
  });
}
