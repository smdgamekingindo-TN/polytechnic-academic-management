import 'dart:convert';

import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import 'sync_status_bus.dart';

/// Durable, account-scoped local storage for marks drafts and pending uploads.
///
/// The server remains authoritative. A draft is marked synced only after the
/// marks API acknowledges the exact queued payload.
class MarksDraftStore {
  MarksDraftStore({DatabaseFactory? factory, String? databasePath})
      : _factory = factory ?? databaseFactory,
        _databasePath = databasePath;

  final DatabaseFactory _factory;
  final String? _databasePath;
  Database? _database;

  Future<Database> get database async {
    final current = _database;
    if (current != null) return current;
    final path = _databasePath ??
        p.join(await _factory.getDatabasesPath(), 'pams_marks.db');
    final db = await _factory.openDatabase(
      path,
      options: OpenDatabaseOptions(
        version: 3,
        onCreate: (db, _) async {
          await db.execute('''
            CREATE TABLE marks_drafts (
              id TEXT PRIMARY KEY,
              user_id TEXT NOT NULL,
              assessment_id TEXT NOT NULL,
              max_marks REAL NOT NULL CHECK(max_marks > 0),
              entries_json TEXT NOT NULL,
              status TEXT NOT NULL CHECK(status IN ('pending', 'synced')),
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              UNIQUE(user_id, assessment_id)
            )
          ''');
          await db.execute('''
            CREATE TABLE marks_outbox (
              draft_id TEXT PRIMARY KEY,
              user_id TEXT NOT NULL,
              assessment_id TEXT NOT NULL,
              idempotency_key TEXT NOT NULL UNIQUE,
              payload_json TEXT NOT NULL,
              state TEXT NOT NULL CHECK(state IN ('queued', 'blocked', 'synced')),
              attempt_count INTEGER NOT NULL DEFAULT 0,
              last_error TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            )
          ''');
          await db.execute(
            'CREATE INDEX marks_drafts_user_status ON marks_drafts(user_id, status)',
          );
          await db.execute(
            'CREATE INDEX marks_outbox_user_state ON marks_outbox(user_id, state)',
          );
          await db.execute('''
            CREATE TABLE marks_data_cache (
              user_id TEXT NOT NULL,
              cache_key TEXT NOT NULL,
              payload_json TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              PRIMARY KEY(user_id, cache_key)
            )
          ''');
        },
        onUpgrade: (db, oldVersion, newVersion) async {
          if (oldVersion < 2) {
            await db.execute(
                'ALTER TABLE marks_outbox ADD COLUMN assessment_id TEXT');
            await db.execute('''
              UPDATE marks_outbox
              SET assessment_id = (
                SELECT assessment_id FROM marks_drafts
                WHERE marks_drafts.id = marks_outbox.draft_id
                  AND marks_drafts.user_id = marks_outbox.user_id
              )
            ''');
          }
          if (oldVersion < 3) {
            await db.execute('''
              CREATE TABLE marks_data_cache (
                user_id TEXT NOT NULL,
                cache_key TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY(user_id, cache_key)
              )
            ''');
          }
        },
      ),
    );
    _database = db;
    return db;
  }

  /// Stores an account-scoped snapshot of server data for offline reading.
  Future<void> cacheSnapshot({
    required String userId,
    required String cacheKey,
    required Object payload,
  }) async {
    final now = DateTime.now().toUtc().toIso8601String();
    await (await database).insert(
      'marks_data_cache',
      {
        'user_id': userId,
        'cache_key': cacheKey,
        'payload_json': jsonEncode(payload),
        'updated_at': now,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  /// Returns null when this account has never cached the requested snapshot.
  Future<dynamic> cachedSnapshot({
    required String userId,
    required String cacheKey,
  }) async {
    final rows = await (await database).query(
      'marks_data_cache',
      columns: ['payload_json'],
      where: 'user_id = ? AND cache_key = ?',
      whereArgs: [userId, cacheKey],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    return jsonDecode(rows.single['payload_json']! as String);
  }

  void _validateEntries(List<Map<String, dynamic>> entries, double maxMarks) {
    if (!maxMarks.isFinite || maxMarks <= 0) {
      throw ArgumentError.value(
          maxMarks, 'maxMarks', 'Must be positive and finite.');
    }
    final ids = <String>{};
    for (final entry in entries) {
      final id = entry['studentId'];
      final marks = entry['marks'];
      if (id is! String || id.isEmpty || !ids.add(id)) {
        throw ArgumentError('Every marks entry must have a unique studentId.');
      }
      if (marks is! num ||
          !marks.toDouble().isFinite ||
          marks < 0 ||
          marks > maxMarks) {
        throw ArgumentError(
            'Marks must be finite and between zero and maxMarks.');
      }
    }
  }

  /// Saves or updates a pending assessment draft for this user.
  Future<void> saveDraft({
    required String id,
    required String userId,
    required String assessmentId,
    required double maxMarks,
    required List<Map<String, dynamic>> entries,
  }) async {
    _validateEntries(entries, maxMarks);
    final db = await database;
    final now = DateTime.now().toUtc().toIso8601String();
    final payload = jsonEncode(entries);
    await db.transaction((tx) async {
      final existing = await tx.query(
        'marks_drafts',
        columns: ['id', 'status'],
        where: 'user_id = ? AND assessment_id = ?',
        whereArgs: [userId, assessmentId],
        limit: 1,
      );
      if (existing.isNotEmpty) {
        final row = existing.single;
        if (row['status'] == 'synced') {
          throw StateError(
              'This marks draft was synced. Use the audited correction workflow.');
        }
        final queued = await tx.query(
          'marks_outbox',
          columns: ['attempt_count', 'state', 'payload_json'],
          where: 'draft_id = ? AND user_id = ?',
          whereArgs: [row['id'], userId],
          limit: 1,
        );
        if (queued.isNotEmpty &&
            ((queued.single['attempt_count'] as int) > 0 ||
                queued.single['state'] == 'synced') &&
            queued.single['payload_json'] != payload) {
          throw StateError(
              'The submitted marks payload is locked until its server result is resolved.');
        }
        await tx.update(
          'marks_drafts',
          {'max_marks': maxMarks, 'entries_json': payload, 'updated_at': now},
          where: 'id = ? AND user_id = ? AND status = ?',
          whereArgs: [row['id'], userId, 'pending'],
        );
      } else {
        await tx.insert('marks_drafts', {
          'id': id,
          'user_id': userId,
          'assessment_id': assessmentId,
          'max_marks': maxMarks,
          'entries_json': payload,
          'status': 'pending',
          'created_at': now,
          'updated_at': now,
        });
      }
    });
  }

  Future<List<Map<String, dynamic>>> draftsForUser(String userId) async {
    final rows = await (await database).query(
      'marks_drafts',
      where: 'user_id = ?',
      whereArgs: [userId],
      orderBy: 'updated_at DESC',
    );
    return rows
        .map((row) => {
              ...row,
              'entries': (jsonDecode(row['entries_json']! as String) as List)
                  .cast<Map<String, dynamic>>(),
            })
        .toList();
  }

  /// Queues an immutable snapshot. Repeated attempts reuse the same key.
  Future<String> enqueueForSubmission({
    required String draftId,
    required String userId,
    required String idempotencyKey,
  }) async {
    final db = await database;
    final now = DateTime.now().toUtc().toIso8601String();
    final id = await db.transaction((tx) async {
      final rows = await tx.query(
        'marks_drafts',
        where: 'id = ? AND user_id = ? AND status = ?',
        whereArgs: [draftId, userId, 'pending'],
        limit: 1,
      );
      if (rows.isEmpty) throw StateError('Pending marks draft not found.');
      final draft = rows.single;
      final payload = draft['entries_json']! as String;
      final existing = await tx.query(
        'marks_outbox',
        where: 'draft_id = ? AND user_id = ?',
        whereArgs: [draftId, userId],
        limit: 1,
      );
      if (existing.isNotEmpty) {
        final item = existing.single;
        if ((item['attempt_count']! as int) > 0 &&
            item['payload_json'] != payload) {
          throw StateError('The submitted marks payload is immutable.');
        }
        if (item['state'] == 'synced') {
          throw StateError('This marks draft is already synchronized.');
        }
        await tx.update(
            'marks_outbox',
            {
              'payload_json': payload,
              'state': 'queued',
              'last_error': null,
              'updated_at': now,
            },
            where: 'draft_id = ? AND user_id = ?',
            whereArgs: [draftId, userId]);
      } else {
        await tx.insert('marks_outbox', {
          'draft_id': draftId,
          'user_id': userId,
          'assessment_id': draft['assessment_id'],
          'idempotency_key': idempotencyKey,
          'payload_json': payload,
          'state': 'queued',
          'attempt_count': 0,
          'created_at': now,
          'updated_at': now,
        });
      }
      return draftId;
    });
    SyncStatusBus.notify();
    return id;
  }

  Future<List<Map<String, dynamic>>> queuedForUser(String userId) async {
    final rows = await (await database).query(
      'marks_outbox',
      where: 'user_id = ? AND state = ?',
      whereArgs: [userId, 'queued'],
      orderBy: 'created_at ASC',
    );
    return rows
        .map((row) => {
              ...row,
              'entries': (jsonDecode(row['payload_json']! as String) as List)
                  .cast<Map<String, dynamic>>(),
            })
        .toList();
  }

  Future<int> pendingCount(String userId) async =>
      (await (await database).rawQuery(
        "SELECT COUNT(*) AS count FROM marks_outbox WHERE user_id = ? AND state = 'queued'",
        [userId],
      ))
          .single['count']! as int;

  Future<int> blockedCount(String userId) async =>
      (await (await database).rawQuery(
        "SELECT COUNT(*) AS count FROM marks_outbox WHERE user_id = ? AND state = 'blocked'",
        [userId],
      ))
          .single['count']! as int;

  Future<List<Map<String, dynamic>>> blockedForUser(String userId) async {
    final rows = await (await database).query(
      'marks_outbox',
      where: 'user_id = ? AND state = ?',
      whereArgs: [userId, 'blocked'],
      orderBy: 'updated_at DESC',
    );
    return rows
        .map((row) => {
              ...row,
              'entries': (jsonDecode(row['payload_json']! as String) as List)
                  .cast<Map<String, dynamic>>(),
            })
        .toList();
  }

  Future<void> startAttempt(
      {required String draftId, required String userId}) async {
    final now = DateTime.now().toUtc().toIso8601String();
    await (await database).rawUpdate(
      "UPDATE marks_outbox SET attempt_count = attempt_count + 1, updated_at = ? WHERE draft_id = ? AND user_id = ? AND state = 'queued'",
      [now, draftId, userId],
    );
  }

  Future<void> recordFailure({
    required String draftId,
    required String userId,
    required String error,
    bool blocked = false,
  }) async {
    await (await database).update(
        'marks_outbox',
        {
          'last_error': error,
          'state': blocked ? 'blocked' : 'queued',
          'updated_at': DateTime.now().toUtc().toIso8601String(),
        },
        where: "draft_id = ? AND user_id = ? AND state = 'queued'",
        whereArgs: [draftId, userId]);
    SyncStatusBus.notify();
  }

  Future<bool> retryBlocked(
      {required String draftId, required String userId}) async {
    final changed = await (await database).update(
        'marks_outbox',
        {
          'state': 'queued',
          'last_error': null,
          'updated_at': DateTime.now().toUtc().toIso8601String(),
        },
        where: "draft_id = ? AND user_id = ? AND state = 'blocked'",
        whereArgs: [draftId, userId]);
    if (changed == 1) SyncStatusBus.notify();
    return changed == 1;
  }

  /// Removes a rejected queue item while retaining its editable local draft.
  Future<bool> discardBlocked(
      {required String draftId, required String userId}) async {
    final changed = await (await database).delete(
      'marks_outbox',
      where: "draft_id = ? AND user_id = ? AND state = 'blocked'",
      whereArgs: [draftId, userId],
    );
    if (changed == 1) SyncStatusBus.notify();
    return changed == 1;
  }

  Future<bool> markSynced(
      {required String draftId, required String userId}) async {
    final db = await database;
    final ok = await db.transaction((tx) async {
      final now = DateTime.now().toUtc().toIso8601String();
      final changed = await tx.update(
          'marks_drafts',
          {
            'status': 'synced',
            'updated_at': now,
          },
          where: "id = ? AND user_id = ? AND status = 'pending'",
          whereArgs: [draftId, userId]);
      if (changed == 1) {
        await tx.update(
            'marks_outbox',
            {
              'state': 'synced',
              'last_error': null,
              'updated_at': now,
            },
            where: 'draft_id = ? AND user_id = ?',
            whereArgs: [draftId, userId]);
      }
      return changed == 1;
    });
    if (ok) SyncStatusBus.notify();
    return ok;
  }

  Future<void> close() async {
    final db = _database;
    _database = null;
    await db?.close();
  }
}
