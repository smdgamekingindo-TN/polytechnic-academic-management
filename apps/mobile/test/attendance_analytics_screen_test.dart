import 'dart:convert';
import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/attendance_analytics_screen.dart';
import 'package:pams_mobile/auth_session_store.dart';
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
  Future<Map<String, dynamic>> subjectAttendanceSummary(
    String token,
    String teachingAssignmentId, {
    double? threshold,
  }) async {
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
      'AttendanceAnalyticsScreen renders cached summary and shortage filter offline',
      (tester) async {
    const userId = 'teacher-att-1';
    const assignmentId = 'asg-1';
    final cache = _MemoryOfflineCacheStore();
    await cache.put(
      userId: userId,
      key: 'attendance_summary_$assignmentId',
      payload: {
        'totalSessions': 10,
        'threshold': 75,
        'shortageCount': 1,
        'monthly': [
          {'month': '2026-12', 'sessions': 10, 'attendancePercentage': 80}
        ],
        'students': [
          {
            'studentId': 's-1',
            'pin': '22CM01',
            'fullName': 'Present Student',
            'conductedSessions': 10,
            'presentSessions': 9,
            'absentSessions': 1,
            'attendancePercentage': 90,
            'isShortage': false,
          },
          {
            'studentId': 's-2',
            'pin': '22CM02',
            'fullName': 'Shortage Student',
            'conductedSessions': 10,
            'presentSessions': 6,
            'absentSessions': 4,
            'attendancePercentage': 60,
            'isShortage': true,
          },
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
      'refreshTokenExpiresAt':
          DateTime.now().toUtc().add(const Duration(days: 7)).toIso8601String(),
      'user': const {'id': userId, 'role': 'TEACHER'},
    });

    await tester.pumpWidget(
      MaterialApp(
        home: AttendanceAnalyticsScreen(
          api: _OfflinePamsApi(),
          sessionController: controller,
          assignmentId: assignmentId,
          subjectLabel: 'CM101',
          cacheStore: cache,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.text('Offline mode: displaying locally cached attendance summary.'),
      findsOneWidget,
    );
    expect(find.text('22CM01 — Present Student'), findsOneWidget);
    expect(find.text('22CM02 — Shortage Student'), findsOneWidget);

    await tester.tap(find.text('Shortage only'));
    await tester.pumpAndSettle();
    expect(find.text('22CM01 — Present Student'), findsNothing);
    expect(find.text('22CM02 — Shortage Student'), findsOneWidget);
  });
}
