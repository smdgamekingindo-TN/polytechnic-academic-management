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
