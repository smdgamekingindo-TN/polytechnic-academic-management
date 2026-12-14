import 'dart:convert';

import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import 'sync_status_bus.dart';

/// Durable local storage for teacher attendance drafts.
///
/// Drafts are scoped to a user. Authentication credentials are never stored
/// in this database. A draft becomes synced only after the API acknowledges it.
class AttendanceDraftStore {
  AttendanceDraftStore({
    DatabaseFactory? factory,
    String? databasePath,
  })  : _factory = factory ?? databaseFactory,
        _databasePath = databasePath;

  final DatabaseFactory _factory;
  final String? _databasePath;
  Database? _database;

  Future<Database> get database async {
    final current = _database;
    if (current != null) return current;

    final path = _databasePath ??
        p.join(await _factory.getDatabasesPath(), 'pams_attendance.db');
    final db = await _factory.openDatabase(
      path,
      options: OpenDatabaseOptions(
        version: 4,
        onCreate: (db, _) async {
          await db.execute('''
            CREATE TABLE attendance_drafts (
              id TEXT PRIMARY KEY,
              user_id TEXT NOT NULL,
              assignment_id TEXT NOT NULL,
              attendance_date TEXT NOT NULL,
              records_json TEXT NOT NULL,
              status TEXT NOT NULL CHECK(status IN ('pending', 'synced')),
              server_session_id TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              UNIQUE(user_id, assignment_id, attendance_date)
            )
          ''');
          await db.execute(
            'CREATE INDEX attendance_drafts_user_status '
            'ON attendance_drafts(user_id, status)',
          );
          await _createOfflineCacheTables(db);
          await _createOutboxTable(db);
          await _createAttendanceSessionCacheTable(db);
        },
        onUpgrade: (db, oldVersion, newVersion) async {
          if (oldVersion < 2) {
            await _createOfflineCacheTables(db);
          }
          if (oldVersion < 3) {
            await _createOutboxTable(db);
          }
          if (oldVersion < 4) {
            await _createAttendanceSessionCacheTable(db);
          }
        },
      ),
    );
    _database = db;
    return db;
  }

  Future<void> _createOutboxTable(DatabaseExecutor db) async {
    await db.execute('''
      CREATE TABLE attendance_outbox (
        draft_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        assignment_id TEXT NOT NULL,
        attendance_date TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('queued', 'blocked', 'synced')),
        attempt_count INTEGER NOT NULL DEFAULT 0,
        last_attempt_at TEXT,
        last_error TEXT,
        server_session_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    ''');
    await db.execute(
        'CREATE INDEX attendance_outbox_user_state ON attendance_outbox(user_id, state)');
  }

  /// Insert a draft or update the existing pending draft for the same
  /// user/assignment/date. A synced record is immutable here and must use the
  /// audited attendance-correction workflow instead.
  Future<void> saveDraft({
    required String id,
    required String userId,
    required String assignmentId,
    required String attendanceDate,
    required List<Map<String, dynamic>> records,
  }) async {
    final db = await database;
    final now = DateTime.now().toUtc().toIso8601String();

    await db.transaction((transaction) async {
      final existing = await transaction.query(
        'attendance_drafts',
        columns: ['id', 'status'],
        where: 'user_id = ? AND assignment_id = ? AND attendance_date = ?',
        whereArgs: [userId, assignmentId, attendanceDate],
        limit: 1,
      );

      if (existing.isNotEmpty) {
        final row = existing.single;
        if (row['status'] == 'synced') {
          throw StateError(
            'This attendance register is already synced. '
            'Use the attendance correction workflow to change it.',
          );
        }
        await transaction.update(
          'attendance_drafts',
          {
            'records_json': jsonEncode(records),
            'updated_at': now,
          },
          where: 'id = ? AND user_id = ? AND status = ?',
          whereArgs: [row['id'], userId, 'pending'],
        );
        return;
      }

      await transaction.insert('attendance_drafts', {
        'id': id,
        'user_id': userId,
        'assignment_id': assignmentId,
        'attendance_date': attendanceDate,
        'records_json': jsonEncode(records),
        'status': 'pending',
        'created_at': now,
        'updated_at': now,
      });
    });
  }

  Future<List<Map<String, dynamic>>> draftsForUser(String userId) async {
    final rows = await (await database).query(
      'attendance_drafts',
      where: 'user_id = ?',
      whereArgs: [userId],
      orderBy: 'updated_at DESC',
    );

    return rows.map((row) {
      final records = jsonDecode(row['records_json']! as String) as List;
      return {
        ...row,
        'records': records.cast<Map<String, dynamic>>(),
      };
    }).toList();
  }

  /// Persists the exact register payload and queues it for a safe retry.
  /// Once an attempt has started, its payload is immutable because the server
  /// binds the idempotency key to that exact request.
  Future<String> enqueueDraftForSubmission({
    required String id,
    required String userId,
    required String assignmentId,
    required String attendanceDate,
    required List<Map<String, dynamic>> records,
    String? idempotencyKey,
  }) async {
    final db = await database;
    final now = DateTime.now().toUtc().toIso8601String();
    final payload = jsonEncode(records);
    final requestKey = idempotencyKey ?? id;
    final queuedId = await db.transaction((transaction) async {
      final existingDraft = await transaction.query(
        'attendance_drafts',
        columns: ['id', 'status'],
        where: 'user_id = ? AND assignment_id = ? AND attendance_date = ?',
        whereArgs: [userId, assignmentId, attendanceDate],
        limit: 1,
      );
      late final String draftId;
      if (existingDraft.isNotEmpty) {
        final row = existingDraft.single;
        if (row['status'] == 'synced') {
          throw StateError(
              'This attendance register is already synced. Use the correction workflow.');
        }
        draftId = row['id']! as String;
        await transaction.update(
            'attendance_drafts',
            {
              'records_json': payload,
              'updated_at': now,
            },
            where: 'id = ? AND user_id = ? AND status = ?',
            whereArgs: [draftId, userId, 'pending']);
      } else {
        draftId = id;
        await transaction.insert('attendance_drafts', {
          'id': draftId,
          'user_id': userId,
          'assignment_id': assignmentId,
          'attendance_date': attendanceDate,
          'records_json': payload,
          'status': 'pending',
          'created_at': now,
          'updated_at': now,
        });
      }

      final queued = await transaction.query('attendance_outbox',
          where: 'draft_id = ?', whereArgs: [draftId], limit: 1);
      if (queued.isNotEmpty) {
        final row = queued.single;
        if ((row['attempt_count']! as int) > 0 &&
            row['payload_json'] != payload) {
          throw StateError(
              'This register has already been submitted for synchronization. Its contents are locked until the server result is resolved.');
        }
        if (row['state'] == 'synced') {
          throw StateError('This attendance register has already been synced.');
        }
        await transaction.update(
            'attendance_outbox',
            {
              'payload_json': payload,
              'state': 'queued',
              'last_error': null,
              'updated_at': now,
            },
            where: 'draft_id = ?',
            whereArgs: [draftId]);
      } else {
        await transaction.insert('attendance_outbox', {
          'draft_id': draftId,
          'user_id': userId,
          'idempotency_key': requestKey,
          'assignment_id': assignmentId,
          'attendance_date': attendanceDate,
          'payload_json': payload,
          'state': 'queued',
          'created_at': now,
          'updated_at': now,
        });
      }
      return draftId;
    });
    SyncStatusBus.notify();
    return queuedId;
  }

  Future<List<Map<String, dynamic>>> queuedOutboxForUser(String userId) async {
    final rows = await (await database).query(
      'attendance_outbox',
      where: 'user_id = ? AND state = ?',
      whereArgs: [userId, 'queued'],
      orderBy: 'created_at ASC',
    );
    return rows
        .map((row) => {
              ...row,
              'records': (jsonDecode(row['payload_json']! as String) as List)
                  .cast<Map<String, dynamic>>(),
            })
        .toList();
  }

  Future<int> pendingOutboxCount(String userId) async {
    return (await (await database).rawQuery(
      'SELECT COUNT(*) AS count FROM attendance_outbox WHERE user_id = ? AND state = ?',
      [userId, 'queued'],
    ))
        .single['count']! as int;
  }

  Future<int> blockedOutboxCount(String userId) async {
    return (await (await database).rawQuery(
      'SELECT COUNT(*) AS count FROM attendance_outbox WHERE user_id = ? AND state = ?',
      [userId, 'blocked'],
    ))
        .single['count']! as int;
  }

  Future<List<Map<String, dynamic>>> blockedOutboxForUser(String userId) async {
    final rows = await (await database).query(
      'attendance_outbox',
      where: 'user_id = ? AND state = ?',
      whereArgs: [userId, 'blocked'],
      orderBy: 'updated_at DESC',
    );
    return rows
        .map((row) => {
              ...row,
              'records': (jsonDecode(row['payload_json']! as String) as List)
                  .cast<Map<String, dynamic>>(),
            })
        .toList();
  }

  /// Explicitly retries the exact immutable payload with its original key.
  Future<bool> retryBlockedOutbox(
      {required String draftId, required String userId}) async {
    final changed = await (await database).update(
        'attendance_outbox',
        {
          'state': 'queued',
          'last_error': null,
          'updated_at': DateTime.now().toUtc().toIso8601String(),
        },
        where: 'draft_id = ? AND user_id = ? AND state = ?',
        whereArgs: [draftId, userId, 'blocked']);
    if (changed == 1) SyncStatusBus.notify();
    return changed == 1;
  }

  /// Removes only a blocked queue entry. The local draft is retained for review
  /// and editing; a later submission receives a fresh idempotency key.
  Future<bool> discardBlockedOutbox(
      {required String draftId, required String userId}) async {
    final changed = await (await database).delete(
      'attendance_outbox',
      where: 'draft_id = ? AND user_id = ? AND state = ?',
      whereArgs: [draftId, userId, 'blocked'],
    );
    if (changed == 1) SyncStatusBus.notify();
    return changed == 1;
  }

  Future<void> startOutboxAttempt(
      {required String draftId, required String userId}) async {
    final now = DateTime.now().toUtc().toIso8601String();
    await (await database).rawUpdate(
      'UPDATE attendance_outbox SET attempt_count = attempt_count + 1, last_attempt_at = ?, last_error = NULL, updated_at = ? WHERE draft_id = ? AND user_id = ? AND state = ?',
      [now, now, draftId, userId, 'queued'],
    );
  }

  Future<void> recordOutboxFailure({
    required String draftId,
    required String userId,
    required String error,
    bool blocked = false,
  }) async {
    await (await database).update(
        'attendance_outbox',
        {
          'last_error': error,
          'state': blocked ? 'blocked' : 'queued',
          'updated_at': DateTime.now().toUtc().toIso8601String(),
        },
        where: 'draft_id = ? AND user_id = ? AND state = ?',
        whereArgs: [draftId, userId, 'queued']);
    SyncStatusBus.notify();
  }

  /// Returns false when the draft is not pending or does not belong to user.
  Future<bool> markSynced({
    required String id,
    required String userId,
    required String serverSessionId,
  }) async {
    final db = await database;
    final ok = await db.transaction((transaction) async {
      final now = DateTime.now().toUtc().toIso8601String();
      final changed = await transaction.update(
        'attendance_drafts',
        {
          'status': 'synced',
          'server_session_id': serverSessionId,
          'updated_at': now
        },
        where: 'id = ? AND user_id = ? AND status = ?',
        whereArgs: [id, userId, 'pending'],
      );
      if (changed == 1) {
        await transaction.update(
            'attendance_outbox',
            {
              'state': 'synced',
              'server_session_id': serverSessionId,
              'last_error': null,
              'updated_at': now,
            },
            where: 'draft_id = ? AND user_id = ?',
            whereArgs: [id, userId]);
      }
      return changed == 1;
    });
    if (ok) SyncStatusBus.notify();
    return ok;
  }

  Future<void> _createOfflineCacheTables(DatabaseExecutor db) async {
    await db.execute('''
      CREATE TABLE teacher_assignment_cache (
        user_id TEXT PRIMARY KEY,
        assignments_json TEXT NOT NULL,
        cached_at TEXT NOT NULL
      )
    ''');
    await db.execute('''
      CREATE TABLE student_roster_cache (
        user_id TEXT NOT NULL,
        assignment_id TEXT NOT NULL,
        section_id TEXT NOT NULL,
        students_json TEXT NOT NULL,
        cached_at TEXT NOT NULL,
        PRIMARY KEY(user_id, assignment_id)
      )
    ''');
    await db.execute(
      'CREATE INDEX student_roster_cache_user '
      'ON student_roster_cache(user_id)',
    );
  }

  Future<void> _createAttendanceSessionCacheTable(DatabaseExecutor db) async {
    await db.execute('''
      CREATE TABLE attendance_session_cache (
        user_id TEXT NOT NULL,
        section_id TEXT NOT NULL,
        sessions_json TEXT NOT NULL,
        cached_at TEXT NOT NULL,
        PRIMARY KEY(user_id, section_id)
      )
    ''');
  }

  /// Caches only attendance sessions returned by the authenticated API.
  /// The cache is scoped by teacher and section to prevent cross-account leaks.
  Future<void> cacheSessions({
    required String userId,
    required String sectionId,
    required List<Map<String, dynamic>> sessions,
  }) async {
    final now = DateTime.now().toUtc().toIso8601String();
    await (await database).insert(
      'attendance_session_cache',
      {
        'user_id': userId,
        'section_id': sectionId,
        'sessions_json': jsonEncode(sessions),
        'cached_at': now,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<Map<String, dynamic>?> cachedSessions({
    required String userId,
    required String sectionId,
  }) async {
    final rows = await (await database).query(
      'attendance_session_cache',
      where: 'user_id = ? AND section_id = ?',
      whereArgs: [userId, sectionId],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    final row = rows.single;
    return {
      'items': (jsonDecode(row['sessions_json']! as String) as List)
          .cast<Map<String, dynamic>>(),
      'cachedAt': row['cached_at'] as String,
    };
  }

  /// Stores only assignments returned by the authenticated assignments API.
  Future<void> cacheAssignments({
    required String userId,
    required List<Map<String, dynamic>> assignments,
  }) async {
    final now = DateTime.now().toUtc().toIso8601String();
    await (await database).insert(
      'teacher_assignment_cache',
      {
        'user_id': userId,
        'assignments_json': jsonEncode(assignments),
        'cached_at': now,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<Map<String, dynamic>?> cachedAssignments(String userId) async {
    final rows = await (await database).query(
      'teacher_assignment_cache',
      where: 'user_id = ?',
      whereArgs: [userId],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    final row = rows.single;
    return {
      'items': (jsonDecode(row['assignments_json']! as String) as List)
          .cast<Map<String, dynamic>>(),
      'cachedAt': row['cached_at'] as String,
    };
  }

  /// Stores a roster only after the server has authorized the assignment.
  Future<void> cacheRoster({
    required String userId,
    required String assignmentId,
    required String sectionId,
    required List<Map<String, dynamic>> students,
  }) async {
    final now = DateTime.now().toUtc().toIso8601String();
    await (await database).insert(
      'student_roster_cache',
      {
        'user_id': userId,
        'assignment_id': assignmentId,
        'section_id': sectionId,
        'students_json': jsonEncode(students),
        'cached_at': now,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<Map<String, dynamic>?> cachedRoster({
    required String userId,
    required String assignmentId,
  }) async {
    final rows = await (await database).query(
      'student_roster_cache',
      where: 'user_id = ? AND assignment_id = ?',
      whereArgs: [userId, assignmentId],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    final row = rows.single;
    return {
      'sectionId': row['section_id'] as String,
      'students': (jsonDecode(row['students_json']! as String) as List)
          .cast<Map<String, dynamic>>(),
      'cachedAt': row['cached_at'] as String,
    };
  }

  Future<void> close() async {
    final db = _database;
    _database = null;
    await db?.close();
  }
}
