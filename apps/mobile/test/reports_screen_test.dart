import 'dart:convert';
import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/auth_session_store.dart';
import 'package:pams_mobile/offline_cache_store.dart';
import 'package:pams_mobile/pams_api.dart';
import 'package:pams_mobile/reports_screen.dart';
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

void main() {
  testWidgets('ReportsScreen renders cached offline reports across all 5 tabs',
      (tester) async {
    const userId = 'test-reports-user';
    final cache = _MemoryOfflineCacheStore();
    await cache.put(
      userId: userId,
      key: 'reports_snapshot',
      payload: {
        'branches': [
          {'id': 'b-1', 'code': 'CM', 'name': 'Computer Engineering'}
        ],
        'selectedBranchId': 'b-1',
        'sections': [
          {'id': 'sec-1', 'name': 'A', 'yearOfStudy': 1}
        ],
        'selectedSectionId': 'sec-1',
        'assignments': [
          {
            'id': 'asg-1',
            'subject': {'id': 'sub-1', 'code': 'CM101', 'name': 'Programming'},
            'section': {'id': 'sec-1', 'name': 'A'},
          }
        ],
        'selectedAssignmentId': 'asg-1',
        'students': [
          {'id': 'stu-1', 'pin': '22CM01', 'fullName': 'Synthetic Student'}
        ],
        'selectedStudentId': 'stu-1',
        'academicYears': [
          {'id': 'ay-1', 'name': '2026-27'}
        ],
        'selectedYearId': 'ay-1',
        'semesters': [
          {'id': 'sem-1', 'number': 1}
        ],
        'selectedSemesterId': 'sem-1',
        'workload': [
          {
            'teacherCode': 'T01',
            'fullName': 'Prof. Demo',
            'assignmentCount': 2,
            'theoryPeriodsPerWeek': 6,
            'practicalPeriodsPerWeek': 4,
            'totalPeriodsPerWeek': 10,
          }
        ],
        'attendanceReport': {
          'totalSessions': 10,
          'totalStudents': 1,
          'threshold': 75,
          'shortageCount': 0,
          'students': [
            {
              'pin': '22CM01',
              'fullName': 'Synthetic Student',
              'conductedSessions': 10,
              'presentSessions': 9,
              'absentSessions': 1,
              'attendancePercentage': 90,
              'isShortage': false,
            }
          ],
        },
        'subjectMarksReport': {
          'assessments': [
            {
              'title': 'Unit Test 1',
              'category': 'INTERNAL',
              'maxMarks': 20,
              'averageMarks': 18,
              'enteredCount': 1,
              'missingCount': 0,
              'status': 'FINALIZED',
            }
          ],
          'students': [
            {
              'pin': '22CM01',
              'fullName': 'Synthetic Student',
              'totalObtained': 18,
              'totalMaximum': 20,
              'percentage': 90,
              'missingCount': 0,
            }
          ],
        },
        'studentAttendanceReport': {
          'student': {'pin': '22CM01', 'fullName': 'Synthetic Student'},
          'totalPresent': 9,
          'totalConducted': 10,
          'overallPercentage': 90,
          'isShortage': false,
          'subjects': [
            {
              'code': 'CM101',
              'name': 'Programming',
              'present': 9,
              'conducted': 10,
              'attendancePercentage': 90,
            }
          ],
        },
        'studentMarksReport': {
          'student': {'pin': '22CM01', 'fullName': 'Synthetic Student'},
          'entries': [
            {
              'subjectCode': 'CM101',
              'title': 'Unit Test 1',
              'category': 'INTERNAL',
              'status': 'FINALIZED',
              'marks': 18,
              'maxMarks': 20,
            }
          ],
        },
        'coAttainmentReport': {
          'hasQuestionMarks': true,
          'outcomes': [
            {
              'code': 'CO1',
              'description': 'Understand programming fundamentals',
              'questionCount': 2,
              'entryCount': 2,
              'obtainedTotal': 18,
              'maxMarksTotal': 20,
              'attainmentPercentage': 90,
            }
          ],
        },
        'semesterReport': {
          'sections': [
            {
              'branchCode': 'CM',
              'yearOfStudy': 1,
              'sectionName': 'A',
              'studentCount': 1,
              'assignmentCount': 1,
            }
          ],
        },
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
        home: ReportsScreen(
          api: _OfflinePamsApi(),
          sessionController: controller,
          user: const {'id': userId, 'role': 'ADMIN'},
          cacheStore: cache,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.text('Offline mode: displaying locally cached reports.'),
      findsOneWidget,
    );
    expect(find.text('22CM01 — Synthetic Student'), findsOneWidget);

    await tester.tap(find.text('Marks'));
    await tester.pumpAndSettle();
    expect(find.text('Unit Test 1 (INTERNAL)'), findsOneWidget);

    await tester.tap(find.text('Student Detail'));
    await tester.pumpAndSettle();
    expect(find.text('CM101 — Unit Test 1'), findsOneWidget);

    await tester.tap(find.text('CO Attainment'));
    await tester.pumpAndSettle();
    expect(find.textContaining('CO1 — Understand programming fundamentals'),
        findsOneWidget);

    await tester.tap(find.text('Workload'));
    await tester.pumpAndSettle();
    expect(find.text('T01 — Prof. Demo'), findsOneWidget);

    await tester.tap(find.text('Semester'));
    await tester.pumpAndSettle();
    expect(find.text('CM • Year 1 • Section A'), findsOneWidget);
  });
}
