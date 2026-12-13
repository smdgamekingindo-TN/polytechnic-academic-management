import 'dart:convert';

import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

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
        version: 2,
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
        },
        onUpgrade: (db, oldVersion, newVersion) async {
          if (oldVersion < 2) {
            await _createOfflineCacheTables(db);
          }
        },
      ),
    );
    _database = db;
    return db;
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

  /// Returns false when the draft is not pending or does not belong to user.
  Future<bool> markSynced({
    required String id,
    required String userId,
    required String serverSessionId,
  }) async {
    final changed = await (await database).update(
      'attendance_drafts',
      {
        'status': 'synced',
        'server_session_id': serverSessionId,
        'updated_at': DateTime.now().toUtc().toIso8601String(),
      },
      where: 'id = ? AND user_id = ? AND status = ?',
      whereArgs: [id, userId, 'pending'],
    );
    return changed == 1;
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
