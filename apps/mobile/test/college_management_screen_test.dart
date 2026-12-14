import 'dart:convert';
import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/auth_session_store.dart';
import 'package:pams_mobile/college_management_screen.dart';
import 'package:pams_mobile/offline_cache_store.dart';
import 'package:pams_mobile/pams_api.dart';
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
  Future<Map<String, dynamic>> getCollege(String token) async {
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

void main() {
  testWidgets(
      'CollegeManagementScreen renders cached college structure across all 5 tabs offline',
      (tester) async {
    const userId = 'admin-user';
    final cache = _MemoryOfflineCacheStore();
    await cache.put(
      userId: userId,
      key: 'college_snapshot',
      payload: {
        'college': {
          'id': 'col-1',
          'name': 'Government Polytechnic Demo',
          'code': 'GPT-01',
          'attendanceThresholdPercent': 75,
          'academicTermLabel': 'Semester',
        },
        'calendar': [
          {
            'id': 'cal-1',
            'title': 'Classes Begin',
            'eventType': 'ACADEMIC',
            'startsOn': '2026-07-01T00:00:00Z',
            'endsOn': '2026-07-01T00:00:00Z',
          }
        ],
        'branches': [
          {'id': 'b-1', 'code': 'CM', 'name': 'Computer Engineering'}
        ],
        'years': [
          {'id': 'ay-1', 'name': '2026-27', 'isActive': true}
        ],
        'subjects': [
          {
            'id': 'sub-1',
            'code': 'CM101',
            'name': 'Programming in C',
            'type': 'THEORY',
            'branchId': 'b-1',
          }
        ],
        'teachers': [
          {
            'id': 't-1',
            'teacherCode': 'T01',
            'fullName': 'Prof. Demo',
            'department': 'Computer',
          }
        ],
        'assignments': const [],
        'rooms': [
          {
            'id': 'r-1',
            'code': 'CR-101',
            'name': 'Room 101',
            'roomType': 'CLASSROOM',
            'capacity': 60,
            'equipment': const ['Projector'],
          }
        ],
        'users': [
          {
            'id': 'u-1',
            'email': 'admin@example.test',
            'fullName': 'Admin User',
            'role': 'ADMIN',
            'isActive': true,
          }
        ],
        'yearId': 'ay-1',
        'branchId': 'b-1',
        'semesters': [
          {'id': 'sem-1', 'number': 1, 'academicYearId': 'ay-1'}
        ],
        'sections': [
          {
            'id': 'sec-1',
            'name': 'A',
            'yearOfStudy': 1,
            'branchId': 'b-1',
            'academicYearId': 'ay-1',
          }
        ],
        'students': [
          {
            'id': 'stu-1',
            'pin': '22CM01',
            'fullName': 'Synthetic Student',
            'status': 'ACTIVE',
          }
        ],
      },
    );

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
      'user': const {'id': userId, 'role': 'ADMIN'},
    });

    await tester.pumpWidget(
      MaterialApp(
        home: CollegeManagementScreen(
          api: _OfflinePamsApi(),
          sessionController: controller,
          user: const {'id': userId, 'role': 'ADMIN'},
          onSignOut: () async {},
          cacheStore: cache,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.text(
          'Offline mode: displaying locally cached college data (read-only).'),
      findsOneWidget,
    );
    expect(find.textContaining('Government Polytechnic Demo'), findsOneWidget);

    await tester.tap(find.text('Structure'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Computer Engineering'), findsOneWidget);

    await tester.tap(find.text('Faculty & Subjects'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Prof. Demo'), findsOneWidget);

    await tester.tap(find.text('Students & Rooms'));
    await tester.pumpAndSettle();
    expect(find.textContaining('22CM01'), findsOneWidget);

    await tester.tap(find.text('Import & Export'));
    await tester.pumpAndSettle();
    expect(find.text('Bulk CSV Import'), findsOneWidget);
  });
}
