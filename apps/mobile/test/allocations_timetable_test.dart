import 'dart:convert';
import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/allocations_screen.dart';
import 'package:pams_mobile/auth_session_store.dart';
import 'package:pams_mobile/offline_cache_store.dart';
import 'package:pams_mobile/pams_api.dart';
import 'package:pams_mobile/session_controller.dart';
import 'package:pams_mobile/timetable_screen.dart';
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
  Future<List<Map<String, dynamic>>> listBranches(String token) async {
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
    'user': {'id': userId, 'role': 'ADMIN'},
  });
  return controller;
}

void main() {
  testWidgets('AllocationsScreen renders cached practical & exam data offline',
      (tester) async {
    const userId = 'alloc-user';
    final cache = _MemoryOfflineCacheStore();
    await cache.put(
      userId: userId,
      key: 'allocations_snapshot',
      payload: {
        'branches': [
          {
            'id': 'b-1',
            'code': 'CM',
            'name': 'Computer Engineering & Technology',
          }
        ],
        'selectedBranchId': 'b-1',
        'sections': [
          {'id': 'sec-1', 'name': 'A', 'yearOfStudy': 1}
        ],
        'selectedSectionId': 'sec-1',
        'subjects': const [],
        'teachers': const [],
        'rooms': const [],
        'students': const [],
        'batches': [
          {
            'id': 'bat-1',
            'name': 'Batch B1',
            'subject': {'code': 'CM101', 'name': 'Programming Lab'},
            'teacher': {'fullName': 'Prof. Demo'},
            'room': {'code': 'LAB-1', 'capacity': 30},
            'students': [
              {'studentId': 's-1'}
            ],
          }
        ],
        'examSessions': [
          {
            'id': 'ex-1',
            'title': 'Mid Sem Exam',
            'examDate': '2026-12-20T09:00:00Z',
            'allocations': [
              {
                'room': {'code': 'HALL-1'},
                'assignments': [
                  {'studentId': 's-1'}
                ],
              }
            ],
          }
        ],
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        home: AllocationsScreen(
          api: _OfflinePamsApi(),
          sessionController: _buildSessionController(userId),
          user: const {'id': userId, 'role': 'ADMIN'},
          cacheStore: cache,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.text('Offline mode: displaying locally cached allocations.'),
      findsOneWidget,
    );
    expect(find.textContaining('Batch B1'), findsOneWidget);

    await tester.tap(find.text('Exam Room Seating'));
    await tester.pumpAndSettle();
    expect(find.text('Mid Sem Exam'), findsOneWidget);
  });

  testWidgets('TimetableScreen renders cached weekly timetable offline',
      (tester) async {
    const userId = 'tt-user';
    final cache = _MemoryOfflineCacheStore();
    await cache.put(
      userId: userId,
      key: 'timetable_snapshot_none',
      payload: {
        'branches': [
          {
            'id': 'b-1',
            'code': 'CM',
            'name': 'Computer Engineering & Technology',
          }
        ],
        'sections': [
          {'id': 'sec-1', 'name': 'A', 'yearOfStudy': 1}
        ],
        'versions': [
          {'id': 'tv-1', 'version': 1, 'status': 'PUBLISHED', 'name': 'Main'}
        ],
        'detail': {
          'id': 'tv-1',
          'version': 1,
          'status': 'PUBLISHED',
          'entries': [
            {
              'id': 'e-1',
              'dayOfWeek': 1,
              'periodSlotId': 'p-1',
              'sessionType': 'THEORY',
              'periodSlot': {'id': 'p-1', 'label': 'P1'},
              'teachingAssignment': {
                'subject': {'code': 'CM101', 'name': 'Programming'},
                'teacher': {'fullName': 'Prof. Demo'},
              },
              'room': {'code': 'CR-101'},
            }
          ],
        },
        'days': [
          {'id': 'd-1', 'dayOfWeek': 1, 'isWorking': true}
        ],
        'slots': [
          {
            'id': 'p-1',
            'label': 'P1',
            'slotType': 'PERIOD',
            'startsAtMinute': 540,
            'endsAtMinute': 600,
          }
        ],
        'assignments': const [],
        'teachers': const [],
        'rooms': const [],
        'unavailability': const [],
        'validation': null,
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        home: TimetableScreen(
          api: _OfflinePamsApi(),
          sessionController: _buildSessionController(userId),
          user: const {'id': userId, 'role': 'ADMIN'},
          cacheStore: cache,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('CM101'), findsOneWidget);
  });
}
