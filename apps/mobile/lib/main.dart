// Flutter 3.50 temporarily deprecates the stable Material library during its
// package transition. Keep the supported Flutter SDK widgets until the
// replacement package is stable and compatible with this application.
import 'dart:convert';
import 'dart:io' show Platform;
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:uuid/uuid.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

import 'academic_calculators_screen.dart';
import 'attendance_draft_store.dart';
import 'marks_home_screen.dart';
import 'auth_session_store.dart';
import 'pams_theme.dart';
import 'session_controller.dart';

class ApiException implements Exception {
  const ApiException(this.statusCode, this.message);

  final int statusCode;
  final String message;

  @override
  String toString() => message;
}

const configuredApiBaseUrl = String.fromEnvironment('PAMS_API_BASE_URL');

String get apiBaseUrl => configuredApiBaseUrl.isNotEmpty
    ? configuredApiBaseUrl
    : Platform.isAndroid
        ? 'http://10.0.2.2:4000/api/v1'
        : 'http://127.0.0.1:4000/api/v1';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (Platform.isLinux || Platform.isWindows) {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  }
  runApp(const PamsApp());
}

class PamsApp extends StatelessWidget {
  const PamsApp({super.key, this.sessionStore});
  final AuthSessionStore? sessionStore;

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'PAMS',
        debugShowCheckedModeBanner: false,
        theme: buildPamsTheme(),
        home: PamsHomePage(sessionStore: sessionStore ?? AuthSessionStore()),
      );
}

class PamsApi {
  PamsApi({http.Client? client, String? baseUrl})
      : _client = client ?? http.Client(),
        baseUrl = baseUrl ?? apiBaseUrl;
  final http.Client _client;
  final String baseUrl;

  Future<Map<String, dynamic>> _request(String path,
      {String? token,
      String method = 'GET',
      Map<String, dynamic>? body}) async {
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

  Future<List<Map<String, dynamic>>> assignments(String token) async => _items(
      await _request('/teaching-assignments', token: token), 'assignments');
  Future<List<Map<String, dynamic>>> students(
          String token, String sectionId) async =>
      _items(
          await _request(
              '/students?sectionId=${Uri.encodeQueryComponent(sectionId)}',
              token: token),
          'students');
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
  Future<String> createSession(String token, String assignmentId, String date,
          List<Map<String, dynamic>> records, {required String clientRequestId}) async =>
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
      String token, String recordId, String status, String reason) async {
    await _request('/attendance-records/$recordId',
        token: token,
        method: 'PATCH',
        body: {'status': status, 'reason': reason});
  }

  Future<List<Map<String, dynamic>>> assessments(
          String token, String assignmentId) async =>
      _items(
        await _request(
          '/teaching-assignments/${Uri.encodeComponent(assignmentId)}/assessments',
          token: token,
        ),
        'assessments',
      );

  Future<Map<String, dynamic>> assessment(String token, String assessmentId) async =>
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

  static List<Map<String, dynamic>> _items(
          Map<String, dynamic> response, String key) =>
      (response[key] as List<dynamic>).cast<Map<String, dynamic>>();
}

class PamsHomePage extends StatefulWidget {
  const PamsHomePage({super.key, required this.sessionStore});
  final AuthSessionStore sessionStore;

  @override
  State<PamsHomePage> createState() => _PamsHomePageState();
}

class _PamsHomePageState extends State<PamsHomePage> {
  final _api = PamsApi();
  late final SessionController _sessionController = SessionController(
    sessionStore: widget.sessionStore,
    onRefresh: _api.refreshSession,
    isUnauthorized: (error) => error is ApiException && error.statusCode == 401,
    onSessionExpired: (message) {
      if (!mounted) return;
      setState(() {
        _accessToken = null;
        _refreshToken = null;
        _user = null;
        _restoreError = message;
      });
    },
  );
  String? _accessToken;
  String? _refreshToken;
  Map<String, dynamic>? _user;
  bool _restoringSession = true;
  String? _restoreError;

  @override
  void initState() {
    super.initState();
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    try {
      final stored = await widget.sessionStore.read();
      if (stored == null) return;

      final user = Map<String, dynamic>.from(stored['user'] as Map);
      if (user['role'] != 'TEACHER') {
        await widget.sessionStore.clear();
        return;
      }

      var session = stored;
      if (!AuthSessionStore.accessTokenIsUsable(stored)) {
        final refreshExpiry = DateTime.tryParse(
          stored['refreshTokenExpiresAt'] as String? ?? '',
        );
        if (refreshExpiry == null || !refreshExpiry.isAfter(DateTime.now().toUtc())) {
          await widget.sessionStore.clear();
          return;
        }
        try {
          session = await _api.refreshSession(stored['refreshToken'] as String);
          if ((session['user'] as Map<String, dynamic>)['role'] != 'TEACHER') {
            await widget.sessionStore.clear();
            return;
          }
          await widget.sessionStore.save(session);
        } on ApiException catch (error) {
          if (error.statusCode == 401) {
            await widget.sessionStore.clear();
          } else {
            _restoreError = 'Could not refresh your session. Check your connection and sign in again.';
          }
          return;
        } catch (_) {
          _restoreError = 'Could not refresh your session. Check your connection and sign in again.';
          return;
        }
      }

      if (!mounted) return;
      _sessionController.setSession(session);
      setState(() {
        _accessToken = session['accessToken'] as String;
        _refreshToken = session['refreshToken'] as String;
        _user = Map<String, dynamic>.from(session['user'] as Map);
      });
    } catch (_) {
      _restoreError = 'Secure session storage could not be accessed. Sign in again.';
    } finally {
      if (mounted) setState(() => _restoringSession = false);
    }
  }

  Future<void> _signedIn(Map<String, dynamic> result) async {
    await widget.sessionStore.save(result);
    _sessionController.setSession(result);
    if (!mounted) return;
    setState(() {
      _accessToken = result['accessToken'] as String;
      _refreshToken = result['refreshToken'] as String;
      _user = result['user'] as Map<String, dynamic>;
      _restoreError = null;
    });
  }

  Future<void> _signOut() async {
    final refresh = _refreshToken;
    // Remove local credentials first; a network failure must not keep the
    // teacher signed in on this device.
    _sessionController.setSession(null);
    await widget.sessionStore.clear();
    if (mounted) {
      setState(() {
        _accessToken = null;
        _refreshToken = null;
        _user = null;
      });
    }
    if (refresh != null) {
      try {
        await _api.signOut(refresh);
      } catch (_) {/* Local sign-out remains effective. */}
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_restoringSession) {
      return const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    }
    if (_accessToken == null || _user == null) {
      return SignInScreen(
        api: _api,
        onSignedIn: _signedIn,
        initialError: _restoreError,
      );
    }
    return AttendanceHome(
      api: _api,
      sessionController: _sessionController,
      user: _user!,
      onSignOut: _signOut,
    );
  }
}

class SignInScreen extends StatefulWidget {
  const SignInScreen({
    super.key,
    required this.api,
    required this.onSignedIn,
    this.initialError,
  });
  final PamsApi api;
  final Future<void> Function(Map<String, dynamic>) onSignedIn;
  final String? initialError;
  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  bool _obscurePassword = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _error = widget.initialError;
  }

  Future<void> _submit() async {
    if (_email.text.trim().isEmpty || _password.text.isEmpty) {
      setState(() => _error = 'Enter your college email and password.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final result =
          await widget.api.signIn(_email.text.trim(), _password.text);
      final user = result['user'] as Map<String, dynamic>;
      if (user['role'] != 'TEACHER') {
        throw Exception(
            'This mobile attendance workspace is for teacher accounts.');
      }
      await widget.onSignedIn(result);
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
            child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Card(
                child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.school_outlined,
                            size: 48, color: Color(0xFF5148C9)),
                        const SizedBox(height: 14),
                        Text('PAMS Teacher',
                            textAlign: TextAlign.center,
                            style: Theme.of(context)
                                .textTheme
                                .headlineSmall
                                ?.copyWith(fontWeight: FontWeight.bold)),
                        const SizedBox(height: 6),
                        const Text(
                            'Sign in to manage your assigned class attendance.',
                            textAlign: TextAlign.center),
                        const SizedBox(height: 24),
                        TextField(
                            controller: _email,
                            keyboardType: TextInputType.emailAddress,
                            autocorrect: false,
                            decoration: const InputDecoration(
                                labelText: 'College email',
                                prefixIcon: Icon(Icons.email_outlined))),
                        const SizedBox(height: 14),
                        TextField(
                            controller: _password,
                            obscureText: _obscurePassword,
                            decoration: InputDecoration(
                                labelText: 'Password',
                                prefixIcon: const Icon(Icons.lock_outline),
                                suffixIcon: IconButton(
                                  tooltip: _obscurePassword
                                      ? 'Show password'
                                      : 'Hide password',
                                  onPressed: () => setState(
                                    () => _obscurePassword = !_obscurePassword,
                                  ),
                                  icon: Icon(
                                    _obscurePassword
                                        ? Icons.visibility_outlined
                                        : Icons.visibility_off_outlined,
                                  ),
                                )),
                            onSubmitted: (_) => _busy ? null : _submit()),
                        if (_error != null)
                          Padding(
                              padding: const EdgeInsets.only(top: 12),
                              child: Text(_error!,
                                  style: const TextStyle(color: Colors.red))),
                        const SizedBox(height: 18),
                        FilledButton(
                            onPressed: _busy ? null : _submit,
                            child: Padding(
                                padding: const EdgeInsets.all(12),
                                child:
                                    Text(_busy ? 'Signing in…' : 'Sign in'))),
                        const SizedBox(height: 8),
                        const Text(
                            'Connection required for sign-in and server operations.',
                            textAlign: TextAlign.center,
                            style:
                                TextStyle(fontSize: 11, color: Colors.black54)),
                      ],
                    )),
              )),
        )),
      );
}

class AttendanceHome extends StatefulWidget {
  const AttendanceHome(
      {super.key,
      required this.api,
      required this.sessionController,
      required this.user,
      required this.onSignOut});
  final PamsApi api;
  final SessionController sessionController;
  final Map<String, dynamic> user;
  final VoidCallback onSignOut;
  @override
  State<AttendanceHome> createState() => _AttendanceHomeState();
}

class _AttendanceHomeState extends State<AttendanceHome> with WidgetsBindingObserver {
  final _draftStore = AttendanceDraftStore();
  final _uuid = const Uuid();
  final _searchController = TextEditingController();
  String _searchQuery = '';
  String? _draftNotice;
  String? _rosterNotice;
  List<Map<String, dynamic>> _assignments = [];
  List<Map<String, dynamic>> _students = [];
  List<Map<String, dynamic>> _sessions = [];
  Map<String, String> _marks = {};
  String? _assignmentId;
  String _date = _today();
  bool _loading = true;
  bool _saving = false;
  bool _syncingOutbox = false;
  int _queuedSyncCount = 0;
  int _blockedSyncCount = 0;
  List<Map<String, dynamic>> _blockedOutbox = [];
  String? _error;
  String? _notice;
  static String _today() => DateTime.now().toIso8601String().substring(0, 10);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadAssignments();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && !_loading && !_syncingOutbox) {
      _loadAssignments();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _searchController.dispose();
    super.dispose();
  }

  List<Map<String, dynamic>> get _filteredStudents {
    final query = _searchQuery.trim().toLowerCase();
    if (query.isEmpty) return _students;
    return _students.where((student) {
      final name = (student['fullName'] as String? ?? '').toLowerCase();
      final pin = (student['pin'] as String? ?? '').toLowerCase();
      return name.contains(query) || pin.contains(query);
    }).toList();
  }

  bool get _hasSavedRegisterForDate {
    final assignmentId = _assignmentId;
    if (assignmentId == null) return false;
    return _sessions.any((session) {
      final ta = session['teachingAssignment'] as Map<String, dynamic>?;
      final date = (session['attendanceDate'] as String? ?? '');
      return ta?['id'] == assignmentId && date.startsWith(_date);
    });
  }

  void _markAll(String status) {
    setState(() {
      _marks = {
        for (final student in _students) student['id'] as String: status,
      };
    });
  }

  Future<void> _loadAssignments() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final userId = widget.user['id'] as String?;
    if (userId == null) {
      setState(() {
        _error = 'The signed-in teacher account is missing its user ID.';
        _loading = false;
      });
      return;
    }
    try {
      final items = await widget.sessionController.runAuthenticated(
        (token) => widget.api.assignments(token),
      );
      try {
        await _draftStore.cacheAssignments(userId: userId, assignments: items);
      } catch (_) {
        _rosterNotice = 'Assignments loaded online, but the local cache could not be updated.';
      }
      if (!mounted) return;
      setState(() {
        _assignments = items;
        _assignmentId = items.isEmpty ? null : items.first['id'] as String;
      });
    } catch (error) {
      if (error is ApiException && error.statusCode < 500) {
        if (mounted) {
          setState(() {
            _error = _message(error);
            _loading = false;
          });
        }
        return;
      }
      final cached = await _draftStore.cachedAssignments(userId);
      if (cached == null) {
        if (mounted) {
          setState(() => _error =
              'Could not load assignments: ${_message(error)}. No offline assignment cache is available yet.');
        }
        if (mounted) setState(() => _loading = false);
        return;
      }
      if (!mounted) return;
      final cachedAt = DateTime.parse(cached['cachedAt'] as String).toLocal();
      setState(() {
        _assignments = (cached['items'] as List).cast<Map<String, dynamic>>();
        _assignmentId = _assignments.isEmpty ? null : _assignments.first['id'] as String;
        _rosterNotice = 'Offline mode · assignments cached ${_formatCacheTime(cachedAt)}.';
      });
    }
    if (_assignmentId != null) await _loadSelected();
    await _refreshOutboxCounts();
    await _syncPendingOutbox();
    if (_assignments.isEmpty && mounted && _error == null) {
      setState(() => _error = 'No teaching assignments are available for this account.');
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _loadSelected() async {
    final assignment = _selected;
    if (assignment == null) return;
    final userId = widget.user['id'] as String?;
    if (userId == null) return;
    setState(() {
      _loading = true;
      _error = null;
      _draftNotice = null;
    });
    final sectionId = assignment['sectionId'] as String;
    List<Map<String, dynamic>> roster;
    try {
      roster = await widget.sessionController.runAuthenticated(
        (token) => widget.api.students(token, sectionId),
      );
      try {
        await _draftStore.cacheRoster(
          userId: userId,
          assignmentId: assignment['id'] as String,
          sectionId: sectionId,
          students: roster,
        );
        if (mounted) setState(() => _rosterNotice = null);
      } catch (_) {
        if (mounted) {
          setState(() => _rosterNotice =
              'Roster loaded online, but the local cache could not be updated.');
        }
      }
    } catch (error) {
      if (error is ApiException && error.statusCode < 500) {
        if (mounted) {
          setState(() {
            _error = _message(error);
            _loading = false;
          });
        }
        return;
      }
      final cached = await _draftStore.cachedRoster(
        userId: userId,
        assignmentId: assignment['id'] as String,
      );
      if (cached == null || cached['sectionId'] != sectionId) {
        if (mounted) {
          setState(() {
            _error =
                'Could not load this class roster: ${_message(error)}. Open this class online once to enable offline access.';
            _loading = false;
          });
        }
        return;
      }
      roster = (cached['students'] as List).cast<Map<String, dynamic>>();
      final cachedAt = DateTime.parse(cached['cachedAt'] as String).toLocal();
      if (mounted) {
        setState(() => _rosterNotice =
            'Offline roster · last refreshed ${_formatCacheTime(cachedAt)}. Verify recent enrolment changes when online.');
      }
    }

    List<Map<String, dynamic>> sessions = [];
    try {
      sessions = await widget.sessionController.runAuthenticated(
        (token) => widget.api.sessions(token, sectionId),
      );
      try {
        await _draftStore.cacheSessions(
          userId: userId,
          sectionId: sectionId,
          sessions: sessions,
        );
      } catch (_) {
        // A cache write failure must not discard the fresh online result.
      }
    } catch (error) {
      if (error is ApiException && error.statusCode < 500) {
        if (mounted) setState(() => _error = _message(error));
      } else {
        final cached = await _draftStore.cachedSessions(
          userId: userId,
          sectionId: sectionId,
        );
        if (cached != null) {
          sessions = (cached['items'] as List).cast<Map<String, dynamic>>();
          final cachedAt = DateTime.parse(cached['cachedAt'] as String).toLocal();
          if (mounted) {
            setState(() => _rosterNotice = [
              _rosterNotice,
              'Offline session history · last refreshed ${_formatCacheTime(cachedAt)}.',
            ].whereType<String>().join(' '));
          }
        } else if (mounted) {
          setState(() => _rosterNotice = [
            _rosterNotice,
            'Saved registers are unavailable offline.',
          ].whereType<String>().join(' '));
        }
      }
    }
    if (!mounted) return;
    setState(() {
      _students = roster;
      _marks = {
        for (final student in roster) student['id'] as String: 'PRESENT'
      };
      _sessions = sessions;
    });
    await _restoreDraft();
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _refreshOutboxCounts() async {
    final userId = widget.user['id'] as String?;
    if (userId == null) return;
    final queued = await _draftStore.pendingOutboxCount(userId);
    final blocked = await _draftStore.blockedOutboxCount(userId);
    final blockedItems = await _draftStore.blockedOutboxForUser(userId);
    if (mounted) {
      setState(() {
        _queuedSyncCount = queued;
        _blockedSyncCount = blocked;
        _blockedOutbox = blockedItems;
      });
    }
  }

  Future<void> _retryBlockedSubmission(String draftId) async {
    final userId = widget.user['id'] as String?;
    if (userId == null || _syncingOutbox) return;
    final changed = await _draftStore.retryBlockedOutbox(draftId: draftId, userId: userId);
    if (!changed) return;
    await _refreshOutboxCounts();
    await _syncPendingOutbox();
  }

  Future<void> _confirmDiscardBlockedSubmission(String draftId) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Remove failed submission?'),
        content: const Text(
          'This removes the failed sync entry. Your local attendance draft '
          'will be kept so you can review and submit it again.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await _discardBlockedSubmission(draftId);
    }
  }

  Future<void> _discardBlockedSubmission(String draftId) async {
    final userId = widget.user['id'] as String?;
    if (userId == null) return;
    final changed = await _draftStore.discardBlockedOutbox(draftId: draftId, userId: userId);
    if (!changed) return;
    await _refreshOutboxCounts();
    if (mounted) {
      setState(() => _notice = 'Failed submission removed. Its local draft is retained; review or edit the marks before submitting again.');
    }
  }

  Future<int> _syncPendingOutbox() async {
    final userId = widget.user['id'] as String?;
    if (userId == null || _syncingOutbox) return 0;
    final queued = await _draftStore.queuedOutboxForUser(userId);
    if (queued.isEmpty) {
      await _refreshOutboxCounts();
      return 0;
    }
    if (mounted) setState(() => _syncingOutbox = true);
    var synced = 0;
    String? retryError;
    try {
      for (final item in queued) {
        final draftId = item['draft_id'] as String;
        await _draftStore.startOutboxAttempt(draftId: draftId, userId: userId);
        try {
          final sessionId = await widget.sessionController.runAuthenticated(
            (token) => widget.api.createSession(
              token,
              item['assignment_id'] as String,
              item['attendance_date'] as String,
              (item['records'] as List).cast<Map<String, dynamic>>(),
              clientRequestId: item['idempotency_key'] as String,
            ),
          );
          final marked = await _draftStore.markSynced(
            id: draftId,
            userId: userId,
            serverSessionId: sessionId,
          );
          if (marked) synced++;
        } catch (error) {
          final blocked = error is ApiException &&
              [400, 404, 409, 422].contains(error.statusCode);
          await _draftStore.recordOutboxFailure(
            draftId: draftId,
            userId: userId,
            error: _message(error),
            blocked: blocked,
          );
          if (!blocked) {
            retryError = _message(error);
            break;
          }
        }
      }
      await _refreshOutboxCounts();
      if (synced > 0 && mounted) {
        setState(() => _notice = '$synced attendance register(s) synchronized.');
        await _loadSelected();
      } else if (retryError != null && mounted) {
        setState(() => _notice = 'Saved locally. Sync will retry when the connection is available. $retryError');
      } else if (_blockedSyncCount > 0 && mounted) {
        setState(() => _notice = '$_blockedSyncCount register(s) need attention and were not retried automatically.');
      }
      return synced;
    } finally {
      if (mounted) setState(() => _syncingOutbox = false);
    }
  }

  static String _formatCacheTime(DateTime value) {
    final local = value.toLocal();
    final date = '${local.year.toString().padLeft(4, '0')}-'
        '${local.month.toString().padLeft(2, '0')}-'
        '${local.day.toString().padLeft(2, '0')}';
    final time = '${local.hour.toString().padLeft(2, '0')}:'
        '${local.minute.toString().padLeft(2, '0')}';
    return '$date $time';
  }

  Map<String, dynamic>? get _selected {
    for (final item in _assignments) {
      if (item['id'] == _assignmentId) return item;
    }
    return null;
  }

  Future<void> _restoreDraft() async {
    final assignment = _selected;
    final userId = widget.user['id'] as String?;
    if (assignment == null || userId == null) return;
    try {
      final drafts = await _draftStore.draftsForUser(userId);
      Map<String, dynamic>? draft;
      for (final item in drafts) {
        if (item['assignment_id'] == assignment['id'] &&
            item['attendance_date'] == _date &&
            item['status'] == 'pending') {
          draft = item;
          break;
        }
      }
      if (draft == null || !mounted) return;
      final restored = <String, String>{};
      for (final record
          in (draft['records'] as List).cast<Map<String, dynamic>>()) {
        final studentId = record['studentId'];
        final status = record['status'];
        if (studentId is String &&
            (status == 'PRESENT' || status == 'ABSENT')) {
          restored[studentId] = status as String;
        }
      }
      setState(() {
        _marks = {
          for (final student in _students)
            student['id'] as String: restored[student['id']] ?? 'PRESENT'
        };
        _draftNotice = 'Restored a local draft for $_date.';
      });
    } catch (e) {
      if (mounted) {
        setState(() =>
            _error = 'Could not restore local draft: ${_message(e)}');
      }
    }
  }

  Future<void> _saveDraft() async {
    final assignment = _selected;
    final userId = widget.user['id'] as String?;
    if (assignment == null || userId == null || _students.isEmpty) return;
    setState(() {
      _saving = true;
      _error = null;
      _notice = null;
    });
    try {
      final records = _students
          .map((student) => {
                'studentId': student['id'],
                'status': _marks[student['id']] ?? 'PRESENT',
              })
          .toList();
      await _draftStore.saveDraft(
        id: _uuid.v4(),
        userId: userId,
        assignmentId: assignment['id'] as String,
        attendanceDate: _date,
        records: records,
      );
      if (mounted) {
        setState(() => _draftNotice =
            'Draft saved on this device · not submitted to the college.');
      }
    } catch (e) {
      if (mounted) {
        setState(() =>
            _error = 'Could not save local draft: ${_message(e)}');
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _save() async {
    final assignment = _selected;
    if (assignment == null || _students.isEmpty) return;
    setState(() {
      _saving = true;
      _error = null;
      _notice = null;
    });
    try {
      final records = _students
          .map((s) =>
              {'studentId': s['id'], 'status': _marks[s['id']] ?? 'PRESENT'})
          .toList();
      final userId = widget.user['id'] as String?;
      if (userId == null) {
        throw StateError('The signed-in teacher account is missing its user ID.');
      }
      await _draftStore.enqueueDraftForSubmission(
        id: _uuid.v4(),
        userId: userId,
        assignmentId: assignment['id'] as String,
        attendanceDate: _date,
        records: records,
        idempotencyKey: _uuid.v4(),
      );
      await _refreshOutboxCounts();
      final synced = await _syncPendingOutbox();
      if (synced == 0 && mounted && _queuedSyncCount > 0) {
        setState(() => _notice = 'Attendance is safely queued on this device and will retry when you refresh or submit again.');
      }
    } catch (e) {
      if (mounted) setState(() => _error = _message(e));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _openRegister(Map<String, dynamic> session) async {
    try {
      final details = await widget.sessionController.runAuthenticated(
        (token) => widget.api.session(token, session['id'] as String),
      );
      if (!mounted) return;
      await Navigator.of(context).push(MaterialPageRoute<void>(
          builder: (_) => RegisterScreen(
                api: widget.api,
                sessionController: widget.sessionController,
                session: details,
              )));
      await _loadSelected();
    } catch (e) {
      if (mounted) setState(() => _error = _message(e));
    }
  }

  static String _message(Object error) =>
      error.toString().replaceFirst('Exception: ', '');

  @override
  Widget build(BuildContext context) {
    final assignment = _selected;
    final present = _marks.values.where((v) => v == 'PRESENT').length;
    return Scaffold(
      appBar: AppBar(title: const Text('PAMS Attendance'), actions: [
        IconButton(
          tooltip: 'Marks workspace',
          onPressed: () {
            Navigator.of(context).push(MaterialPageRoute<void>(
              builder: (_) => MarksHomeScreen(
                api: widget.api,
                sessionController: widget.sessionController,
                user: widget.user,
              ),
            ));
          },
          icon: const Icon(Icons.grade_outlined),
        ),
        IconButton(
          tooltip: 'Offline academic calculators',
          onPressed: () {
            Navigator.of(context).push(MaterialPageRoute<void>(
              builder: (_) => const AcademicCalculatorsScreen(),
            ));
          },
          icon: const Icon(Icons.calculate_outlined),
        ),
        IconButton(
            tooltip: 'Sign out',
            onPressed: widget.onSignOut,
            icon: const Icon(Icons.logout))
      ]),
      body: RefreshIndicator(
          onRefresh: _loadAssignments,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text('Hello, ${widget.user['fullName'] ?? 'Teacher'}',
                  style: Theme.of(context)
                      .textTheme
                      .titleLarge
                      ?.copyWith(fontWeight: FontWeight.bold)),
              const SizedBox(height: 4),
              const Text('Your assigned classes and attendance registers.'),
              const SizedBox(height: 18),
              if (_error != null) _MessageCard(text: _error!, isError: true),
              if (_notice != null) _MessageCard(text: _notice!),
              if (_rosterNotice != null) _MessageCard(text: _rosterNotice!),
              if (_queuedSyncCount > 0 || _blockedSyncCount > 0)
                Card(
                  child: ListTile(
                    leading: Icon(_blockedSyncCount > 0 ? Icons.warning_amber_rounded : Icons.cloud_sync_outlined),
                    title: Text('Attendance sync · $_queuedSyncCount queued · $_blockedSyncCount blocked'),
                    subtitle: const Text('Queued registers are stored locally and use the same request key on every retry.'),
                    trailing: _queuedSyncCount > 0
                        ? OutlinedButton(
                            onPressed: _syncingOutbox ? null : _syncPendingOutbox,
                            child: Text(_syncingOutbox ? 'Syncing…' : 'Sync now'),
                          )
                        : null,
                  ),
                ),
              if (_blockedOutbox.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text('Submissions needing attention', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                for (final item in _blockedOutbox)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Attendance · ${item['attendance_date']}', style: Theme.of(context).textTheme.titleSmall),
                          const SizedBox(height: 4),
                          Text(item['last_error'] as String? ?? 'The server rejected this submission.'),
                          const SizedBox(height: 8),
                          const Text('Retry sends the exact same saved marks and request key. Remove failed submission keeps the draft so you can edit it and submit with a new request key.'),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 8,
                            runSpacing: 4,
                            children: [
                              OutlinedButton(
                                onPressed: _syncingOutbox ? null : () => _retryBlockedSubmission(item['draft_id'] as String),
                                child: const Text('Retry unchanged'),
                              ),
                              TextButton(
                                onPressed: () => _confirmDiscardBlockedSubmission(
                                    item['draft_id'] as String),
                                child: const Text('Remove failed submission'),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
              if (_loading && _assignments.isEmpty)
                const Center(
                    child: Padding(
                        padding: EdgeInsets.all(30),
                        child: CircularProgressIndicator())),
              if (!_loading && _assignments.isEmpty)
                const _MessageCard(
                    text:
                        'No teaching assignments are available for this account.'),
              if (_assignments.isNotEmpty) ...[
                DropdownButtonFormField<String>(
                  key: ValueKey(_assignmentId),
                  initialValue: _assignmentId,
                  isExpanded: true,
                  decoration: const InputDecoration(
                      labelText: 'Assigned subject and section'),
                  items: _assignments.map((a) {
                    final subject = a['subject'] as Map<String, dynamic>;
                    final section = a['section'] as Map<String, dynamic>;
                    return DropdownMenuItem(
                        value: a['id'] as String,
                        child: Text(
                            '${subject['code']} · ${subject['name']} — ${section['name']}',
                            overflow: TextOverflow.ellipsis));
                  }).toList(),
                  onChanged: (value) {
                    if (value == null || value == _assignmentId) return;
                    setState(() => _assignmentId = value);
                    _loadSelected();
                  },
                ),
                const SizedBox(height: 16),
                if (assignment != null)
                  _AssignmentSummary(assignment: assignment),
                const SizedBox(height: 12),
                Card(
                    child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(children: [
                              Text('Mark attendance',
                                  style: Theme.of(context)
                                      .textTheme
                                      .titleMedium
                                      ?.copyWith(fontWeight: FontWeight.bold)),
                              const Spacer(),
                              Text('$present / ${_students.length} present',
                                  style: const TextStyle(
                                      fontSize: 12, color: Colors.green))
                            ]),
                            const SizedBox(height: 12),
                            TextFormField(
                              key: ValueKey(_date),
                              readOnly: true,
                              initialValue: _date,
                              decoration: const InputDecoration(
                                  labelText: 'Attendance date',
                                  prefixIcon: Icon(Icons.calendar_today)),
                              onTap: () async {
                                final picked = await showDatePicker(
                                    context: context,
                                    initialDate: DateTime.parse(_date),
                                    firstDate: DateTime(2000),
                                    lastDate: DateTime.now());
                                if (picked != null) {
                                  setState(() => _date = picked
                                      .toIso8601String()
                                      .substring(0, 10));
                                  await _restoreDraft();
                                }
                              },
                            ),
                            const SizedBox(height: 8),
                            if (_hasSavedRegisterForDate)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Chip(
                                  avatar: const Icon(Icons.info_outline,
                                      size: 18),
                                  label: Text(
                                    'Register already saved for $_date',
                                  ),
                                ),
                              ),
                            if (_students.isNotEmpty) ...[
                              TextField(
                                controller: _searchController,
                                decoration: InputDecoration(
                                  labelText: 'Search students by name or PIN',
                                  prefixIcon: const Icon(Icons.search),
                                  suffixIcon: _searchQuery.isNotEmpty
                                      ? IconButton(
                                          tooltip: 'Clear search',
                                          onPressed: () {
                                            _searchController.clear();
                                            setState(() => _searchQuery = '');
                                          },
                                          icon: const Icon(Icons.clear),
                                        )
                                      : null,
                                ),
                                onChanged: (value) =>
                                    setState(() => _searchQuery = value),
                              ),
                              const SizedBox(height: 8),
                              Wrap(
                                spacing: 8,
                                children: [
                                  ActionChip(
                                    label: const Text('All present'),
                                    onPressed: _saving
                                        ? null
                                        : () => _markAll('PRESENT'),
                                  ),
                                  ActionChip(
                                    label: const Text('All absent'),
                                    onPressed: _saving
                                        ? null
                                        : () => _markAll('ABSENT'),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                            ],
                            if (_students.isEmpty && !_loading)
                              const Padding(
                                  padding: EdgeInsets.all(16),
                                  child: Text(
                                      'No enrolled students found for this section.')),
                            if (_students.isNotEmpty &&
                                _filteredStudents.isEmpty)
                              const Padding(
                                  padding: EdgeInsets.all(16),
                                  child: Text(
                                      'No students match your search.')),
                            ..._filteredStudents.map((student) {
                              final id = student['id'] as String;
                              final markedPresent =
                                  (_marks[id] ?? 'PRESENT') == 'PRESENT';
                              return ListTile(
                                contentPadding: EdgeInsets.zero,
                                minVerticalPadding: 8,
                                onTap: () => setState(() {
                                  _marks[id] =
                                      markedPresent ? 'ABSENT' : 'PRESENT';
                                }),
                                title: Text(student['fullName'] as String,
                                    style: const TextStyle(
                                        fontWeight: FontWeight.w600)),
                                subtitle: Text(student['pin'] as String),
                                trailing: SegmentedButton<String>(
                                  segments: const [
                                    ButtonSegment(
                                        value: 'PRESENT', label: Text('P')),
                                    ButtonSegment(
                                        value: 'ABSENT', label: Text('A'))
                                  ],
                                  selected: {_marks[id] ?? 'PRESENT'},
                                  onSelectionChanged: (values) =>
                                      setState(() => _marks[id] = values.first),
                                ),
                                leading: Icon(
                                    markedPresent
                                        ? Icons.check_circle
                                        : Icons.cancel,
                                    color: markedPresent
                                        ? Colors.green
                                        : Colors.red,
                                    size: 22),
                              );
                            }),
                            const SizedBox(height: 12),
                            if (_draftNotice != null)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Text(
                                  _draftNotice!,
                                  style: const TextStyle(
                                      fontSize: 12, color: Colors.indigo),
                                ),
                              ),
                            Row(children: [
                              Expanded(
                                  child: OutlinedButton.icon(
                                onPressed: _saving || _students.isEmpty
                                    ? null
                                    : _saveDraft,
                                icon: const Icon(Icons.save_as_outlined),
                                label: const Text('Save draft'),
                              )),
                              const SizedBox(width: 10),
                              Expanded(
                                  child: FilledButton.icon(
                                onPressed: _saving || _students.isEmpty
                                    ? null
                                    : _save,
                                icon: const Icon(Icons.cloud_upload_outlined),
                                label: Text(
                                    _saving ? 'Saving…' : 'Submit attendance'),
                              )),
                            ]),
                          ],
                        ))),
                const SizedBox(height: 18),
                Text('Sync queue',
                    style: Theme.of(context)
                        .textTheme
                        .titleMedium
                        ?.copyWith(fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                if (_queuedSyncCount > 0 || _syncingOutbox)
                  Card(
                    child: ListTile(
                      leading: _syncingOutbox
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.cloud_upload_outlined),
                      title: Text(_syncingOutbox
                          ? 'Synchronizing attendance'
                          : '$_queuedSyncCount attendance submission(s) waiting'),
                      subtitle: const Text(
                        'Queued registers are retried with their original submission IDs.',
                      ),
                      trailing: TextButton(
                        onPressed: _syncingOutbox ? null : _syncPendingOutbox,
                        child: const Text('Sync now'),
                      ),
                    ),
                  ),
                if (_blockedSyncCount > 0) ...[
                  Card(
                    color: Theme.of(context).colorScheme.errorContainer,
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Needs review · $_blockedSyncCount',
                            style: Theme.of(context).textTheme.titleSmall?.copyWith(
                                  fontWeight: FontWeight.bold,
                                  color: Theme.of(context).colorScheme.onErrorContainer,
                                ),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'These submissions were rejected or blocked. Review the reason before retrying. Removing an entry keeps its local draft.',
                          ),
                          const SizedBox(height: 8),
                          ..._blockedOutbox.map((item) {
                            final draftId = item['draft_id'] as String;
                            final date = (item['attendance_date'] as String? ?? '')
                                .split('T').first;
                            final reason = item['last_error'] as String? ??
                                'No server reason was recorded.';
                            return Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(date, style: const TextStyle(fontWeight: FontWeight.w600)),
                                  Text(reason),
                                  Wrap(
                                    spacing: 8,
                                    children: [
                                      TextButton.icon(
                                        onPressed: _syncingOutbox
                                            ? null
                                            : () => _retryBlockedSubmission(draftId),
                                        icon: const Icon(Icons.refresh),
                                        label: const Text('Retry exact submission'),
                                      ),
                                      TextButton.icon(
                                        onPressed: _syncingOutbox
                                            ? null
                                            : () => _confirmDiscardBlockedSubmission(draftId),
                                        icon: const Icon(Icons.delete_outline),
                                        label: const Text('Remove queue entry'),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            );
                          }),
                        ],
                      ),
                    ),
                  ),
                ],
                if (_queuedSyncCount == 0 && _blockedSyncCount == 0 && !_syncingOutbox)
                  const _MessageCard(
                    text: 'No attendance submissions are waiting to sync.',
                  ),
                const SizedBox(height: 18),
                Text('Saved registers',
                    style: Theme.of(context)
                        .textTheme
                        .titleMedium
                        ?.copyWith(fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                if (_sessions.isEmpty)
                  const _MessageCard(
                      text: 'No registers saved for this section yet.'),
                ..._sessions.map((item) => Card(
                        child: ListTile(
                      leading: const CircleAvatar(
                          child: Icon(Icons.fact_check_outlined)),
                      title: Text(
                          (item['attendanceDate'] as String).substring(0, 10)),
                      subtitle: Text(
                          '${(item['teachingAssignment'] as Map<String, dynamic>)['subject']['name']}'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => _openRegister(item),
                    ))),
              ],
              const SizedBox(height: 28),
              const _MessageCard(
                text:
                    'Previously authorized assignments and rosters are cached for offline viewing. Submitted registers are stored in a durable local outbox and retried when the app loads, refreshes, or you tap Sync now. Background sync is not enabled.',
              ),
            ],
          )),
    );
  }
}

class RegisterScreen extends StatefulWidget {
  const RegisterScreen(
      {super.key,
      required this.api,
      required this.sessionController,
      required this.session});
  final PamsApi api;
  final SessionController sessionController;
  final Map<String, dynamic> session;
  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  late Map<String, dynamic> _session = widget.session;
  bool _busy = false;

  Future<void> _showCorrectionSheet(Map<String, dynamic> record) async {
    final student = record['student'] as Map<String, dynamic>;
    final currentStatus = record['status'] as String;
    final targetStatus = currentStatus == 'PRESENT' ? 'ABSENT' : 'PRESENT';
    final reasonController = TextEditingController();
    String? sheetError;

    final submittedReason = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) => Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            20,
            20,
            MediaQuery.of(sheetContext).viewInsets.bottom + 20,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                student['fullName'] as String,
                style: Theme.of(sheetContext).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
              ),
              Text('${student['pin']} · Change $currentStatus → $targetStatus'),
              const SizedBox(height: 14),
              TextField(
                controller: reasonController,
                autofocus: true,
                decoration: const InputDecoration(
                  labelText: 'Reason for correction',
                  hintText: 'Minimum 3 characters',
                ),
              ),
              if (sheetError != null) ...[
                const SizedBox(height: 8),
                Text(sheetError!, style: const TextStyle(color: Colors.red)),
              ],
              const SizedBox(height: 14),
              FilledButton(
                onPressed: () {
                  final trimmed = reasonController.text.trim();
                  if (trimmed.length < 3) {
                    setSheetState(
                      () => sheetError =
                          'Enter a correction reason (at least 3 characters).',
                    );
                    return;
                  }
                  Navigator.of(sheetContext).pop(trimmed);
                },
                child: Text('Set $targetStatus'),
              ),
            ],
          ),
        ),
      ),
    );
    reasonController.dispose();

    if (submittedReason == null || !mounted) return;
    setState(() => _busy = true);
    try {
      await widget.sessionController.runAuthenticated(
        (token) => widget.api.correctRecord(
          token,
          record['id'] as String,
          targetStatus,
          submittedReason,
        ),
      );
      final refreshed = await widget.sessionController.runAuthenticated(
        (token) => widget.api.session(token, widget.session['id'] as String),
      );
      if (mounted) {
        setState(() => _session = refreshed);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final assignment = _session['teachingAssignment'] as Map<String, dynamic>;
    final subject = assignment['subject'] as Map<String, dynamic>;
    final records =
        (_session['records'] as List<dynamic>).cast<Map<String, dynamic>>();
    return Scaffold(
      appBar: AppBar(title: const Text('Attendance register')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Text(subject['name'] as String,
            style: Theme.of(context).textTheme.titleLarge),
        Text((_session['attendanceDate'] as String).substring(0, 10)),
        const SizedBox(height: 12),
        ...records.map((record) {
          final student = record['student'] as Map<String, dynamic>;
          final status = record['status'] as String;
          final corrections = (record['corrections'] as List<dynamic>? ?? [])
              .cast<Map<String, dynamic>>();
          return Card(
              child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(children: [
                        Expanded(
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                              Text(student['fullName'] as String,
                                  style: const TextStyle(
                                      fontWeight: FontWeight.bold)),
                              Text(student['pin'] as String)
                            ])),
                        Chip(
                            label: Text(status),
                            backgroundColor: status == 'PRESENT'
                                ? Colors.green.shade50
                                : Colors.red.shade50),
                        const SizedBox(width: 8),
                        OutlinedButton(
                          onPressed: _busy
                              ? null
                              : () => _showCorrectionSheet(record),
                          child: const Text('Correct'),
                        ),
                      ]),
                      if (corrections.isNotEmpty)
                        ExpansionTile(
                            title: Text('${corrections.length} correction(s)'),
                            children: corrections
                                .map((c) => ListTile(
                                    dense: true,
                                    title: Text(
                                        '${c['previousStatus']} → ${c['newStatus']}'),
                                    subtitle: Text(
                                        '${c['reason']} · ${c['actor']['fullName']}')))
                                .toList()),
                    ],
                  )));
        }),
      ]),
    );
  }
}

class _AssignmentSummary extends StatelessWidget {
  const _AssignmentSummary({required this.assignment});
  final Map<String, dynamic> assignment;
  @override
  Widget build(BuildContext context) {
    final section = assignment['section'] as Map<String, dynamic>;
    final branch = section['branch'] as Map<String, dynamic>;
    final semester = section['semester'] as Map<String, dynamic>;
    final subject = assignment['subject'] as Map<String, dynamic>;
    return Card(
        child: Padding(
            padding: const EdgeInsets.all(14),
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${subject['code']} · ${subject['name']}',
                  style: const TextStyle(fontWeight: FontWeight.bold)),
              const SizedBox(height: 4),
              Text(
                  '${branch['name']} · ${section['name']} · Semester ${semester['number']}'),
            ])));
  }
}

class _MessageCard extends StatelessWidget {
  const _MessageCard({required this.text, this.isError = false});
  final String text;
  final bool isError;
  @override
  Widget build(BuildContext context) => Card(
        color: isError ? Colors.red.shade50 : null,
        child: Padding(
            padding: const EdgeInsets.all(14),
            child: Text(text,
                style: TextStyle(color: isError ? Colors.red.shade900 : null))),
      );
}
