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
}
