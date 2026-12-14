import 'dart:convert';

import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

/// Account-scoped SQLite cache for offline reading of timetables,
/// curriculum/syllabus, question bank, question papers, and resources.
class OfflineCacheStore {
  OfflineCacheStore({DatabaseFactory? factory, String? databasePath})
      : _factory = factory ?? databaseFactory,
        _databasePath = databasePath;

  final DatabaseFactory _factory;
  final String? _databasePath;
  Database? _database;

  Future<Database> get database async {
    final existing = _database;
    if (existing != null) return existing;
    final path = _databasePath ??
        p.join(await _factory.getDatabasesPath(), 'pams_cache.db');
    final db = await _factory.openDatabase(
      path,
      options: OpenDatabaseOptions(
        version: 1,
        onCreate: (db, _) async {
          await db.execute('''
            CREATE TABLE kv_cache (
              user_id TEXT NOT NULL,
              cache_key TEXT NOT NULL,
              payload_json TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              PRIMARY KEY(user_id, cache_key)
            )
          ''');
        },
      ),
    );
    _database = db;
    return db;
  }

  Future<void> put({
    required String userId,
    required String key,
    required Object payload,
  }) async {
    final db = await database;
    await db.insert(
      'kv_cache',
      {
        'user_id': userId,
        'cache_key': key,
        'payload_json': jsonEncode(payload),
        'updated_at': DateTime.now().toUtc().toIso8601String(),
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<Map<String, dynamic>?> get(String userId, String key) async {
    final db = await database;
    final rows = await db.query(
      'kv_cache',
      where: 'user_id = ? AND cache_key = ?',
      whereArgs: [userId, key],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    final row = rows.first;
    return {
      'payload': jsonDecode(row['payload_json'] as String),
      'updatedAt': row['updated_at'] as String,
    };
  }

  Future<void> close() async {
    final db = _database;
    _database = null;
    if (db != null && db.isOpen) await db.close();
  }
}
