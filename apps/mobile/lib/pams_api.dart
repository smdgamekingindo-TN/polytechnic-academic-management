import 'dart:convert';
import 'dart:io' show Platform;

import 'package:http/http.dart' as http;

class ApiException implements Exception {
  const ApiException(this.statusCode, this.message);

  final int statusCode;
  final String message;

  @override
  String toString() => message;
}

const _configuredApiBaseUrl = String.fromEnvironment('PAMS_API_BASE_URL');
const _configuredApiUrl = String.fromEnvironment('PAMS_API_URL');

String normalizeApiBaseUrl(String raw) {
  final trimmed = raw.trim().replaceAll(RegExp(r'/+$'), '');
  if (trimmed.endsWith('/api/v1')) return trimmed;
  return '$trimmed/api/v1';
}

String get apiBaseUrl {
  if (_configuredApiBaseUrl.isNotEmpty) {
    return normalizeApiBaseUrl(_configuredApiBaseUrl);
  }
  if (_configuredApiUrl.isNotEmpty) {
    return normalizeApiBaseUrl(_configuredApiUrl);
  }
  return Platform.isAndroid
      ? 'http://10.0.2.2:4000/api/v1'
      : 'http://127.0.0.1:4000/api/v1';
}

class PamsApi {
  PamsApi({http.Client? client, String? baseUrl})
      : _client = client ?? http.Client(),
        baseUrl = baseUrl ?? apiBaseUrl;

  final http.Client _client;
  final String baseUrl;

  Future<Map<String, dynamic>> _request(
    String path, {
    String? token,
    String method = 'GET',
    Map<String, dynamic>? body,
  }) async {
    final uri = Uri.parse('$baseUrl$path');
    final headers = <String, String>{'Content-Type': 'application/json'};
    if (token != null) headers['Authorization'] = 'Bearer $token';
    final request = http.Request(method, uri)..headers.addAll(headers);
    if (body != null) request.body = jsonEncode(body);
    final streamed = await _client.send(request);
    final response = await http.Response.fromStream(streamed);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      var message = 'Request failed (${response.statusCode}).';
      try {
        message = (jsonDecode(response.body) as Map<String, dynamic>)['error']
                ?['message'] as String? ??
            message;
      } catch (_) {}
      throw ApiException(response.statusCode, message);
    }
    if (response.body.isEmpty) return <String, dynamic>{};
    return jsonDecode(response.body) as Map<String, dynamic>;
  }

  Future<String> _requestText(String path, {String? token}) async {
    final uri = Uri.parse('$baseUrl$path');
    final headers = <String, String>{};
    if (token != null) headers['Authorization'] = 'Bearer $token';
    final request = http.Request('GET', uri)..headers.addAll(headers);
    final streamed = await _client.send(request);
    final response = await http.Response.fromStream(streamed);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(
        response.statusCode,
        'Export failed (${response.statusCode}).',
      );
    }
    return response.body;
  }

  // Authentication & Users
  Future<Map<String, dynamic>> signIn(String email, String password) =>
      _request('/auth/login',
          method: 'POST', body: {'email': email, 'password': password});

  Future<void> signOut(String refreshToken) async {
    await _request('/auth/logout',
        method: 'POST', body: {'refreshToken': refreshToken});
  }

  Future<Map<String, dynamic>> refreshSession(String refreshToken) =>
      _request('/auth/refresh',
          method: 'POST', body: {'refreshToken': refreshToken});

  Future<List<Map<String, dynamic>>> listUsers(String token) async =>
      _items(await _request('/auth/users', token: token), 'users');

  Future<Map<String, dynamic>> provisionUser(
    String token, {
    required String email,
    required String fullName,
    required String password,
    required String role,
    String? teacherId,
    List<String>? branchIds,
  }) async =>
      (await _request('/auth/users', token: token, method: 'POST', body: {
        'email': email,
        'fullName': fullName,
        'password': password,
        'role': role,
        if (teacherId != null && teacherId.isNotEmpty) 'teacherId': teacherId,
        if (branchIds != null) 'branchIds': branchIds,
      }))['user'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> updateUser(
    String token,
    String userId, {
    String? fullName,
    bool? isActive,
    List<String>? branchIds,
  }) async =>
      (await _request('/auth/users/${Uri.encodeComponent(userId)}',
          token: token,
          method: 'PATCH',
          body: {
            if (fullName != null) 'fullName': fullName,
            if (isActive != null) 'isActive': isActive,
            if (branchIds != null) 'branchIds': branchIds,
          }))['user'] as Map<String, dynamic>;

  // College & Calendar
  Future<Map<String, dynamic>> getCollege(String token) async =>
      (await _request('/college', token: token))['college']
          as Map<String, dynamic>;

  Future<Map<String, dynamic>> updateCollege(
    String token, {
    String? name,
    String? code,
    double? attendanceThresholdPercent,
  }) async =>
      (await _request('/college', token: token, method: 'PATCH', body: {
        if (name != null) 'name': name,
        if (code != null) 'code': code.isEmpty ? null : code,
        if (attendanceThresholdPercent != null)
          'attendanceThresholdPercent': attendanceThresholdPercent,
      }))['college'] as Map<String, dynamic>;

  Future<List<Map<String, dynamic>>> listCalendarEvents(
    String token, {
    String? academicYearId,
  }) async =>
      _items(
        await _request(
          academicYearId == null
              ? '/academic-calendar'
              : '/academic-calendar?academicYearId=${Uri.encodeQueryComponent(academicYearId)}',
          token: token,
        ),
        'events',
      );

  Future<Map<String, dynamic>> createCalendarEvent(
    String token, {
    String? academicYearId,
    required String title,
    required String eventType,
    required String startsOn,
    required String endsOn,
    String? description,
  }) async =>
      (await _request('/academic-calendar',
          token: token,
          method: 'POST',
          body: {
            if (academicYearId != null && academicYearId.isNotEmpty)
              'academicYearId': academicYearId,
            'title': title,
            'eventType': eventType,
            'startsOn': startsOn,
            'endsOn': endsOn,
            if (description != null && description.isNotEmpty)
              'description': description,
          }))['event'] as Map<String, dynamic>;

  Future<void> deleteCalendarEvent(String token, String eventId) async {
    await _request('/academic-calendar/${Uri.encodeComponent(eventId)}',
        token: token, method: 'DELETE');
  }

  // Branches
  Future<List<Map<String, dynamic>>> listBranches(String token) async =>
      _items(await _request('/branches', token: token), 'branches');

  Future<Map<String, dynamic>> createBranch(
    String token, {
    required String name,
    required String code,
  }) async =>
      (await _request('/branches',
              token: token,
              method: 'POST',
              body: {'name': name, 'code': code}))['branch']
          as Map<String, dynamic>;

  Future<Map<String, dynamic>> updateBranch(
    String token,
    String branchId, {
    String? name,
    String? code,
  }) async =>
      (await _request('/branches/${Uri.encodeComponent(branchId)}',
          token: token,
          method: 'PATCH',
          body: {
            if (name != null) 'name': name,
            if (code != null) 'code': code,
          }))['branch'] as Map<String, dynamic>;

  Future<void> deleteBranch(String token, String branchId) async {
    await _request('/branches/${Uri.encodeComponent(branchId)}',
        token: token, method: 'DELETE');
  }

  // Academic Years, Semesters & Sections
  Future<List<Map<String, dynamic>>> listAcademicYears(String token) async =>
      _items(await _request('/academic-years', token: token), 'academicYears');

  Future<Map<String, dynamic>> createAcademicYear(
    String token, {
    required String name,
    required String startsOn,
    required String endsOn,
  }) async =>
      (await _request('/academic-years', token: token, method: 'POST', body: {
        'name': name,
        'startsOn': startsOn,
        'endsOn': endsOn
      }))['academicYear'] as Map<String, dynamic>;

  Future<void> deleteAcademicYear(String token, String academicYearId) async {
    await _request('/academic-years/${Uri.encodeComponent(academicYearId)}',
        token: token, method: 'DELETE');
  }

  Future<List<Map<String, dynamic>>> listSemesters(
    String token,
    String academicYearId,
  ) async =>
      _items(
        await _request(
          '/academic-years/${Uri.encodeComponent(academicYearId)}/semesters',
          token: token,
        ),
        'semesters',
      );

  Future<Map<String, dynamic>> createSemester(
    String token,
    String academicYearId, {
    required int number,
    String? name,
  }) async =>
      (await _request(
        '/academic-years/${Uri.encodeComponent(academicYearId)}/semesters',
        token: token,
        method: 'POST',
        body: {
          'number': number,
          if (name != null && name.isNotEmpty) 'name': name,
        },
      ))['semester'] as Map<String, dynamic>;

  Future<void> deleteSemester(String token, String semesterId) async {
    await _request('/semesters/${Uri.encodeComponent(semesterId)}',
        token: token, method: 'DELETE');
  }

  Future<List<Map<String, dynamic>>> listSections(
    String token,
    String branchId, {
    String? academicYearId,
  }) async {
    final query = academicYearId == null
        ? ''
        : '?academicYearId=${Uri.encodeQueryComponent(academicYearId)}';
    return _items(
      await _request(
        '/branches/${Uri.encodeComponent(branchId)}/sections$query',
        token: token,
      ),
      'sections',
    );
  }

  Future<Map<String, dynamic>> createSection(
    String token,
    String branchId, {
    required String semesterId,
    required int yearOfStudy,
    required String name,
  }) async =>
      (await _request(
        '/branches/${Uri.encodeComponent(branchId)}/sections',
        token: token,
        method: 'POST',
        body: {
          'semesterId': semesterId,
          'yearOfStudy': yearOfStudy,
          'name': name,
        },
      ))['section'] as Map<String, dynamic>;

  Future<void> deleteSection(String token, String sectionId) async {
    await _request('/sections/${Uri.encodeComponent(sectionId)}',
        token: token, method: 'DELETE');
  }

  // Subjects, Teachers & Assignments
  Future<List<Map<String, dynamic>>> listSubjects(
    String token, {
    String? branchId,
  }) async {
    final query = branchId == null
        ? ''
        : '?branchId=${Uri.encodeQueryComponent(branchId)}';
    return _items(await _request('/subjects$query', token: token), 'subjects');
  }

  Future<Map<String, dynamic>> createSubject(
    String token, {
    required String branchId,
    required String code,
    required String name,
    required String type,
  }) async =>
      (await _request('/subjects', token: token, method: 'POST', body: {
        'branchId': branchId,
        'code': code,
        'name': name,
        'type': type,
      }))['subject'] as Map<String, dynamic>;

  Future<void> deleteSubject(String token, String subjectId) async {
    await _request('/subjects/${Uri.encodeComponent(subjectId)}',
        token: token, method: 'DELETE');
  }

  Future<List<Map<String, dynamic>>> listTeachers(
    String token, {
    String? search,
  }) async {
    final query = (search == null || search.trim().isEmpty)
        ? ''
        : '?search=${Uri.encodeQueryComponent(search.trim())}';
    return _items(await _request('/teachers$query', token: token), 'teachers');
  }

  Future<Map<String, dynamic>> createTeacher(
    String token, {
    required String teacherCode,
    required String fullName,
  }) async =>
      (await _request('/teachers', token: token, method: 'POST', body: {
        'teacherCode': teacherCode,
        'fullName': fullName,
      }))['teacher'] as Map<String, dynamic>;

  Future<void> deleteTeacher(String token, String teacherId) async {
    await _request('/teachers/${Uri.encodeComponent(teacherId)}',
        token: token, method: 'DELETE');
  }

  Future<List<Map<String, dynamic>>> assignments(String token) async => _items(
      await _request('/teaching-assignments', token: token), 'assignments');

  Future<Map<String, dynamic>> createAssignment(
    String token, {
    required String teacherId,
    required String subjectId,
    required String sectionId,
  }) async =>
      (await _request('/teaching-assignments',
          token: token,
          method: 'POST',
          body: {
            'teacherId': teacherId,
            'subjectId': subjectId,
            'sectionId': sectionId,
          }))['assignment'] as Map<String, dynamic>;

  Future<void> deleteAssignment(String token, String assignmentId) async {
    await _request('/teaching-assignments/${Uri.encodeComponent(assignmentId)}',
        token: token, method: 'DELETE');
  }

  // Students
  Future<List<Map<String, dynamic>>> students(
    String token,
    String sectionId,
  ) async =>
      _items(
          await _request(
              '/students?sectionId=${Uri.encodeQueryComponent(sectionId)}',
              token: token),
          'students');

  Future<List<Map<String, dynamic>>> listStudents(
    String token, {
    String? branchId,
    String? academicYearId,
    String? sectionId,
    String? search,
  }) async {
    final params = <String>[];
    if (branchId != null && branchId.isNotEmpty) {
      params.add('branchId=${Uri.encodeQueryComponent(branchId)}');
    }
    if (academicYearId != null && academicYearId.isNotEmpty) {
      params.add('academicYearId=${Uri.encodeQueryComponent(academicYearId)}');
    }
    if (sectionId != null && sectionId.isNotEmpty) {
      params.add('sectionId=${Uri.encodeQueryComponent(sectionId)}');
    }
    if (search != null && search.trim().isNotEmpty) {
      params.add('search=${Uri.encodeQueryComponent(search.trim())}');
    }
    final query = params.isEmpty ? '' : '?${params.join('&')}';
    return _items(await _request('/students$query', token: token), 'students');
  }

  Future<Map<String, dynamic>> createStudent(
    String token, {
    required String pin,
    required String fullName,
    required String academicYearId,
    required String sectionId,
  }) async =>
      (await _request('/students', token: token, method: 'POST', body: {
        'pin': pin,
        'fullName': fullName,
        'academicYearId': academicYearId,
        'sectionId': sectionId,
      }))['student'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> updateStudent(
    String token,
    String studentId, {
    String? pin,
    String? fullName,
  }) async =>
      (await _request('/students/${Uri.encodeComponent(studentId)}',
          token: token,
          method: 'PATCH',
          body: {
            if (pin != null) 'pin': pin,
            if (fullName != null) 'fullName': fullName,
          }))['student'] as Map<String, dynamic>;

  // Rooms & Labs
  Future<List<Map<String, dynamic>>> listRooms(
    String token, {
    String? branchId,
  }) async {
    final query = branchId == null
        ? ''
        : '?branchId=${Uri.encodeQueryComponent(branchId)}';
    return _items(await _request('/rooms$query', token: token), 'rooms');
  }

  Future<Map<String, dynamic>> createRoom(
    String token, {
    String? branchId,
    required String code,
    required String name,
    required String type,
    required int capacity,
    List<String> equipment = const [],
  }) async =>
      (await _request('/rooms', token: token, method: 'POST', body: {
        if (branchId != null && branchId.isNotEmpty) 'branchId': branchId,
        'code': code,
        'name': name,
        'type': type,
        'capacity': capacity,
        'equipment': equipment,
      }))['room'] as Map<String, dynamic>;

  Future<void> deleteRoom(String token, String roomId) async {
    await _request('/rooms/${Uri.encodeComponent(roomId)}',
        token: token, method: 'DELETE');
  }

  // Bulk Import & Export
  Future<Map<String, dynamic>> importStudents(
    String token, {
    required String academicYearId,
    required String sectionId,
    required List<Map<String, String>> students,
  }) =>
      _request('/imports/students', token: token, method: 'POST', body: {
        'academicYearId': academicYearId,
        'sectionId': sectionId,
        'students': students,
      });

  Future<Map<String, dynamic>> importTeachers(
    String token, {
    required List<Map<String, String>> teachers,
  }) =>
      _request('/imports/teachers',
          token: token, method: 'POST', body: {'teachers': teachers});

  Future<String> exportStudentsCsv(String token, {String? sectionId}) =>
      _requestText(
        sectionId == null
            ? '/exports/students'
            : '/exports/students?sectionId=${Uri.encodeQueryComponent(sectionId)}',
        token: token,
      );

  Future<String> exportTeachersCsv(String token) =>
      _requestText('/exports/teachers', token: token);

  // Attendance
  Future<
      List<
          Map<String,
              dynamic>>> sessions(String token, String sectionId) async => _items(
      await _request(
          '/attendance-sessions?sectionId=${Uri.encodeQueryComponent(sectionId)}',
          token: token),
      'sessions');

  Future<Map<String, dynamic>> session(String token, String id) async =>
      (await _request('/attendance-sessions/$id', token: token))['session']
          as Map<String, dynamic>;

  Future<String> createSession(
    String token,
    String assignmentId,
    String date,
    List<Map<String, dynamic>> records, {
    required String clientRequestId,
  }) async =>
      (await _request('/attendance-sessions',
          token: token,
          method: 'POST',
          body: {
            'teachingAssignmentId': assignmentId,
            'attendanceDate': date,
            'clientRequestId': clientRequestId,
            'records': records,
          }))['sessionId'] as String;

  Future<void> correctRecord(
    String token,
    String recordId,
    String status,
    String reason,
  ) async {
    await _request('/attendance-records/$recordId',
        token: token,
        method: 'PATCH',
        body: {'status': status, 'reason': reason});
  }

  // Marks
  Future<List<Map<String, dynamic>>> assessments(
    String token,
    String assignmentId,
  ) async =>
      _items(
        await _request(
          '/teaching-assignments/${Uri.encodeComponent(assignmentId)}/assessments',
          token: token,
        ),
        'assessments',
      );

  Future<Map<String, dynamic>> assessment(
    String token,
    String assessmentId,
  ) async =>
      (await _request('/assessments/${Uri.encodeComponent(assessmentId)}',
          token: token))['assessment'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> createAssessment(
    String token,
    String assignmentId, {
    required String title,
    required String category,
    required double maxMarks,
    String? assessmentDate,
  }) async =>
      (await _request(
        '/teaching-assignments/${Uri.encodeComponent(assignmentId)}/assessments',
        token: token,
        method: 'POST',
        body: {
          'title': title,
          'category': category,
          'maxMarks': maxMarks,
          if (assessmentDate != null && assessmentDate.isNotEmpty)
            'assessmentDate': assessmentDate,
        },
      ))['assessment'] as Map<String, dynamic>;

  Future<void> saveAssessmentMarks(
    String token,
    String assessmentId,
    List<Map<String, dynamic>> entries, {
    required String clientRequestId,
  }) async {
    await _request(
      '/assessments/${Uri.encodeComponent(assessmentId)}/marks',
      token: token,
      method: 'PUT',
      body: {'clientRequestId': clientRequestId, 'entries': entries},
    );
  }

  Future<Map<String, dynamic>> finalizeAssessment(
    String token,
    String assessmentId,
  ) async =>
      (await _request(
        '/assessments/${Uri.encodeComponent(assessmentId)}/finalize',
        token: token,
        method: 'POST',
      ))['assessment'] as Map<String, dynamic>;

  Future<String> exportAssessmentMarksCsv(
    String token,
    String assessmentId,
  ) =>
      _requestText(
        '/assessments/${Uri.encodeComponent(assessmentId)}/export',
        token: token,
      );

  Future<Map<String, dynamic>> getAssessmentQuestions(
    String token,
    String assessmentId,
  ) async =>
      (await _request(
        '/assessments/${Uri.encodeComponent(assessmentId)}/questions',
        token: token,
      ))['assessment'] as Map<String, dynamic>;

  Future<List<Map<String, dynamic>>> saveAssessmentQuestions(
    String token,
    String assessmentId,
    List<Map<String, dynamic>> questions,
  ) async =>
      _items(
        await _request(
          '/assessments/${Uri.encodeComponent(assessmentId)}/questions',
          token: token,
          method: 'PUT',
          body: {'questions': questions},
        ),
        'questions',
      );

  Future<Map<String, dynamic>> saveQuestionMarks(
    String token,
    String assessmentId,
    List<Map<String, dynamic>> entries, {
    String? reason,
  }) async =>
      _request(
        '/assessments/${Uri.encodeComponent(assessmentId)}/question-marks',
        token: token,
        method: 'PUT',
        body: {
          'entries': entries,
          if (reason != null && reason.isNotEmpty) 'reason': reason,
        },
      );

  // Reports
  Future<Map<String, dynamic>> sectionAttendanceSummary(
    String token,
    String sectionId, {
    double? threshold,
  }) async {
    final query = threshold == null
        ? 'sectionId=${Uri.encodeQueryComponent(sectionId)}'
        : 'sectionId=${Uri.encodeQueryComponent(sectionId)}&threshold=$threshold';
    return (await _request('/reports/attendance-summary?$query',
        token: token))['report'] as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> subjectAttendanceSummary(
    String token,
    String teachingAssignmentId, {
    double? threshold,
  }) async {
    final query = threshold == null
        ? 'teachingAssignmentId=${Uri.encodeQueryComponent(teachingAssignmentId)}'
        : 'teachingAssignmentId=${Uri.encodeQueryComponent(teachingAssignmentId)}&threshold=$threshold';
    return (await _request('/reports/subject-attendance?$query',
        token: token))['report'] as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> studentAttendanceHistory(
    String token,
    String studentId, {
    double? threshold,
  }) async {
    final query = threshold == null
        ? 'studentId=${Uri.encodeQueryComponent(studentId)}'
        : 'studentId=${Uri.encodeQueryComponent(studentId)}&threshold=$threshold';
    return (await _request('/reports/student-attendance?$query',
        token: token))['report'] as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> subjectMarksReport(
    String token,
    String teachingAssignmentId,
  ) async =>
      (await _request(
        '/reports/subject-marks?teachingAssignmentId=${Uri.encodeQueryComponent(teachingAssignmentId)}',
        token: token,
      ))['report'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> studentMarksReport(
    String token,
    String studentId,
  ) async =>
      (await _request(
        '/reports/student-marks?studentId=${Uri.encodeQueryComponent(studentId)}',
        token: token,
      ))['report'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> coAttainmentReport(
    String token,
    String teachingAssignmentId,
  ) async =>
      (await _request(
        '/reports/co-attainment?teachingAssignmentId=${Uri.encodeQueryComponent(teachingAssignmentId)}',
        token: token,
      ))['report'] as Map<String, dynamic>;

  // Timetable Configuration & Scheduling
  Future<List<Map<String, dynamic>>> listScheduleDays(String token) async =>
      _items(await _request('/schedule-days', token: token), 'scheduleDays');

  Future<Map<String, dynamic>> createScheduleDay(
    String token, {
    required int dayOfWeek,
    bool isWorking = true,
  }) async =>
      (await _request('/schedule-days', token: token, method: 'POST', body: {
        'dayOfWeek': dayOfWeek,
        'isWorking': isWorking
      }))['scheduleDay'] as Map<String, dynamic>;

  Future<void> deleteScheduleDay(String token, String dayId) async {
    await _request('/schedule-days/${Uri.encodeComponent(dayId)}',
        token: token, method: 'DELETE');
  }

  Future<List<Map<String, dynamic>>> listPeriodSlots(String token) async =>
      _items(await _request('/period-slots', token: token), 'periodSlots');

  Future<Map<String, dynamic>> createPeriodSlot(
    String token, {
    required int sequence,
    required String label,
    required int startsAtMinute,
    required int endsAtMinute,
    String type = 'PERIOD',
  }) async =>
      (await _request('/period-slots', token: token, method: 'POST', body: {
        'sequence': sequence,
        'label': label,
        'startsAtMinute': startsAtMinute,
        'endsAtMinute': endsAtMinute,
        'type': type,
      }))['periodSlot'] as Map<String, dynamic>;

  Future<void> deletePeriodSlot(String token, String slotId) async {
    await _request('/period-slots/${Uri.encodeComponent(slotId)}',
        token: token, method: 'DELETE');
  }

  Future<Map<String, dynamic>?> getTimetableRequirement(
    String token,
    String assignmentId,
  ) async {
    final res = await _request(
      '/teaching-assignments/${Uri.encodeComponent(assignmentId)}/timetable-requirement',
      token: token,
    );
    return res['requirement'] as Map<String, dynamic>?;
  }

  Future<Map<String, dynamic>> saveTimetableRequirement(
    String token,
    String assignmentId, {
    required int theoryPeriodsPerWeek,
    required int practicalPeriodsPerWeek,
    required int practicalSessionLength,
    String? requiredLabId,
  }) async =>
      (await _request(
        '/teaching-assignments/${Uri.encodeComponent(assignmentId)}/timetable-requirement',
        token: token,
        method: 'PUT',
        body: {
          'theoryPeriodsPerWeek': theoryPeriodsPerWeek,
          'practicalPeriodsPerWeek': practicalPeriodsPerWeek,
          'practicalSessionLength': practicalSessionLength,
          if (requiredLabId != null && requiredLabId.isNotEmpty)
            'requiredLabId': requiredLabId,
        },
      ))['requirement'] as Map<String, dynamic>;

  Future<List<Map<String, dynamic>>> listUnavailability(String token) async =>
      _items(
          await _request('/timetable/unavailability', token: token), 'records');

  Future<Map<String, dynamic>> createUnavailability(
    String token, {
    required String resourceType,
    required String resourceId,
    required int dayOfWeek,
    required int startsAtMinute,
    required int endsAtMinute,
    String? reason,
  }) async =>
      (await _request('/timetable/unavailability',
          token: token,
          method: 'POST',
          body: {
            'resourceType': resourceType,
            'resourceId': resourceId,
            'dayOfWeek': dayOfWeek,
            'startsAtMinute': startsAtMinute,
            'endsAtMinute': endsAtMinute,
            if (reason != null && reason.isNotEmpty) 'reason': reason,
          }))['record'] as Map<String, dynamic>;

  Future<void> deleteUnavailability(String token, String id) async {
    await _request('/timetable/unavailability/${Uri.encodeComponent(id)}',
        token: token, method: 'DELETE');
  }

  Future<List<Map<String, dynamic>>> listSectionTimetables(
    String token,
    String sectionId,
  ) async =>
      _items(
        await _request(
          '/sections/${Uri.encodeComponent(sectionId)}/timetables',
          token: token,
        ),
        'timetables',
      );

  Future<Map<String, dynamic>> createTimetableVersion(
    String token,
    String sectionId, {
    String? name,
  }) async =>
      (await _request(
        '/sections/${Uri.encodeComponent(sectionId)}/timetables',
        token: token,
        method: 'POST',
        body: {if (name != null && name.isNotEmpty) 'name': name},
      ))['timetable'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> getTimetable(
    String token,
    String timetableId,
  ) async =>
      (await _request('/timetables/${Uri.encodeComponent(timetableId)}',
          token: token))['timetable'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> generateTimetable(
    String token,
    String timetableId,
  ) =>
      _request('/timetables/${Uri.encodeComponent(timetableId)}/generate',
          token: token, method: 'POST');

  Future<Map<String, dynamic>> validateTimetable(
    String token,
    String timetableId,
  ) =>
      _request('/timetables/${Uri.encodeComponent(timetableId)}/validation',
          token: token);

  Future<Map<String, dynamic>> transitionTimetable(
    String token,
    String timetableId,
    String action,
  ) async =>
      (await _request(
        '/timetables/${Uri.encodeComponent(timetableId)}/transitions',
        token: token,
        method: 'POST',
        body: {'action': action},
      ))['timetable'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> createTimetableEntry(
    String token,
    String timetableId, {
    required int dayOfWeek,
    required String periodSlotId,
    required String teachingAssignmentId,
    String? roomId,
    required String sessionType,
  }) async =>
      (await _request(
        '/timetables/${Uri.encodeComponent(timetableId)}/entries',
        token: token,
        method: 'POST',
        body: {
          'dayOfWeek': dayOfWeek,
          'periodSlotId': periodSlotId,
          'teachingAssignmentId': teachingAssignmentId,
          if (roomId != null && roomId.isNotEmpty) 'roomId': roomId,
          'sessionType': sessionType,
        },
      ))['entry'] as Map<String, dynamic>;

  Future<void> deleteTimetableEntry(
    String token,
    String timetableId,
    String entryId,
  ) async {
    await _request(
      '/timetables/${Uri.encodeComponent(timetableId)}/entries/${Uri.encodeComponent(entryId)}',
      token: token,
      method: 'DELETE',
    );
  }

  // Curriculums, Units, Topics & Question Papers
  Future<List<Map<String, dynamic>>> listCurriculums(String token) async =>
      _items(await _request('/curriculums', token: token), 'curriculums');

  Future<Map<String, dynamic>> createCurriculum(
    String token, {
    required String code,
    required String name,
    List<int> admissionYears = const [],
    List<String> branchIds = const [],
  }) async =>
      (await _request('/curriculums', token: token, method: 'POST', body: {
        'code': code,
        'name': name,
        if (admissionYears.isNotEmpty) 'admissionYears': admissionYears,
        if (branchIds.isNotEmpty) 'branchIds': branchIds,
      }))['curriculum'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> createCurriculumSubject(
    String token,
    String curriculumId, {
    required String branchId,
    required int semester,
    required String code,
    required String name,
    required String type,
  }) async =>
      (await _request(
        '/curriculums/${Uri.encodeComponent(curriculumId)}/subjects',
        token: token,
        method: 'POST',
        body: {
          'branchId': branchId,
          'semester': semester,
          'code': code,
          'name': name,
          'type': type,
        },
      ))['subject'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> createCurriculumUnit(
    String token,
    String subjectId, {
    required int number,
    required String title,
  }) async =>
      (await _request(
        '/curriculum-subjects/${Uri.encodeComponent(subjectId)}/units',
        token: token,
        method: 'POST',
        body: {'number': number, 'title': title},
      ))['unit'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> createCurriculumTopic(
    String token,
    String unitId, {
    required int number,
    required String title,
  }) async =>
      (await _request(
        '/curriculum-units/${Uri.encodeComponent(unitId)}/topics',
        token: token,
        method: 'POST',
        body: {'number': number, 'title': title},
      ))['topic'] as Map<String, dynamic>;

  Future<List<Map<String, dynamic>>> listCurriculumSubjects(
    String token,
    String curriculumId,
  ) async =>
      _items(
        await _request(
          '/curriculums/${Uri.encodeComponent(curriculumId)}/subjects',
          token: token,
        ),
        'subjects',
      );

  Future<List<Map<String, dynamic>>> listCurriculumUnits(
    String token,
    String subjectId,
  ) async =>
      _items(
        await _request(
          '/curriculum-subjects/${Uri.encodeComponent(subjectId)}/units',
          token: token,
        ),
        'units',
      );

  Future<List<Map<String, dynamic>>> listCourseOutcomes(
    String token,
    String subjectId,
  ) async =>
      _items(
        await _request(
          '/curriculum-subjects/${Uri.encodeComponent(subjectId)}/course-outcomes',
          token: token,
        ),
        'courseOutcomes',
      );

  Future<Map<String, dynamic>> createCourseOutcome(
    String token,
    String subjectId, {
    required String code,
    required String description,
  }) async =>
      (await _request(
        '/curriculum-subjects/${Uri.encodeComponent(subjectId)}/course-outcomes',
        token: token,
        method: 'POST',
        body: {'code': code, 'description': description},
      ))['courseOutcome'] as Map<String, dynamic>;

  Future<List<Map<String, dynamic>>> listQuestionBank(
    String token, {
    String? subjectId,
  }) async {
    final query = subjectId == null
        ? ''
        : '?subjectId=${Uri.encodeQueryComponent(subjectId)}';
    return _items(
      await _request('/question-bank$query', token: token),
      'questions',
    );
  }

  Future<Map<String, dynamic>> createQuestionBankItem(
    String token, {
    required String subjectId,
    String? unitId,
    String? topicId,
    String? courseOutcomeId,
    required String questionType,
    required String prompt,
    List<String> options = const [],
    required int marks,
  }) async =>
      (await _request('/question-bank', token: token, method: 'POST', body: {
        'subjectId': subjectId,
        if (unitId != null) 'unitId': unitId,
        if (topicId != null) 'topicId': topicId,
        if (courseOutcomeId != null) 'courseOutcomeId': courseOutcomeId,
        'questionType': questionType,
        'prompt': prompt,
        'options': options,
        'marks': marks,
      }))['question'] as Map<String, dynamic>;

  Future<void> deleteQuestionBankItem(String token, String questionId) async {
    await _request('/question-bank/${Uri.encodeComponent(questionId)}',
        token: token, method: 'DELETE');
  }

  Future<List<Map<String, dynamic>>> listPaperPatterns(String token) async =>
      _items(await _request('/paper-patterns', token: token), 'patterns');

  Future<Map<String, dynamic>> createPaperPattern(
    String token, {
    required String name,
    required int totalMarks,
    required int durationMinutes,
    String? instructions,
    required List<Map<String, dynamic>> sections,
  }) async =>
      (await _request('/paper-patterns', token: token, method: 'POST', body: {
        'name': name,
        'totalMarks': totalMarks,
        'durationMinutes': durationMinutes,
        if (instructions != null && instructions.isNotEmpty)
          'instructions': instructions,
        'sections': sections,
      }))['pattern'] as Map<String, dynamic>;

  Future<List<Map<String, dynamic>>> listQuestionPapers(
    String token, {
    String? subjectId,
  }) async {
    final query = subjectId == null
        ? ''
        : '?subjectId=${Uri.encodeQueryComponent(subjectId)}';
    return _items(
      await _request('/question-papers$query', token: token),
      'papers',
    );
  }

  Future<Map<String, dynamic>> createQuestionPaper(
    String token, {
    required String subjectId,
    String? patternId,
    required String title,
    bool requiresHodApproval = false,
  }) async =>
      (await _request('/question-papers', token: token, method: 'POST', body: {
        'subjectId': subjectId,
        if (patternId != null) 'patternId': patternId,
        'title': title,
        'requiresHodApproval': requiresHodApproval,
      }))['paper'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> generateQuestionPaper(
    String token,
    String paperId, {
    List<String>? unitIds,
    List<String>? topicIds,
    required bool useAi,
  }) async =>
      (await _request(
        '/question-papers/${Uri.encodeComponent(paperId)}/generate',
        token: token,
        method: 'POST',
        body: {
          if (unitIds != null) 'unitIds': unitIds,
          if (topicIds != null) 'topicIds': topicIds,
          'useAi': useAi,
        },
      ))['paper'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> addQuestionPaperVersion(
    String token,
    String paperId, {
    required List<Map<String, dynamic>> items,
    String? sourceCoverageNote,
  }) async =>
      (await _request(
        '/question-papers/${Uri.encodeComponent(paperId)}/versions',
        token: token,
        method: 'POST',
        body: {
          'items': items,
          if (sourceCoverageNote != null)
            'sourceCoverageNote': sourceCoverageNote,
        },
      ))['paper'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> transitionQuestionPaper(
    String token,
    String paperId,
    String action, // submit-review | approve | reject
  ) async =>
      (await _request(
        '/question-papers/${Uri.encodeComponent(paperId)}/$action',
        token: token,
        method: 'POST',
      ))['paper'] as Map<String, dynamic>;

  // Admin Gemini AI Configuration
  Future<Map<String, dynamic>> getAiConfiguration(String token) async =>
      (await _request('/admin/ai-configuration', token: token))['configuration']
          as Map<String, dynamic>;

  Future<Map<String, dynamic>> saveAiConfiguration(
    String token, {
    String? apiKey,
    required String model,
    required bool enabled,
  }) async =>
      (await _request('/admin/ai-configuration',
          token: token,
          method: 'PUT',
          body: {
            if (apiKey != null && apiKey.isNotEmpty) 'apiKey': apiKey,
            'model': model,
            'enabled': enabled,
          }))['configuration'] as Map<String, dynamic>;

  Future<Map<String, dynamic>> testAiConfiguration(String token) =>
      _request('/admin/ai-configuration/test', token: token, method: 'POST');

  // Shared Academic Resources
  Future<List<Map<String, dynamic>>> listResources(
    String token, {
    String? curriculumId,
    String? branchId,
    int? semester,
    String? subjectId,
    String? resourceType,
    String? search,
    bool includePending = false,
  }) async {
    final params = <String>[];
    if (curriculumId != null) params.add('curriculumId=$curriculumId');
    if (branchId != null) params.add('branchId=$branchId');
    if (semester != null) params.add('semester=$semester');
    if (subjectId != null) params.add('subjectId=$subjectId');
    if (resourceType != null) params.add('resourceType=$resourceType');
    if (includePending) params.add('includePending=true');
    if (search != null && search.trim().isNotEmpty) {
      params.add('search=${Uri.encodeQueryComponent(search.trim())}');
    }
    final query = params.isEmpty ? '' : '?${params.join('&')}';
    return _items(
        await _request('/resources$query', token: token), 'resources');
  }

  Future<Map<String, dynamic>> beginResourceUpload(
    String token, {
    String? curriculumId,
    String? branchId,
    String? subjectId,
    String? unitId,
    String? topicId,
    int? semester,
    required String resourceType,
    required String title,
    String? description,
    required String fileName,
    required String mimeType,
    required int sizeBytes,
  }) =>
      _request('/resources/upload', token: token, method: 'POST', body: {
        if (curriculumId != null) 'curriculumId': curriculumId,
        if (branchId != null) 'branchId': branchId,
        if (subjectId != null) 'subjectId': subjectId,
        if (unitId != null) 'unitId': unitId,
        if (topicId != null) 'topicId': topicId,
        if (semester != null) 'semester': semester,
        'resourceType': resourceType,
        'title': title,
        if (description != null && description.isNotEmpty)
          'description': description,
        'fileName': fileName,
        'mimeType': mimeType,
        'sizeBytes': sizeBytes,
      });

  Future<void> uploadResourceBytes(
    String token,
    String uploadUrl,
    List<int> bytes,
    String mimeType,
  ) async {
    final resolvedUrl = uploadUrl.startsWith('http')
        ? uploadUrl
        : '${baseUrl.replaceFirst(RegExp(r'/api/v1$'), '')}$uploadUrl';
    final request = http.Request('PUT', Uri.parse(resolvedUrl))
      ..headers['Content-Type'] = mimeType
      ..bodyBytes = bytes;
    if (!uploadUrl.startsWith('http')) {
      request.headers['Authorization'] = 'Bearer $token';
    }
    final streamed = await _client.send(request);
    final res = await http.Response.fromStream(streamed);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiException(
        res.statusCode,
        _extractErrorMessage(
            res.body, 'File upload failed (${res.statusCode}).'),
      );
    }
  }

  Future<Map<String, dynamic>> completeResourceUpload(
    String token,
    String resourceId,
  ) async =>
      (await _request(
        '/resources/${Uri.encodeComponent(resourceId)}/complete',
        token: token,
        method: 'POST',
      ))['resource'] as Map<String, dynamic>;

  Future<void> deleteResource(String token, String resourceId) async {
    await _request(
      '/resources/${Uri.encodeComponent(resourceId)}',
      token: token,
      method: 'DELETE',
    );
  }

  Future<List<int>> downloadResourceBytes(
    String token,
    String resourceId,
  ) async {
    final info = await _request(
      '/resources/${Uri.encodeComponent(resourceId)}/download',
      token: token,
    );
    final url = info['url'] as String;
    final resolvedUrl = url.startsWith('http')
        ? url
        : '${baseUrl.replaceFirst(RegExp(r'/api/v1$'), '')}$url';
    final request = http.Request('GET', Uri.parse(resolvedUrl));
    if (!url.startsWith('http')) {
      request.headers['Authorization'] = 'Bearer $token';
    }
    final streamed = await _client.send(request);
    final res = await http.Response.fromStream(streamed);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiException(
        res.statusCode,
        _extractErrorMessage(res.body, 'Download failed (${res.statusCode}).'),
      );
    }
    return res.bodyBytes;
  }

  String _extractErrorMessage(String body, String fallback) {
    if (body.isEmpty) return fallback;
    try {
      final decoded = jsonDecode(body);
      if (decoded is Map<String, dynamic>) {
        final error = decoded['error'];
        if (error is Map<String, dynamic> && error['message'] is String) {
          return error['message'] as String;
        }
      }
    } catch (_) {
      // Ignore non-JSON error bodies
    }
    return fallback;
  }

  // Practical & Exam Allocation
  Future<List<Map<String, dynamic>>> listPracticalBatches(
    String token, {
    String? sectionId,
  }) async {
    final query = sectionId == null
        ? ''
        : '?sectionId=${Uri.encodeQueryComponent(sectionId)}';
    return _items(
        await _request('/practical-batches$query', token: token), 'batches');
  }

  Future<Map<String, dynamic>> createPracticalBatch(
    String token, {
    required String sectionId,
    required String subjectId,
    required String teacherId,
    required String roomId,
    required String name,
    required List<String> studentIds,
    List<String>? requiredEquipment,
    int? dayOfWeek,
    int? startsAtMinute,
    int? endsAtMinute,
  }) async =>
      (await _request('/practical-batches',
          token: token,
          method: 'POST',
          body: {
            'sectionId': sectionId,
            'subjectId': subjectId,
            'teacherId': teacherId,
            'roomId': roomId,
            'name': name,
            'studentIds': studentIds,
            if (requiredEquipment != null && requiredEquipment.isNotEmpty)
              'requiredEquipment': requiredEquipment,
            if (dayOfWeek != null) 'dayOfWeek': dayOfWeek,
            if (startsAtMinute != null) 'startsAtMinute': startsAtMinute,
            if (endsAtMinute != null) 'endsAtMinute': endsAtMinute,
          }))['batch'] as Map<String, dynamic>;

  Future<void> deletePracticalBatch(String token, String batchId) async {
    await _request('/practical-batches/${Uri.encodeComponent(batchId)}',
        token: token, method: 'DELETE');
  }

  Future<List<Map<String, dynamic>>> listExamSessions(String token) async =>
      _items(await _request('/exam-sessions', token: token), 'sessions');

  Future<Map<String, dynamic>> createExamSession(
    String token, {
    required String title,
    required String examDate,
    required int startsAtMinute,
    required int endsAtMinute,
  }) async =>
      (await _request('/exam-sessions', token: token, method: 'POST', body: {
        'title': title,
        'examDate': examDate,
        'startsAtMinute': startsAtMinute,
        'endsAtMinute': endsAtMinute,
      }))['session'] as Map<String, dynamic>;

  Future<void> deleteExamSession(String token, String sessionId) async {
    await _request('/exam-sessions/${Uri.encodeComponent(sessionId)}',
        token: token, method: 'DELETE');
  }

  Future<Map<String, dynamic>> allocateExamRoom(
    String token,
    String sessionId, {
    required String roomId,
    String? invigilatorTeacherId,
    required List<String> studentIds,
  }) async =>
      (await _request(
        '/exam-sessions/${Uri.encodeComponent(sessionId)}/rooms',
        token: token,
        method: 'POST',
        body: {
          'roomId': roomId,
          if (invigilatorTeacherId != null)
            'invigilatorTeacherId': invigilatorTeacherId,
          'studentIds': studentIds,
        },
      ))['allocation'] as Map<String, dynamic>;

  Future<String> exportExamSeatingCsv(String token, String sessionId) =>
      _requestText(
        '/exam-sessions/${Uri.encodeComponent(sessionId)}/export',
        token: token,
      );

  // Additional Reports
  Future<Map<String, dynamic>> facultyWorkloadReport(String token) async =>
      (await _request('/reports/faculty-workload', token: token))['report']
          as Map<String, dynamic>;

  Future<Map<String, dynamic>> semesterSummaryReport(
    String token,
    String semesterId,
  ) async =>
      (await _request(
        '/reports/semester-summary?semesterId=${Uri.encodeQueryComponent(semesterId)}',
        token: token,
      ))['report'] as Map<String, dynamic>;

  static List<Map<String, dynamic>> _items(
    Map<String, dynamic> response,
    String key,
  ) =>
      (response[key] as List<dynamic>).cast<Map<String, dynamic>>();
}
