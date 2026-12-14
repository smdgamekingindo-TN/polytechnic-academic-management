// ignore_for_file: curly_braces_in_flow_control_structures, deprecated_member_use
import 'dart:async' show TimeoutException;
import 'dart:io' show HttpException, SocketException;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' show ClientException;
import 'package:uuid/uuid.dart';

import 'marks_draft_store.dart';
import 'main.dart' show ApiException, PamsApi;
import 'pdf_export_helper.dart';
import 'session_controller.dart';

/// Teacher-facing marks workspace with local drafts and a durable sync outbox.
class MarksHomeScreen extends StatefulWidget {
  const MarksHomeScreen({
    super.key,
    required this.api,
    required this.sessionController,
    required this.user,
  });

  final PamsApi api;
  final SessionController sessionController;
  final Map<String, dynamic> user;

  @override
  State<MarksHomeScreen> createState() => _MarksHomeScreenState();
}

class _MarksHomeScreenState extends State<MarksHomeScreen>
    with WidgetsBindingObserver {
  final _store = MarksDraftStore();
  final _uuid = const Uuid();
  final _titleController = TextEditingController();
  final _categoryController = TextEditingController(text: 'INTERNAL');
  final _maxMarksController = TextEditingController(text: '20');
  final _dateController = TextEditingController();

  List<Map<String, dynamic>> _assignments = [];
  List<Map<String, dynamic>> _assessments = [];
  List<Map<String, dynamic>> _students = [];
  Map<String, dynamic>? _assessment;
  String? _assignmentId;
  String? _assessmentId;
  final Map<String, String> _marks = {};
  final Map<String, String> _reasons = {};
  bool _loading = true;
  bool _busy = false;
  bool _syncing = false;
  bool _missingOnly = false;
  int _queued = 0;
  int _blocked = 0;
  List<Map<String, dynamic>> _blockedItems = [];
  String? _error;
  String? _notice;

  String get _userId => widget.user['id'] as String? ?? '';
  bool get _canFinalize {
    final role = (widget.user['role'] as String? ?? '').toUpperCase();
    return role == 'ADMIN' || role == 'HOD';
  }

  Map<String, dynamic>? get _selectedAssignment {
    for (final item in _assignments) {
      if (item['id'] == _assignmentId) return item;
    }
    return null;
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && !_loading && !_syncing) {
      _load();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _titleController.dispose();
    _categoryController.dispose();
    _maxMarksController.dispose();
    _dateController.dispose();
    _store.close();
    super.dispose();
  }

  Future<T> _authenticated<T>(Future<T> Function(String token) action) =>
      widget.sessionController.runAuthenticated(action);

  bool _canUseCachedData(Object error) {
    if (error is SessionExpiredException) return false;
    if (error is ApiException) return error.statusCode >= 500;
    return error is SocketException ||
        error is HttpException ||
        error is TimeoutException ||
        error is ClientException;
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      if (_userId.isEmpty)
        throw StateError(
            'The signed-in teacher account is missing its user ID.');
      late final List<Map<String, dynamic>> assignments;
      try {
        assignments = await _authenticated(widget.api.assignments);
        await _store.cacheSnapshot(
          userId: _userId,
          cacheKey: 'assignments',
          payload: assignments,
        );
      } catch (error) {
        if (!_canUseCachedData(error)) rethrow;
        final cached = await _store.cachedSnapshot(
          userId: _userId,
          cacheKey: 'assignments',
        );
        if (cached == null) rethrow;
        assignments = (cached as List).cast<Map<String, dynamic>>();
        if (mounted)
          setState(() => _notice =
              'Offline mode: showing your last saved teaching assignments.');
      }
      if (!mounted) return;
      setState(() {
        _assignments = assignments;
        _assignmentId =
            assignments.isEmpty ? null : assignments.first['id'] as String;
      });
      if (_assignmentId != null) await _loadAssessments();
      await _refreshOutbox();
      await _syncQueued();
    } catch (error) {
      if (mounted) setState(() => _error = _message(error));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadAssessments({String? preferredId}) async {
    final assignmentId = _assignmentId;
    if (assignmentId == null) return;
    try {
      late final List<Map<String, dynamic>> items;
      try {
        items = await _authenticated(
          (token) => widget.api.assessments(token, assignmentId),
        );
        await _store.cacheSnapshot(
          userId: _userId,
          cacheKey: 'assessments:$assignmentId',
          payload: items,
        );
      } catch (error) {
        if (!_canUseCachedData(error)) rethrow;
        final cached = await _store.cachedSnapshot(
          userId: _userId,
          cacheKey: 'assessments:$assignmentId',
        );
        if (cached == null) rethrow;
        items = (cached as List).cast<Map<String, dynamic>>();
        if (mounted)
          setState(() => _notice = 'Offline mode: showing saved assessments.');
      }
      if (!mounted) return;
      final target = preferredId ??
          (_assessmentId != null &&
                  items.any((item) => item['id'] == _assessmentId)
              ? _assessmentId
              : (items.isEmpty ? null : items.first['id'] as String));
      setState(() {
        _assessments = items;
        _assessmentId = target;
      });
      if (target != null) {
        await _loadAssessmentDetail();
      } else {
        setState(() {
          _assessment = null;
          _students = [];
          _marks.clear();
          _reasons.clear();
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = _message(error));
    }
  }

  Future<void> _loadAssessmentDetail() async {
    final assessmentId = _assessmentId;
    final assignment = _selectedAssignment;
    if (assessmentId == null || assignment == null) return;
    if (!mounted) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      late final Map<String, dynamic> detail;
      late final List<Map<String, dynamic>> roster;
      try {
        final values = await Future.wait([
          _authenticated((token) => widget.api.assessment(token, assessmentId)),
          _authenticated((token) => widget.api.students(
                token,
                assignment['sectionId'] as String,
              )),
        ]);
        detail = values[0] as Map<String, dynamic>;
        roster = values[1] as List<Map<String, dynamic>>;
        await _store.cacheSnapshot(
          userId: _userId,
          cacheKey: 'assessment-detail:$assessmentId',
          payload: {'assessment': detail, 'students': roster},
        );
      } catch (error) {
        if (!_canUseCachedData(error)) rethrow;
        final cached = await _store.cachedSnapshot(
          userId: _userId,
          cacheKey: 'assessment-detail:$assessmentId',
        );
        if (cached == null) rethrow;
        final snapshot = cached as Map<String, dynamic>;
        detail = snapshot['assessment'] as Map<String, dynamic>;
        roster = (snapshot['students'] as List).cast<Map<String, dynamic>>();
        if (mounted)
          setState(() => _notice =
              'Offline mode: showing the last saved assessment and student roster.');
      }
      final savedEntries = (detail['entries'] as List<dynamic>? ?? [])
          .cast<Map<String, dynamic>>();
      final nextMarks = <String, String>{
        for (final student in roster) student['id'] as String: '',
      };
      for (final entry in savedEntries) {
        final studentId = entry['studentId'] as String;
        if (nextMarks.containsKey(studentId)) {
          nextMarks[studentId] = entry['marks'].toString();
        }
      }
      final drafts = await _store.draftsForUser(_userId);
      for (final draft in drafts) {
        if (draft['assessment_id'] == assessmentId &&
            draft['status'] == 'pending') {
          for (final entry
              in (draft['entries'] as List).cast<Map<String, dynamic>>()) {
            final id = entry['studentId'];
            if (nextMarks.containsKey(id))
              nextMarks[id as String] = entry['marks'].toString();
          }
          break;
        }
      }
      if (!mounted) return;
      setState(() {
        _assessment = detail;
        _students = roster;
        _marks
          ..clear()
          ..addAll(nextMarks);
        _reasons.clear();
      });
    } catch (error) {
      if (mounted) setState(() => _error = _message(error));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _createAssessment() async {
    final assignment = _selectedAssignment;
    final title = _titleController.text.trim();
    final category = _categoryController.text.trim();
    final maxMarks = double.tryParse(_maxMarksController.text.trim());
    if (assignment == null) return;
    if (title.isEmpty ||
        category.isEmpty ||
        maxMarks == null ||
        !maxMarks.isFinite ||
        maxMarks <= 0) {
      setState(() =>
          _error = 'Enter a title, category and positive maximum marks value.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      final created =
          await _authenticated((token) => widget.api.createAssessment(
                token,
                assignment['id'] as String,
                title: title,
                category: category,
                maxMarks: maxMarks,
                assessmentDate: _dateController.text.trim().isEmpty
                    ? null
                    : _dateController.text.trim(),
              ));
      _titleController.clear();
      _dateController.clear();
      await _loadAssessments(preferredId: created['id'] as String);
      if (mounted)
        setState(() => _notice =
            'Assessment created. Enter marks for the enrolled students.');
    } catch (error) {
      if (mounted) setState(() => _error = _message(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  List<Map<String, dynamic>> _validatedEntries() {
    final assessment = _assessment;
    if (assessment == null) throw StateError('Select an assessment first.');
    final maxMarks = double.parse(assessment['maxMarks'].toString());
    final existing = <String, double>{
      for (final item in (assessment['entries'] as List<dynamic>? ?? [])
          .cast<Map<String, dynamic>>())
        item['studentId'] as String: double.parse(item['marks'].toString()),
    };
    return _students.map((student) {
      final id = student['id'] as String;
      final name = student['fullName'] as String;
      final raw = _marks[id]?.trim() ?? '';
      if (raw.isEmpty)
        throw StateError('Enter marks for $name before submitting.');
      final value = double.tryParse(raw);
      if (value == null || !value.isFinite || value < 0 || value > maxMarks) {
        throw StateError('Marks for $name must be between 0 and $maxMarks.');
      }
      final previous = existing[id];
      final reason = _reasons[id]?.trim();
      if (previous != null &&
          previous != value &&
          (reason == null || reason.length < 3)) {
        throw StateError(
            'Provide a correction reason (at least 3 characters) for $name.');
      }
      return <String, dynamic>{
        'studentId': id,
        'marks': value,
        if (previous != null && previous != value) 'reason': reason,
      };
    }).toList();
  }

  Future<String> _saveLocalDraft({required bool submitting}) async {
    final assessment = _assessment;
    if (assessment == null) throw StateError('Select an assessment first.');
    final entries = submitting
        ? _validatedEntries()
        : _students
            .where((student) => (_marks[student['id']] ?? '').trim().isNotEmpty)
            .map((student) => {
                  'studentId': student['id'],
                  'marks': double.parse(_marks[student['id']]!),
                })
            .toList();
    await _store.saveDraft(
      id: _uuid.v4(),
      userId: _userId,
      assessmentId: assessment['id'] as String,
      maxMarks: double.parse(assessment['maxMarks'].toString()),
      entries: entries,
    );
    final drafts = await _store.draftsForUser(_userId);
    final draft =
        drafts.firstWhere((item) => item['assessment_id'] == assessment['id']);
    return draft['id'] as String;
  }

  Future<void> _saveDraft() async {
    if (_assessment?['status'] != 'DRAFT') return;
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      await _saveLocalDraft(submitting: false);
      if (mounted)
        setState(() => _notice =
            'Marks draft saved on this device. It has not been submitted.');
    } catch (error) {
      if (mounted) setState(() => _error = _message(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _submitMarks() async {
    if (_assessment?['status'] != 'DRAFT' || _students.isEmpty) return;
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      final draftId = await _saveLocalDraft(submitting: true);
      await _store.enqueueForSubmission(
        draftId: draftId,
        userId: _userId,
        idempotencyKey: _uuid.v4(),
      );
      await _refreshOutbox();
      await _syncQueued();
    } catch (error) {
      if (mounted) setState(() => _error = _message(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _refreshOutbox() async {
    final queued = await _store.pendingCount(_userId);
    final blocked = await _store.blockedCount(_userId);
    final blockedItems = await _store.blockedForUser(_userId);
    if (mounted) {
      setState(() {
        _queued = queued;
        _blocked = blocked;
        _blockedItems = blockedItems;
      });
    }
  }

  Future<void> _syncQueued() async {
    if (_syncing || _userId.isEmpty) return;
    final items = await _store.queuedForUser(_userId);
    if (!mounted) return;
    if (items.isEmpty) {
      await _refreshOutbox();
      return;
    }
    setState(() => _syncing = true);
    var synced = 0;
    String? retryError;
    try {
      for (final item in items) {
        final draftId = item['draft_id'] as String;
        await _store.startAttempt(draftId: draftId, userId: _userId);
        try {
          await _authenticated((token) => widget.api.saveAssessmentMarks(
                token,
                item['assessment_id'] as String,
                (item['entries'] as List).cast<Map<String, dynamic>>(),
                clientRequestId: item['idempotency_key'] as String,
              ));
          if (await _store.markSynced(draftId: draftId, userId: _userId))
            synced++;
        } catch (error) {
          final blocked = error is ApiException &&
              [400, 404, 409, 422].contains(error.statusCode);
          await _store.recordFailure(
            draftId: draftId,
            userId: _userId,
            error: _message(error),
            blocked: blocked,
          );
          if (!blocked) {
            retryError = _message(error);
            break;
          }
        }
      }
      await _refreshOutbox();
      if (synced > 0) {
        if (mounted)
          setState(() => _notice = '$synced marks submission(s) synchronized.');
        await _loadAssessmentDetail();
      } else if (retryError != null && mounted) {
        setState(() => _notice =
            'Marks remain safely queued on this device. Sync will retry when online. $retryError');
      } else if (_blocked > 0 && mounted) {
        setState(() => _notice =
            '$_blocked marks submission(s) need attention. Review the server error below.');
      }
    } finally {
      if (mounted) setState(() => _syncing = false);
    }
  }

  Future<void> _retryBlocked(String draftId) async {
    final changed =
        await _store.retryBlocked(draftId: draftId, userId: _userId);
    if (changed) {
      await _refreshOutbox();
      await _syncQueued();
    }
  }

  Future<void> _discardBlocked(String draftId) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Remove rejected submission?'),
        content: const Text(
          'The failed upload will be removed. Your local marks draft will remain available for editing and a new submission.',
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
    if (confirmed != true) return;
    final changed =
        await _store.discardBlocked(draftId: draftId, userId: _userId);
    if (changed) {
      await _refreshOutbox();
      if (mounted)
        setState(() => _notice =
            'Rejected submission removed. The local marks draft is retained for editing.');
    }
  }

  static String _message(Object error) =>
      error.toString().replaceFirst('Exception: ', '');

  @override
  Widget build(BuildContext context) {
    final assessment = _assessment;
    final assignment = _selectedAssignment;
    final isDraft = assessment?['status'] == 'DRAFT';
    final existing = <String, double>{
      for (final item in (assessment?['entries'] as List<dynamic>? ?? [])
          .cast<Map<String, dynamic>>())
        item['studentId'] as String: double.parse(item['marks'].toString()),
    };
    return Scaffold(
      appBar: AppBar(
        title: const Text('PAMS Marks'),
        actions: [
          if (_assignmentId != null)
            IconButton(
              tooltip: 'Subject marks report',
              onPressed: _busy ? null : _showSubjectReport,
              icon: const Icon(Icons.analytics_outlined),
            ),
          IconButton(
            tooltip: 'Refresh and sync',
            onPressed: _loading || _busy || _syncing ? null : _load,
            icon: const Icon(Icons.sync),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_error != null) _Message(text: _error!, error: true),
            if (_notice != null) _Message(text: _notice!),
            if (_queued > 0 || _blocked > 0)
              Card(
                child: ListTile(
                  leading: const Icon(Icons.cloud_sync_outlined),
                  title:
                      Text('Marks sync · $_queued queued · $_blocked blocked'),
                  subtitle: const Text(
                      'Queued marks are saved locally. Retrying sends the exact same saved entries.'),
                  trailing: _queued > 0
                      ? TextButton(
                          onPressed: _syncing ? null : _syncQueued,
                          child: Text(_syncing ? 'Syncing…' : 'Sync now'),
                        )
                      : null,
                ),
              ),
            for (final item in _blockedItems)
              Card(
                child: ListTile(
                  title: Text(
                      'Submission needs attention · ${item['assessment_id']}'),
                  subtitle: Text(item['last_error'] as String? ??
                      'The server rejected this submission.'),
                  trailing: Wrap(
                    spacing: 4,
                    children: [
                      TextButton(
                        onPressed: _syncing
                            ? null
                            : () => _retryBlocked(item['draft_id'] as String),
                        child: const Text('Retry'),
                      ),
                      TextButton(
                        onPressed: _syncing
                            ? null
                            : () => _discardBlocked(item['draft_id'] as String),
                        child: const Text('Remove'),
                      ),
                    ],
                  ),
                ),
              ),
            if (_loading && _assignments.isEmpty)
              const Center(
                  child: Padding(
                padding: EdgeInsets.all(24),
                child: CircularProgressIndicator(),
              )),
            if (!_loading && _assignments.isEmpty)
              const _Message(
                  text:
                      'No teaching assignments are available for this account.'),
            if (_assignments.isNotEmpty) ...[
              DropdownButtonFormField<String>(
                key: ValueKey(_assignmentId),
                initialValue: _assignmentId,
                isExpanded: true,
                decoration:
                    const InputDecoration(labelText: 'Teaching assignment'),
                items: _assignments.map((item) {
                  final subject = item['subject'] as Map<String, dynamic>;
                  final section = item['section'] as Map<String, dynamic>;
                  return DropdownMenuItem(
                    value: item['id'] as String,
                    child: Text(
                        '${subject['code']} · ${section['name']} · ${subject['name']}',
                        overflow: TextOverflow.ellipsis),
                  );
                }).toList(),
                onChanged: _busy
                    ? null
                    : (value) {
                        if (value == null) return;
                        setState(() {
                          _assignmentId = value;
                          _assessmentId = null;
                          _assessment = null;
                          _students = [];
                          _marks.clear();
                        });
                        _loadAssessments();
                      },
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                key: ValueKey('assessment-$_assessmentId'),
                initialValue: _assessmentId,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Assessment'),
                items: _assessments
                    .map((item) => DropdownMenuItem(
                          value: item['id'] as String,
                          child: Text('${item['title']} · ${item['status']}',
                              overflow: TextOverflow.ellipsis),
                        ))
                    .toList(),
                onChanged: _busy
                    ? null
                    : (value) {
                        setState(() => _assessmentId = value);
                        if (value != null) _loadAssessmentDetail();
                      },
              ),
              const SizedBox(height: 16),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text('Create assessment',
                          style: Theme.of(context).textTheme.titleMedium),
                      const SizedBox(height: 10),
                      TextField(
                          controller: _titleController,
                          enabled: !_busy,
                          decoration: const InputDecoration(
                              labelText: 'Assessment title')),
                      const SizedBox(height: 8),
                      TextField(
                          controller: _categoryController,
                          enabled: !_busy,
                          decoration:
                              const InputDecoration(labelText: 'Category')),
                      const SizedBox(height: 8),
                      TextField(
                          controller: _maxMarksController,
                          enabled: !_busy,
                          keyboardType: const TextInputType.numberWithOptions(
                              decimal: true),
                          decoration: const InputDecoration(
                              labelText: 'Maximum marks')),
                      const SizedBox(height: 8),
                      TextField(
                          controller: _dateController,
                          enabled: !_busy,
                          readOnly: true,
                          decoration: const InputDecoration(
                              labelText: 'Assessment date (optional)',
                              suffixIcon: Icon(Icons.calendar_today)),
                          onTap: _pickDate),
                      const SizedBox(height: 10),
                      FilledButton(
                        onPressed: _busy ? null : _createAssessment,
                        child: const Text('Create assessment'),
                      ),
                    ],
                  ),
                ),
              ),
              if (assignment != null) ...[
                const SizedBox(height: 12),
                Text(
                    '${(assignment['subject'] as Map)['name']} · ${(assignment['section'] as Map)['name']}',
                    style: Theme.of(context).textTheme.titleMedium),
              ],
              if (assessment != null) ...[
                const SizedBox(height: 8),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(children: [
                          Expanded(
                              child: Text(assessment['title'] as String,
                                  style:
                                      Theme.of(context).textTheme.titleLarge)),
                          Chip(label: Text(assessment['status'] as String)),
                        ]),
                        Text(
                            '${assessment['category']} · Maximum ${assessment['maxMarks']} marks'),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            FilterChip(
                              label: const Text('Missing only'),
                              selected: _missingOnly,
                              onSelected: (v) =>
                                  setState(() => _missingOnly = v),
                            ),
                            OutlinedButton.icon(
                              onPressed: () =>
                                  _openQuestionWiseSheet(assessment),
                              icon: const Icon(Icons.quiz_outlined),
                              label: const Text('Question-wise'),
                            ),
                            OutlinedButton.icon(
                              onPressed: () => _showAuditHistory(assessment),
                              icon: const Icon(Icons.history),
                              label: const Text('Audit History'),
                            ),
                            OutlinedButton.icon(
                              onPressed: _busy
                                  ? null
                                  : () =>
                                      _exportCsv(assessment['id'] as String),
                              icon: const Icon(Icons.download_outlined),
                              label: const Text('Export CSV'),
                            ),
                            if (isDraft && _canFinalize)
                              FilledButton.tonalIcon(
                                onPressed: _busy
                                    ? null
                                    : () => _finalizeAssessment(
                                        assessment['id'] as String),
                                icon: const Icon(Icons.lock_outline),
                                label: const Text('Finalize'),
                              ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        if (_students.isEmpty)
                          const _Message(
                              text:
                                  'No students are enrolled in this section.'),
                        for (final student in _students.where((s) =>
                            !_missingOnly ||
                            (_marks[s['id']] ?? '').trim().isEmpty))
                          _MarkEntryTile(
                            student: student,
                            assessmentId: assessment['id'] as String,
                            value: _marks[student['id']] ?? '',
                            previous: existing[student['id'] as String],
                            reason: _reasons[student['id']] ?? '',
                            enabled: isDraft && !_busy,
                            onChanged: (value) => setState(
                                () => _marks[student['id'] as String] = value),
                            onReasonChanged: (value) => setState(() =>
                                _reasons[student['id'] as String] = value),
                          ),
                        if (isDraft) ...[
                          const SizedBox(height: 12),
                          OutlinedButton.icon(
                            onPressed: _busy ? null : _saveDraft,
                            icon: const Icon(Icons.save_outlined),
                            label: const Text('Save offline draft'),
                          ),
                          FilledButton.icon(
                            onPressed: _busy || _students.isEmpty
                                ? null
                                : _submitMarks,
                            icon: const Icon(Icons.cloud_upload_outlined),
                            label: Text(_busy ? 'Saving…' : 'Submit marks'),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ] else if (_assessmentId == null && _assessments.isEmpty)
                const _Message(text: 'No assessments yet. Create one above.'),
            ],
            const SizedBox(height: 20),
            const _Message(
                text:
                    'Marks remain editable only while an assessment is in DRAFT. Finalized assessments are read-only. No pass marks or grade formula is assumed.'),
          ],
        ),
      ),
    );
  }

  Future<void> _openQuestionWiseSheet(Map<String, dynamic> assessment) async {
    final assessmentId = assessment['id'] as String;
    final isDraft = assessment['status'] == 'DRAFT';
    Map<String, dynamic>? detail;
    List<Map<String, dynamic>> cos = [];
    try {
      await _authenticated((token) async {
        detail = await widget.api.getAssessmentQuestions(token, assessmentId);
        final currics = await widget.api.listCurriculums(token);
        if (currics.isNotEmpty) {
          final subjects = await widget.api.listCurriculumSubjects(
            token,
            currics.first['id'] as String,
          );
          final subjId = _assignments.firstWhere(
            (a) => a['id'] == _assignmentId,
            orElse: () => const {},
          )['subject']?['id'] as String?;
          final matchSubj = subjects.firstWhere(
            (s) => s['id'] == subjId || s['subjectId'] == subjId,
            orElse: () => subjects.isNotEmpty ? subjects.first : const {},
          );
          if (matchSubj['id'] != null) {
            cos = await widget.api.listCourseOutcomes(
              token,
              matchSubj['id'] as String,
            );
          }
        }
      });
    } catch (e) {
      if (mounted) setState(() => _error = _message(e));
      return;
    }
    if (!mounted || detail == null) return;

    final questions = (detail!['questions'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>()
        .toList();
    final markControllers = <String, TextEditingController>{};
    for (final q in questions) {
      final qId = q['id'] as String;
      final existing = (q['entries'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      final byStu = {
        for (final e in existing) e['studentId'] as String: e['marks']
      };
      for (final stu in _students) {
        final sId = stu['id'] as String;
        markControllers['$qId::$sId'] = TextEditingController(
          text: byStu.containsKey(sId) ? '${byStu[sId]}' : '',
        );
      }
    }

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.85,
          maxChildSize: 0.95,
          builder: (ctx, scrollCtrl) => ListView(
            controller: scrollCtrl,
            padding: const EdgeInsets.all(16),
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Question-wise Marks • ${assessment['title']}',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  if (isDraft)
                    OutlinedButton.icon(
                      onPressed: () async {
                        final numCtrl = TextEditingController(
                          text: '${questions.length + 1}',
                        );
                        final labelCtrl = TextEditingController(
                          text: 'Q${questions.length + 1}',
                        );
                        final maxCtrl = TextEditingController(text: '5');
                        String? coId;
                        final ok = await showDialog<bool>(
                          context: ctx,
                          builder: (dCtx) => StatefulBuilder(
                            builder: (dCtx, setD) => AlertDialog(
                              title: const Text('Add Question'),
                              content: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  TextField(
                                    controller: numCtrl,
                                    keyboardType: TextInputType.number,
                                    decoration: const InputDecoration(
                                      labelText: 'Question #',
                                    ),
                                  ),
                                  TextField(
                                    controller: labelCtrl,
                                    decoration: const InputDecoration(
                                      labelText: 'Label (e.g. Q1a)',
                                    ),
                                  ),
                                  TextField(
                                    controller: maxCtrl,
                                    keyboardType: TextInputType.number,
                                    decoration: const InputDecoration(
                                      labelText: 'Max Marks',
                                    ),
                                  ),
                                  if (cos.isNotEmpty)
                                    DropdownButtonFormField<String?>(
                                      initialValue: coId,
                                      isExpanded: true,
                                      decoration: const InputDecoration(
                                        labelText: 'Course Outcome (optional)',
                                      ),
                                      items: [
                                        const DropdownMenuItem<String?>(
                                          value: null,
                                          child: Text('None'),
                                        ),
                                        for (final c in cos)
                                          DropdownMenuItem<String?>(
                                            value: c['id'] as String,
                                            child: Text(
                                              '${c['code']} — ${c['description']}',
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                          ),
                                      ],
                                      onChanged: (v) => setD(() => coId = v),
                                    ),
                                ],
                              ),
                              actions: [
                                TextButton(
                                  onPressed: () => Navigator.pop(dCtx, false),
                                  child: const Text('Cancel'),
                                ),
                                FilledButton(
                                  onPressed: () => Navigator.pop(dCtx, true),
                                  child: const Text('Save Blueprint'),
                                ),
                              ],
                            ),
                          ),
                        );
                        if (ok != true) return;
                        final nextQs = [
                          for (final q in questions)
                            {
                              'questionNumber': q['questionNumber'],
                              'label': q['label'],
                              'maxMarks': q['maxMarks'],
                              'courseOutcomeId': q['courseOutcomeId'],
                            },
                          {
                            'questionNumber': int.tryParse(numCtrl.text) ??
                                (questions.length + 1),
                            'label': labelCtrl.text.trim(),
                            'maxMarks': double.tryParse(maxCtrl.text) ?? 5,
                            'courseOutcomeId': coId,
                          },
                        ];
                        final saved = await _authenticated(
                          (t) => widget.api.saveAssessmentQuestions(
                            t,
                            assessmentId,
                            nextQs,
                          ),
                        );
                        questions
                          ..clear()
                          ..addAll(saved);
                        for (final q in questions) {
                          final qId = q['id'] as String;
                          for (final stu in _students) {
                            markControllers.putIfAbsent(
                              '$qId::${stu['id']}',
                              () => TextEditingController(),
                            );
                          }
                        }
                        setSheetState(() {});
                      },
                      icon: const Icon(Icons.add),
                      label: const Text('Add Question'),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              if (questions.isEmpty)
                const Card(
                  child: Padding(
                    padding: EdgeInsets.all(16),
                    child: Text(
                      'No questions configured yet. Add questions to enter question-wise marks and map Course Outcomes.',
                    ),
                  ),
                )
              else ...[
                for (final stu in _students)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${stu['pin']} — ${stu['fullName']}',
                            style: const TextStyle(fontWeight: FontWeight.bold),
                          ),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              for (final q in questions)
                                SizedBox(
                                  width: 130,
                                  child: TextField(
                                    controller: markControllers[
                                        '${q['id']}::${stu['id']}'],
                                    enabled: isDraft,
                                    keyboardType:
                                        const TextInputType.numberWithOptions(
                                      decimal: true,
                                    ),
                                    decoration: InputDecoration(
                                      labelText:
                                          '${q['label']} (/${q['maxMarks']})',
                                      helperText: q['courseOutcome']?['code']
                                          as String?,
                                      isDense: true,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                if (isDraft) ...[
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    onPressed: () async {
                      final entries = <Map<String, dynamic>>[];
                      for (final q in questions) {
                        for (final stu in _students) {
                          final raw =
                              markControllers['${q['id']}::${stu['id']}']
                                      ?.text
                                      .trim() ??
                                  '';
                          final val = double.tryParse(raw);
                          if (val != null) {
                            entries.add({
                              'assessmentQuestionId': q['id'],
                              'studentId': stu['id'],
                              'marks': val,
                            });
                          }
                        }
                      }
                      if (entries.isEmpty) return;
                      await _authenticated(
                        (t) => widget.api.saveQuestionMarks(
                          t,
                          assessmentId,
                          entries,
                        ),
                      );
                      if (ctx.mounted) Navigator.of(ctx).pop();
                      await _loadAssessmentDetail();
                    },
                    icon: const Icon(Icons.save_outlined),
                    label: const Text('Save Question-wise Marks & Totals'),
                  ),
                ],
              ],
            ],
          ),
        ),
      ),
    );
    for (final c in markControllers.values) {
      c.dispose();
    }
  }

  Future<void> _finalizeAssessment(String assessmentId) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Finalize Assessment?'),
        content: const Text(
          'Finalizing locks all marks for this assessment. '
          'Every enrolled student must have marks entered.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Finalize'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      await _authenticated(
          (t) => widget.api.finalizeAssessment(t, assessmentId));
      await _loadAssessmentDetail();
      if (mounted) setState(() => _notice = 'Assessment finalized and locked.');
    } catch (e) {
      if (mounted) setState(() => _error = _message(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _showAuditHistory(Map<String, dynamic> assessment) async {
    final entries = (assessment['entries'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final items = <Map<String, dynamic>>[];
    for (final entry in entries) {
      final student = entry['student'] as Map<String, dynamic>? ?? {};
      final corrections = (entry['corrections'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final c in corrections) {
        items.add({
          'pin': student['pin'] ?? '',
          'fullName': student['fullName'] ?? '',
          'previousMarks': c['previousMarks'],
          'newMarks': c['newMarks'],
          'reason': c['reason'],
          'actor': (c['actor'] as Map<String, dynamic>?)?['fullName'] ?? 'User',
          'createdAt': c['createdAt'],
        });
      }
    }
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Marks Correction Audit History'),
        content: SizedBox(
          width: 480,
          child: items.isEmpty
              ? const Text('No mark corrections recorded for this assessment.')
              : ListView.builder(
                  shrinkWrap: true,
                  itemCount: items.length,
                  itemBuilder: (_, index) {
                    final item = items[index];
                    return ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        '${item['pin']} ${item['fullName']} • '
                        '${item['previousMarks']} → ${item['newMarks']}',
                      ),
                      subtitle: Text(
                        'Reason: ${item['reason']}\nBy ${item['actor']} • ${item['createdAt']}',
                      ),
                    );
                  },
                ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Future<void> _exportCsv(String assessmentId) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final csv = await _authenticated(
        (t) => widget.api.exportAssessmentMarksCsv(t, assessmentId),
      );
      final outPath = await PdfExportHelper.saveTextFile(
        fileName: 'pams_marks_$assessmentId.csv',
        content: csv,
      );
      await Clipboard.setData(ClipboardData(text: csv));
      if (mounted) {
        setState(
          () => _notice =
              'Exported marks CSV to $outPath (and copied to clipboard).',
        );
      }
    } catch (e) {
      if (mounted) setState(() => _error = _message(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _showSubjectReport() async {
    final assignmentId = _assignmentId;
    if (assignmentId == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final report = await _authenticated(
        (t) => widget.api.subjectMarksReport(t, assignmentId),
      );
      if (!mounted) return;
      final assessments = (report['assessments'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      final students = (report['students'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Subject Marks Report'),
          content: SizedBox(
            width: 560,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'Assessments (${assessments.length})',
                    style: Theme.of(ctx).textTheme.titleSmall,
                  ),
                  for (final a in assessments)
                    ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text('${a['title']} (${a['status']})'),
                      subtitle: Text(
                        'Entered: ${a['enteredCount']} • Missing: ${a['missingCount']} • Avg: ${a['averageMarks']}/${a['maxMarks']}',
                      ),
                    ),
                  const Divider(),
                  Text(
                    'Students (${students.length})',
                    style: Theme.of(ctx).textTheme.titleSmall,
                  ),
                  for (final s in students)
                    ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text('${s['pin']} — ${s['fullName']}'),
                      subtitle:
                          Text('Missing assessments: ${s['missingCount']}'),
                      trailing: Text(
                        '${s['totalObtained']}/${s['totalMaximum']} (${s['percentage']}%)',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                    ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Close'),
            ),
          ],
        ),
      );
    } catch (e) {
      if (mounted) setState(() => _error = _message(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pickDate() async {
    final today = DateTime.now();
    final initial = DateTime.tryParse(_dateController.text) ?? today;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(2000),
      lastDate: DateTime(today.year + 5),
    );
    if (picked != null) {
      _dateController.text = '${picked.year.toString().padLeft(4, '0')}-'
          '${picked.month.toString().padLeft(2, '0')}-'
          '${picked.day.toString().padLeft(2, '0')}';
    }
  }
}

class _MarkEntryTile extends StatelessWidget {
  const _MarkEntryTile({
    required this.student,
    required this.assessmentId,
    required this.value,
    required this.previous,
    required this.reason,
    required this.enabled,
    required this.onChanged,
    required this.onReasonChanged,
  });

  final Map<String, dynamic> student;
  final String assessmentId;
  final String value;
  final double? previous;
  final String reason;
  final bool enabled;
  final ValueChanged<String> onChanged;
  final ValueChanged<String> onReasonChanged;

  @override
  Widget build(BuildContext context) {
    final name = student['fullName'] as String;
    final pin = student['pin'] as String;
    final changed = previous != null &&
        value.trim().isNotEmpty &&
        double.tryParse(value) != previous;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('$name · $pin',
              style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          TextFormField(
            key: ValueKey('mark-$assessmentId-${student['id']}'),
            initialValue: value,
            enabled: enabled,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: InputDecoration(
              labelText: 'Marks',
              suffixText: previous == null ? null : 'Previous: $previous',
            ),
            onChanged: onChanged,
          ),
          if (changed) ...[
            const SizedBox(height: 6),
            TextFormField(
              key: ValueKey('reason-$assessmentId-${student['id']}'),
              initialValue: reason,
              enabled: enabled,
              decoration: const InputDecoration(
                  labelText: 'Correction reason (required)'),
              onChanged: onReasonChanged,
            ),
          ],
          const Divider(height: 18),
        ],
      ),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({required this.text, this.error = false});
  final String text;
  final bool error;

  @override
  Widget build(BuildContext context) => Card(
        color: error ? Colors.red.shade50 : null,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Text(text,
              style: TextStyle(color: error ? Colors.red.shade900 : null)),
        ),
      );
}
