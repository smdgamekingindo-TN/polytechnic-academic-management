import 'dart:convert';
import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/auth_session_store.dart';
import 'package:pams_mobile/offline_cache_store.dart';
import 'package:pams_mobile/pams_api.dart';
import 'package:pams_mobile/question_papers_screen.dart';
import 'package:pams_mobile/resources_screen.dart';
import 'package:pams_mobile/session_controller.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _MemorySecureStorage implements SecureStorageBackend {
  final values = <String, String>{};

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async => values[key] = value;

  @override
  Future<void> delete(String key) async => values.remove(key);
}

class _MemoryOfflineCacheStore extends OfflineCacheStore {
  _MemoryOfflineCacheStore() : super(factory: databaseFactoryFfi);

  final _data = <String, Map<String, dynamic>>{};

  @override
  Future<void> put({
    required String userId,
    required String key,
    required Object payload,
  }) async {
    _data['$userId::$key'] = {
      'payload': payload,
      'updatedAt': '2026-12-14T00:00:00Z',
    };
  }

  @override
  Future<Map<String, dynamic>?> get(String userId, String key) async =>
      _data['$userId::$key'];

  @override
  Future<void> close() async {}
}

class _OfflinePamsApi extends PamsApi {
  @override
  Future<List<Map<String, dynamic>>> listCurriculums(String token) async {
    throw const SocketException('Offline');
  }
}

String _tokenWithExpiry(DateTime expiry) {
  final payload = base64Url
      .encode(
        utf8.encode(
          jsonEncode({'exp': expiry.millisecondsSinceEpoch ~/ 1000}),
        ),
      )
      .replaceAll('=', '');
  return 'header.$payload.signature';
}

SessionController _buildSessionController(String userId) {
  final controller = SessionController(
    sessionStore: AuthSessionStore(backend: _MemorySecureStorage()),
    onRefresh: (_) async => throw UnimplementedError(),
    isUnauthorized: (_) => false,
  );
  controller.setSession({
    'accessToken': _tokenWithExpiry(
      DateTime.now().toUtc().add(const Duration(hours: 1)),
    ),
    'refreshToken': 'refresh-token',
    'user': {'id': userId, 'role': 'TEACHER'},
  });
  return controller;
}

void main() {
  testWidgets('QuestionPapersScreen renders cached papers & bank offline',
      (tester) async {
    const userId = 'qp-user';
    final cache = _MemoryOfflineCacheStore();
    await cache.put(
      userId: userId,
      key: 'qp_snapshot_none',
      payload: {
        'curriculums': [
          {'id': 'c-1', 'code': 'C23', 'name': 'Polytechnic C23 Curriculum'}
        ],
        'subjects': [
          {
            'id': 's-1',
            'semester': 3,
            'code': 'CM301',
            'name': 'Operating Systems',
          }
        ],
        'units': [
          {
            'id': 'u-1',
            'unitNumber': 1,
            'title': 'Process Management',
            'topics': [
              {'id': 't-1', 'title': 'CPU Scheduling'}
            ],
          }
        ],
        'cos': [
          {'id': 'co-1', 'code': 'CO1', 'description': 'Explain OS concepts'}
        ],
        'bank': [
          {
            'id': 'q-1',
            'questionType': 'SHORT',
            'marks': 2,
            'prompt': 'Define a process control block.',
            'courseOutcome': {'code': 'CO1'},
          }
        ],
        'patterns': [
          {
            'id': 'pat-1',
            'name': 'Mid Sem 40M',
            'totalMarks': 40,
            'sections': const [],
          }
        ],
        'papers': [
          {
            'id': 'p-1',
            'title': 'OS Mid Sem Paper',
            'status': 'DRAFT',
            'totalMarks': 40,
            'versions': [
              {
                'id': 'pv-1',
                'version': 1,
                'generatedWithAi': false,
                'items': const [],
              }
            ],
          }
        ],
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        home: QuestionPapersScreen(
          api: _OfflinePamsApi(),
          sessionController: _buildSessionController(userId),
          user: const {'id': userId, 'role': 'TEACHER'},
          cacheStore: cache,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.text('Offline mode: showing cached question bank & papers.'),
      findsOneWidget,
    );
    expect(find.text('OS Mid Sem Paper'), findsOneWidget);

    await tester.tap(find.text('Question Bank'));
    await tester.pumpAndSettle();
    expect(find.text('Define a process control block.'), findsOneWidget);
  });

  testWidgets('ResourcesScreen renders cached academic resources offline',
      (tester) async {
    const userId = 'res-user';
    final cache = _MemoryOfflineCacheStore();
    await cache.put(
      userId: userId,
      key: 'resources_snapshot',
      payload: {
        'curriculums': [
          {'id': 'c-1', 'code': 'C23', 'name': 'C23'}
        ],
        'branches': [
          {'id': 'b-1', 'code': 'CM', 'name': 'Computer Engineering'}
        ],
        'resources': [
          {
            'id': 'r-1',
            'title': 'OS Unit 1 Notes',
            'resourceType': 'TEACHER_NOTES',
            'fileName': 'os_unit1.pdf',
            'sizeBytes': 1024,
            'semester': 3,
            'uploadedBy': {'fullName': 'Prof. Demo'},
          }
        ],
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        home: ResourcesScreen(
          api: _OfflinePamsApi(),
          sessionController: _buildSessionController(userId),
          user: const {'id': userId, 'role': 'TEACHER'},
          cacheStore: cache,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.text('Offline mode: showing cached academic resources.'),
      findsOneWidget,
    );
    expect(find.text('OS Unit 1 Notes'), findsOneWidget);
  });
}
