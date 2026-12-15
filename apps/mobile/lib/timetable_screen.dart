// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'offline_cache_store.dart';
import 'pams_api.dart';
import 'pdf_export_helper.dart';
import 'session_controller.dart';

const _weekdayNames = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

String _formatMinutes(int minutes) {
  final h = (minutes ~/ 60).toString().padLeft(2, '0');
  final m = (minutes % 60).toString().padLeft(2, '0');
  return '$h:$m';
}

class TimetableScreen extends StatefulWidget {
  const TimetableScreen({
    super.key,
    required this.api,
    required this.sessionController,
    required this.user,
    this.cacheStore,
  });

  final PamsApi api;
  final SessionController sessionController;
  final Map<String, dynamic> user;
  final OfflineCacheStore? cacheStore;

  @override
  State<TimetableScreen> createState() => _TimetableScreenState();
}

class _TimetableScreenState extends State<TimetableScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 4, vsync: this);
  late final OfflineCacheStore _cache =
      widget.cacheStore ?? OfflineCacheStore();

  bool _loading = true;
  bool _busy = false;
  String? _error;
  String? _notice;

  List<Map<String, dynamic>> _branches = [];
  List<Map<String, dynamic>> _sections = [];
  List<Map<String, dynamic>> _assignments = [];
  List<Map<String, dynamic>> _subjects = [];
  List<Map<String, dynamic>> _teachers = [];
  List<Map<String, dynamic>> _rooms = [];
  List<Map<String, dynamic>> _scheduleDays = [];
  List<Map<String, dynamic>> _periodSlots = [];
  List<Map<String, dynamic>> _unavailability = [];
  List<Map<String, dynamic>> _versions = [];
  Map<String, dynamic>? _activeTimetable;
  Map<String, dynamic>? _validation;

  String? _selectedBranchId;
  String? _selectedSectionId;
  String? _selectedVersionId;
  String _viewMode = 'SECTION'; // SECTION | TEACHER | ROOM
  String? _filterTeacherId;
  String? _filterRoomId;

  String get _role =>
      (widget.user['role'] as String? ?? 'TEACHER').toUpperCase();
  bool get _canManage => _role == 'ADMIN' || _role == 'HOD';
  bool get _isAdmin => _role == 'ADMIN';

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  @override
  void dispose() {
    _tabs.dispose();
    _cache.close();
    super.dispose();
  }

  Future<T> _runAuth<T>(Future<T> Function(String token) action) =>
      widget.sessionController.runAuthenticated(action);

  Future<void> _loadAll() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await _runAuth((token) async {
        final topResults = await Future.wait<dynamic>([
          widget.api.listBranches(token),
          widget.api.assignments(token),
          widget.api.listTeachers(token),
          widget.api.listRooms(token),
          widget.api.listScheduleDays(token),
          widget.api.listPeriodSlots(token),
          widget.api
              .listUnavailability(token)
              .catchError((_) => <Map<String, dynamic>>[]),
        ]);
        final branches = topResults[0] as List<Map<String, dynamic>>;
        final assignments = topResults[1] as List<Map<String, dynamic>>;
        final teachers = topResults[2] as List<Map<String, dynamic>>;
        final rooms = topResults[3] as List<Map<String, dynamic>>;
        final days = topResults[4] as List<Map<String, dynamic>>;
        final slots = topResults[5] as List<Map<String, dynamic>>;
        final unavailability = topResults[6] as List<Map<String, dynamic>>;

        final branchId = _selectedBranchId != null &&
                branches.any((b) => b['id'] == _selectedBranchId)
            ? _selectedBranchId
            : (branches.isNotEmpty ? branches.first['id'] as String : null);
        final subjects = branchId != null
            ? await widget.api.listSubjects(token, branchId: branchId)
            : <Map<String, dynamic>>[];
        final sections = branchId != null
            ? await widget.api.listSections(token, branchId)
            : <Map<String, dynamic>>[];
        final sectionId = _selectedSectionId != null &&
                sections.any((s) => s['id'] == _selectedSectionId)
            ? _selectedSectionId
            : (sections.isNotEmpty ? sections.first['id'] as String : null);

        final versions = sectionId != null
            ? await widget.api.listSectionTimetables(token, sectionId)
            : <Map<String, dynamic>>[];
        final versionId = _selectedVersionId != null &&
                versions.any((v) => v['id'] == _selectedVersionId)
            ? _selectedVersionId
            : (versions.isNotEmpty ? versions.first['id'] as String : null);

        Map<String, dynamic>? detail;
        Map<String, dynamic>? validation;
        if (versionId != null) {
          final detailResults = await Future.wait<Map<String, dynamic>>([
            widget.api.getTimetable(token, versionId),
            widget.api.validateTimetable(token, versionId),
          ]);
          detail = detailResults[0];
          validation = detailResults[1];
        }

        if (!mounted) return;
        final userId = widget.user['id'] as String? ?? 'anon';
        await _cache.put(
          userId: userId,
          key: 'timetable_snapshot_${sectionId ?? 'none'}',
          payload: {
            'branches': branches,
            'assignments': assignments,
            'subjects': subjects,
            'teachers': teachers,
            'rooms': rooms,
            'days': days,
            'slots': slots,
            'unavailability': unavailability,
            'sections': sections,
            'versions': versions,
            'detail': detail,
            'validation': validation,
          },
        );
        setState(() {
          _branches = branches;
          _assignments = assignments;
          _subjects = subjects;
          _teachers = teachers;
          _rooms = rooms;
          _scheduleDays = days;
          _periodSlots = slots;
          _unavailability = unavailability;
          _selectedBranchId = branchId;
          _sections = sections;
          _selectedSectionId = sectionId;
          _versions = versions;
          _selectedVersionId = versionId;
          _activeTimetable = detail;
          _validation = validation;
        });
      });
    } catch (e) {
      final userId = widget.user['id'] as String? ?? 'anon';
      final cached = await _cache.get(
        userId,
        'timetable_snapshot_${_selectedSectionId ?? 'none'}',
      );
      if (cached != null && mounted) {
        final payload = Map<String, dynamic>.from(cached['payload'] as Map);
        setState(() {
          _branches = (payload['branches'] as List<dynamic>)
              .cast<Map<String, dynamic>>();
          _assignments = (payload['assignments'] as List<dynamic>)
              .cast<Map<String, dynamic>>();
          _subjects = (payload['subjects'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _teachers = (payload['teachers'] as List<dynamic>)
              .cast<Map<String, dynamic>>();
          _rooms =
              (payload['rooms'] as List<dynamic>).cast<Map<String, dynamic>>();
          _scheduleDays =
              (payload['days'] as List<dynamic>).cast<Map<String, dynamic>>();
          _periodSlots =
              (payload['slots'] as List<dynamic>).cast<Map<String, dynamic>>();
          _unavailability = (payload['unavailability'] as List<dynamic>)
              .cast<Map<String, dynamic>>();
          _sections = (payload['sections'] as List<dynamic>)
              .cast<Map<String, dynamic>>();
          _versions = (payload['versions'] as List<dynamic>)
              .cast<Map<String, dynamic>>();
          _selectedBranchId ??=
              _branches.isNotEmpty ? _branches.first['id'] as String? : null;
          _selectedSectionId ??=
              _sections.isNotEmpty ? _sections.first['id'] as String? : null;
          _selectedVersionId ??=
              _versions.isNotEmpty ? _versions.first['id'] as String? : null;
          _activeTimetable = payload['detail'] == null
              ? null
              : Map<String, dynamic>.from(payload['detail'] as Map);
          _validation = payload['validation'] == null
              ? null
              : Map<String, dynamic>.from(payload['validation'] as Map);
          _notice = 'Offline mode: showing cached timetable.';
        });
      } else if (mounted) {
        setState(() => _error = e.toString());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _createVersion() async {
    if (_selectedSectionId == null) return;
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Timetable Version'),
        content: TextField(
          controller: ctrl,
          decoration:
              const InputDecoration(labelText: 'Version Name (optional)'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Create'),
          ),
        ],
      ),
    );
    if (ok == true) {
      setState(() => _busy = true);
      try {
        final created = await _runAuth((t) => widget.api.createTimetableVersion(
              t,
              _selectedSectionId!,
              name: ctrl.text.trim(),
            ));
        _selectedVersionId = created['id'] as String;
        _notice = 'Created timetable version v${created['version']}.';
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      } finally {
        if (mounted) setState(() => _busy = false);
      }
    }
    ctrl.dispose();
  }

  Future<void> _reloadSectionState({bool reloadSections = false}) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _runAuth((token) async {
        final sections = reloadSections && _selectedBranchId != null
            ? await widget.api.listSections(token, _selectedBranchId!)
            : _sections;
        if (reloadSections && _selectedBranchId != null) {
          _subjects = await widget.api.listSubjects(
            token,
            branchId: _selectedBranchId,
          );
        }
        final sectionId = _selectedSectionId != null &&
                sections.any((s) => s['id'] == _selectedSectionId)
            ? _selectedSectionId
            : (sections.isNotEmpty ? sections.first['id'] as String : null);
        final versions = sectionId != null
            ? await widget.api.listSectionTimetables(token, sectionId)
            : <Map<String, dynamic>>[];
        final versionId = _selectedVersionId != null &&
                versions.any((v) => v['id'] == _selectedVersionId)
            ? _selectedVersionId
            : (versions.isNotEmpty ? versions.first['id'] as String : null);

        Map<String, dynamic>? detail;
        Map<String, dynamic>? validation;
        if (versionId != null) {
          final detailResults = await Future.wait<Map<String, dynamic>>([
            widget.api.getTimetable(token, versionId),
            widget.api.validateTimetable(token, versionId),
          ]);
          detail = detailResults[0];
          validation = detailResults[1];
        }
        if (!mounted) return;
        setState(() {
          _sections = sections;
          _selectedSectionId = sectionId;
          _versions = versions;
          _selectedVersionId = versionId;
          _activeTimetable = detail;
          _validation = validation;
        });
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _generate() async {
    if (_selectedSectionId == null) return;
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      await _runAuth((t) async {
        var targetVersionId = _selectedVersionId;
        final currentStatus = _activeTimetable?['status'] as String? ?? '';
        if (targetVersionId == null || currentStatus != 'DRAFT') {
          final existingDraft =
              _versions.cast<Map<String, dynamic>?>().firstWhere(
                    (v) => v?['status'] == 'DRAFT',
                    orElse: () => null,
                  );
          if (existingDraft != null) {
            targetVersionId = existingDraft['id'] as String;
          } else {
            final created = await widget.api.createTimetableVersion(
              t,
              _selectedSectionId!,
              name: 'Auto-Generated',
            );
            targetVersionId = created['id'] as String;
          }
          _selectedVersionId = targetVersionId;
        }
        final res = await widget.api.generateTimetable(t, targetVersionId);
        final scoreText =
            res['softScore'] != null ? ' • Score: ${res['softScore']}' : '';
        final timeText =
            res['elapsedMs'] != null ? ' in ${res['elapsedMs']}ms' : '';
        _notice =
            'Generated ${res['entryCount']} timetable entries$timeText$scoreText.';
      });
      await _reloadSectionState();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _transition(String action) async {
    if (_selectedVersionId == null) return;
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      await _runAuth(
        (t) => widget.api.transitionTimetable(t, _selectedVersionId!, action),
      );
      _notice = 'Timetable $action completed.';
      await _loadAll();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _exportTimetableCsv() async {
    final timetable = _activeTimetable;
    if (timetable == null) return;
    final entries = (timetable['entries'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final lines = <String>[
      'Day,Slot,Start,End,Subject Code,Subject Name,Type,Teacher,Room',
      for (final e in entries)
        [
          _weekdayNames[e['dayOfWeek']] ?? e['dayOfWeek'],
          e['periodSlot']?['label'] ?? '',
          _formatMinutes((e['periodSlot']?['startsAtMinute'] as int?) ?? 0),
          _formatMinutes((e['periodSlot']?['endsAtMinute'] as int?) ?? 0),
          e['teachingAssignment']?['subject']?['code'] ?? '',
          e['teachingAssignment']?['subject']?['name'] ?? '',
          e['sessionType'] ?? '',
          e['teachingAssignment']?['teacher']?['fullName'] ?? '',
          e['room']?['code'] ?? '',
        ].join(','),
    ];
    final csv = lines.join('\r\n');
    final outPath = await PdfExportHelper.saveTextFile(
      fileName: 'pams_timetable_${timetable['id']}.csv',
      content: csv,
    );
    await Clipboard.setData(ClipboardData(text: csv));
    if (mounted) {
      setState(() {
        _notice = 'Timetable exported to $outPath (and copied to clipboard).';
      });
    }
  }

  Future<void> _exportTimetablePdf() async {
    final timetable = _activeTimetable;
    if (timetable == null) return;
    final entries = (timetable['entries'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final lines = <String>[
      for (final e in entries)
        '${_weekdayNames[e['dayOfWeek']] ?? e['dayOfWeek']} | '
            '${e['periodSlot']?['label'] ?? ''} '
            '(${_formatMinutes((e['periodSlot']?['startsAtMinute'] as int?) ?? 0)}-'
            '${_formatMinutes((e['periodSlot']?['endsAtMinute'] as int?) ?? 0)}) | '
            '${e['teachingAssignment']?['subject']?['code'] ?? ''} '
            '(${e['sessionType']}) | '
            '${e['teachingAssignment']?['teacher']?['fullName'] ?? ''} | '
            'Room ${e['room']?['code'] ?? ''}',
    ];
    final pdfPath = await PdfExportHelper.savePdf(
      fileName: 'pams_timetable_${timetable['id']}.pdf',
      title:
          'PAMS Weekly Timetable (v${timetable['version']} - ${timetable['status']})',
      subtitle: timetable['name'] as String? ?? 'Generated Timetable',
      lines: lines.isEmpty ? ['No timetable entries scheduled.'] : lines,
    );
    if (mounted) {
      setState(() => _notice = 'Timetable PDF saved to $pdfPath');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Timetable Management'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: _loading || _busy ? null : _loadAll,
            icon: const Icon(Icons.refresh),
          ),
        ],
        bottom: TabBar(
          controller: _tabs,
          isScrollable: true,
          tabs: const [
            Tab(text: 'Weekly Schedule'),
            Tab(text: '1. Subjects'),
            Tab(text: '2. Teachers & Availability'),
            Tab(text: '3. Class & Timings'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_error != null)
                  Container(
                    width: double.infinity,
                    color: const Color(0xFFFEE2E2),
                    padding: const EdgeInsets.all(12),
                    child: Text(_error!,
                        style: const TextStyle(color: Color(0xFF991B1B))),
                  ),
                if (_notice != null)
                  Container(
                    width: double.infinity,
                    color: const Color(0xFFEEF2FF),
                    padding: const EdgeInsets.all(12),
                    child: Text(_notice!),
                  ),
                Expanded(
                  child: TabBarView(
                    controller: _tabs,
                    children: [
                      _buildScheduleTab(),
                      _buildSubjectsTab(),
                      _buildTeachersAvailabilityTab(),
                      _buildConfigTab(),
                    ],
                  ),
                ),
              ],
            ),
    );
  }

  Widget _buildScheduleTab() {
    final timetable = _activeTimetable;
    final status = timetable?['status'] as String? ?? '';
    final isDraft = status == 'DRAFT';
    final allEntries = (timetable?['entries'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final entries = _viewMode == 'TEACHER' && _filterTeacherId != null
        ? allEntries
            .where((e) =>
                e['teachingAssignment']?['teacher']?['id'] == _filterTeacherId)
            .toList()
        : _viewMode == 'ROOM' && _filterRoomId != null
            ? allEntries
                .where((e) => e['room']?['id'] == _filterRoomId)
                .toList()
            : allEntries;
    final workingDays = _scheduleDays
        .where((d) => d['isWorking'] == true)
        .map((d) => d['dayOfWeek'] as int)
        .toList()
      ..sort();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              ActionChip(
                avatar: const Icon(Icons.menu_book_outlined, size: 16),
                label: const Text('1. Subjects'),
                onPressed: () => _tabs.animateTo(1),
              ),
              const SizedBox(width: 8),
              ActionChip(
                avatar: const Icon(Icons.people_outline, size: 16),
                label: const Text('2. Teachers & Availability'),
                onPressed: () => _tabs.animateTo(2),
              ),
              const SizedBox(width: 8),
              ActionChip(
                avatar: const Icon(Icons.schedule_outlined, size: 16),
                label: const Text('3. Class & Timings'),
                onPressed: () => _tabs.animateTo(3),
              ),
              const SizedBox(width: 8),
              const Chip(
                avatar: Icon(Icons.auto_fix_high, size: 16),
                label: Text('4. Generate & View'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 12,
          runSpacing: 12,
          children: [
            SizedBox(
              width: 240,
              child: DropdownButtonFormField<String>(
                key: ValueKey('tt_branch_$_selectedBranchId'),
                initialValue: _selectedBranchId,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Branch'),
                items: [
                  for (final b in _branches)
                    DropdownMenuItem(
                      value: b['id'] as String,
                      child: Text(
                        '${b['code']} — ${b['name']}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: (v) async {
                  _selectedBranchId = v;
                  _selectedSectionId = null;
                  _selectedVersionId = null;
                  await _reloadSectionState(reloadSections: true);
                },
              ),
            ),
            SizedBox(
              width: 240,
              child: DropdownButtonFormField<String>(
                key: ValueKey('tt_section_$_selectedSectionId'),
                initialValue: _selectedSectionId,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Section'),
                items: [
                  for (final s in _sections)
                    DropdownMenuItem(
                      value: s['id'] as String,
                      child: Text(
                        'Year ${s['yearOfStudy']} • ${s['name']}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: (v) async {
                  _selectedSectionId = v;
                  _selectedVersionId = null;
                  await _reloadSectionState();
                },
              ),
            ),
            SizedBox(
              width: 260,
              child: DropdownButtonFormField<String>(
                key: ValueKey('tt_version_$_selectedVersionId'),
                initialValue: _selectedVersionId,
                isExpanded: true,
                decoration:
                    const InputDecoration(labelText: 'Timetable Version'),
                items: [
                  for (final v in _versions)
                    DropdownMenuItem(
                      value: v['id'] as String,
                      child: Text(
                        'v${v['version']} (${v['status']})'
                        '${v['name'] != null ? ' • ${v['name']}' : ''}',
                      ),
                    ),
                ],
                onChanged: (v) async {
                  _selectedVersionId = v;
                  await _reloadSectionState();
                },
              ),
            ),
            if (_canManage && _selectedSectionId != null) ...[
              FilledButton.icon(
                onPressed: _busy ? null : _generate,
                icon: const Icon(Icons.auto_fix_high),
                label: const Text('Generate Timetable'),
              ),
              FilledButton.tonalIcon(
                onPressed: _busy ? null : _createVersion,
                icon: const Icon(Icons.add),
                label: const Text('New Version'),
              ),
            ],
          ],
        ),
        const SizedBox(height: 12),
        if (timetable != null) ...[
          Wrap(
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Chip(label: Text('Status: $status')),
              SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'SECTION', label: Text('Section')),
                  ButtonSegment(value: 'TEACHER', label: Text('Teacher')),
                  ButtonSegment(value: 'ROOM', label: Text('Room')),
                ],
                selected: {_viewMode},
                onSelectionChanged: (sel) => setState(() {
                  _viewMode = sel.first;
                  if (_viewMode == 'TEACHER' &&
                      _filterTeacherId == null &&
                      _teachers.isNotEmpty) {
                    _filterTeacherId = _teachers.first['id'] as String;
                  }
                  if (_viewMode == 'ROOM' &&
                      _filterRoomId == null &&
                      _rooms.isNotEmpty) {
                    _filterRoomId = _rooms.first['id'] as String;
                  }
                }),
              ),
              if (_viewMode == 'TEACHER')
                SizedBox(
                  width: 220,
                  child: DropdownButtonFormField<String>(
                    initialValue: _filterTeacherId,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Teacher'),
                    items: [
                      for (final t in _teachers)
                        DropdownMenuItem(
                          value: t['id'] as String,
                          child: Text(
                            t['fullName'] as String? ?? '',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: (v) => setState(() => _filterTeacherId = v),
                  ),
                ),
              if (_viewMode == 'ROOM')
                SizedBox(
                  width: 220,
                  child: DropdownButtonFormField<String>(
                    initialValue: _filterRoomId,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Room / Lab'),
                    items: [
                      for (final r in _rooms)
                        DropdownMenuItem(
                          value: r['id'] as String,
                          child: Text(
                            '${r['code']} — ${r['name']}',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: (v) => setState(() => _filterRoomId = v),
                  ),
                ),
              if (_canManage && isDraft) ...[
                FilledButton.tonalIcon(
                  onPressed: _busy ? null : () => _transition('PUBLISH'),
                  icon: const Icon(Icons.publish),
                  label: const Text('Publish'),
                ),
              ],
              if (_canManage && status == 'GENERATED')
                FilledButton.tonalIcon(
                  onPressed: _busy ? null : () => _transition('PUBLISH'),
                  icon: const Icon(Icons.publish),
                  label: const Text('Publish'),
                ),
              if (_canManage && status == 'PUBLISHED')
                OutlinedButton.icon(
                  onPressed: _busy ? null : () => _transition('ARCHIVE'),
                  icon: const Icon(Icons.archive_outlined),
                  label: const Text('Archive'),
                ),
              OutlinedButton.icon(
                onPressed: _exportTimetableCsv,
                icon: const Icon(Icons.download_outlined),
                label: const Text('Export CSV'),
              ),
              OutlinedButton.icon(
                onPressed: _exportTimetablePdf,
                icon: const Icon(Icons.picture_as_pdf_outlined),
                label: const Text('Export PDF'),
              ),
            ],
          ),
          if (_validation != null &&
              (_validation!['issues'] as List<dynamic>? ?? []).isNotEmpty) ...[
            const SizedBox(height: 12),
            Card(
              color: const Color(0xFFFEF3C7),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Validation Findings',
                      style: TextStyle(fontWeight: FontWeight.bold),
                    ),
                    for (final issue
                        in (_validation!['issues'] as List<dynamic>))
                      Text('• ${issue['message'] ?? issue.toString()}'),
                  ],
                ),
              ),
            ),
          ],
          const SizedBox(height: 12),
          if (workingDays.isEmpty || _periodSlots.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text(
                  'Configure working days and period slots in the "Days & Slots" tab first.',
                ),
              ),
            )
          else
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: DataTable(
                columns: [
                  const DataColumn(label: Text('Day / Slot')),
                  for (final slot in _periodSlots)
                    DataColumn(
                      label: Text(
                        '${slot['label']}\n'
                        '${_formatMinutes(slot['startsAtMinute'] as int)}-'
                        '${_formatMinutes(slot['endsAtMinute'] as int)}',
                      ),
                    ),
                ],
                rows: [
                  for (final day in workingDays)
                    DataRow(
                      cells: [
                        DataCell(Text(_weekdayNames[day] ?? 'Day $day')),
                        for (final slot in _periodSlots)
                          DataCell(
                            _buildCell(
                              timetable['id'] as String,
                              day,
                              slot,
                              entries,
                              editable: isDraft && _canManage,
                            ),
                          ),
                      ],
                    ),
                ],
              ),
            ),
        ] else
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Text(
                _canManage && _selectedSectionId != null
                    ? 'No timetable versions exist for this section yet. Click "Generate Timetable" above to create and generate one automatically.'
                    : 'No timetable versions exist for this section yet.',
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildCell(
    String timetableId,
    int day,
    Map<String, dynamic> slot,
    List<Map<String, dynamic>> entries, {
    required bool editable,
  }) {
    if (slot['type'] == 'BREAK') {
      return const Text('BREAK', style: TextStyle(color: Colors.black54));
    }
    Map<String, dynamic>? match;
    for (final e in entries) {
      if (e['dayOfWeek'] == day && e['periodSlotId'] == slot['id']) {
        match = e;
        break;
      }
    }
    if (match == null) {
      return editable
          ? TextButton(
              onPressed: () => _addEntryDialog(
                timetableId,
                day,
                slot['id'] as String,
              ),
              child: const Text('+ Assign'),
            )
          : const Text('—');
    }

    final subject = match['teachingAssignment']?['subject'] ?? {};
    final teacher = match['teachingAssignment']?['teacher'] ?? {};
    final room = match['room'] ?? {};
    return InkWell(
      onTap: editable
          ? () async {
              final del = await showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  title: Text('${subject['code']} — ${subject['name']}'),
                  content: Text(
                    'Teacher: ${teacher['fullName']}\n'
                    'Room: ${room['code']}\n'
                    'Type: ${match!['sessionType']}',
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      child: const Text('Close'),
                    ),
                    FilledButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      child: const Text('Remove Entry'),
                    ),
                  ],
                ),
              );
              if (del == true) {
                try {
                  await _runAuth((t) => widget.api.deleteTimetableEntry(
                      t, timetableId, match!['id'] as String));
                  await _loadAll();
                } catch (e) {
                  if (mounted) setState(() => _error = e.toString());
                }
              }
            }
          : null,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            '${subject['code'] ?? ''} (${match['sessionType'] == 'PRACTICAL' ? 'LAB' : 'TH'})',
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
          ),
          Text(
            '${teacher['fullName'] ?? ''} • ${room['code'] ?? ''}',
            style: const TextStyle(fontSize: 11),
          ),
        ],
      ),
    );
  }

  Future<void> _addEntryDialog(
    String timetableId,
    int day,
    String periodSlotId,
  ) async {
    final sectionAssignments = _assignments
        .where((a) => a['sectionId'] == _selectedSectionId)
        .toList();
    if (sectionAssignments.isEmpty || _rooms.isEmpty) {
      setState(() {
        _error = 'Assign faculty to this section and configure rooms first.';
      });
      return;
    }
    var assignmentId = sectionAssignments.first['id'] as String;
    var roomId = _rooms.first['id'] as String;
    var sessionType = 'THEORY';

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text('Assign ${_weekdayNames[day]}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: assignmentId,
                decoration:
                    const InputDecoration(labelText: 'Subject / Teacher'),
                items: [
                  for (final a in sectionAssignments)
                    DropdownMenuItem(
                      value: a['id'] as String,
                      child: Text(
                        '${a['subject']?['code']} • ${a['teacher']?['fullName']}',
                      ),
                    ),
                ],
                onChanged: (v) => setDialogState(() => assignmentId = v!),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                initialValue: roomId,
                decoration: const InputDecoration(labelText: 'Room / Lab'),
                items: [
                  for (final r in _rooms)
                    DropdownMenuItem(
                      value: r['id'] as String,
                      child: Text(
                          '${r['code']} (${r['type']}, cap ${r['capacity']})'),
                    ),
                ],
                onChanged: (v) => setDialogState(() => roomId = v!),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                initialValue: sessionType,
                decoration: const InputDecoration(labelText: 'Session Type'),
                items: const [
                  DropdownMenuItem(value: 'THEORY', child: Text('Theory')),
                  DropdownMenuItem(
                      value: 'PRACTICAL', child: Text('Practical')),
                ],
                onChanged: (v) =>
                    setDialogState(() => sessionType = v ?? 'THEORY'),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    if (ok == true) {
      try {
        await _runAuth((t) => widget.api.createTimetableEntry(
              t,
              timetableId,
              dayOfWeek: day,
              periodSlotId: periodSlotId,
              teachingAssignmentId: assignmentId,
              roomId: roomId,
              sessionType: sessionType,
            ));
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
  }

  Widget _buildSubjectsTab() {
    final sectionAssignments = _selectedSectionId == null
        ? _assignments
        : _assignments
            .where((a) => a['sectionId'] == _selectedSectionId)
            .toList();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Step 1: Weekly Subject Period Requirements',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 4),
                const Text(
                  'Configure theory periods/week, practical/lab periods/week, lab block hours, and preferred lab.',
                ),
                if (_isAdmin) ...[
                  Align(
                    alignment: Alignment.centerLeft,
                    child: FilledButton.icon(
                      onPressed: _busy || _selectedSectionId == null
                          ? null
                          : _createTeachingAssignmentDialog,
                      icon: const Icon(Icons.add),
                      label: const Text('Assign Subject & Teacher'),
                    ),
                  ),
                  const SizedBox(height: 8),
                ],
                if (sectionAssignments.isEmpty)
                  const Text('No teaching assignments in this section. Use "Assign Subject & Teacher" to connect a subject, teacher and section.')
                else
                  for (final a in sectionAssignments)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        '${a['subject']?['code']} — ${a['subject']?['name']}',
                      ),
                      subtitle: Text('Teacher: ${a['teacher']?['fullName']}'),
                      trailing: _canManage
                          ? FilledButton.tonal(
                              onPressed: () => _editRequirementDialog(a),
                              child: const Text('Configure'),
                            )
                          : null,
                    ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Future<void> _createTeachingAssignmentDialog() async {
    if (!_isAdmin || _selectedSectionId == null) return;
    if (_subjects.isEmpty || _teachers.isEmpty) {
      setState(() {
        _error = _subjects.isEmpty
            ? 'No subjects exist for this branch. Create or import branch subjects first.'
            : 'No teachers exist in this college. Add teachers first.';
      });
      return;
    }

    String subjectId = _subjects.first['id'] as String;
    String teacherId = _teachers.first['id'] as String;
    String? formError;
    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Assign Subject to Section'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (formError != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(
                      formError!,
                      style: const TextStyle(color: Color(0xFF991B1B)),
                    ),
                  ),
                DropdownButtonFormField<String>(
                  initialValue: subjectId,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Subject'),
                  items: [
                    for (final subject in _subjects)
                      DropdownMenuItem(
                        value: subject['id'] as String,
                        child: Text(
                          '${subject['code']} — ${subject['name']}',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ],
                  onChanged: (value) => setDialogState(() {
                    if (value != null) subjectId = value;
                    formError = null;
                  }),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: teacherId,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Teacher'),
                  items: [
                    for (final teacher in _teachers)
                      DropdownMenuItem(
                        value: teacher['id'] as String,
                        child: Text(
                          '${teacher['teacherCode'] ?? ''} — ${teacher['fullName']}',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ],
                  onChanged: (value) => setDialogState(() {
                    if (value != null) teacherId = value;
                    formError = null;
                  }),
                ),
                const SizedBox(height: 8),
                const Text(
                  'The selected teacher will be assigned to this subject for the currently selected section.',
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Assign'),
            ),
          ],
        ),
      ),
    );

    if (created == true) {
      setState(() {
        _busy = true;
        _error = null;
      });
      try {
        await _runAuth((token) => widget.api.createAssignment(
              token,
              teacherId: teacherId,
              subjectId: subjectId,
              sectionId: _selectedSectionId!,
            ));
        if (mounted) {
          setState(() => _notice = 'Teaching assignment created.');
        }
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      } finally {
        if (mounted) setState(() => _busy = false);
      }
    }
  }

  Widget _buildTeachersAvailabilityTab() {
    final sectionAssignments = _selectedSectionId == null
        ? _assignments
        : _assignments
            .where((a) => a['sectionId'] == _selectedSectionId)
            .toList();
    final teacherSubjects = <String, List<String>>{};
    for (final a in sectionAssignments) {
      final tid = a['teacher']?['id'] as String?;
      final code = a['subject']?['code'] as String?;
      if (tid != null && code != null) {
        teacherSubjects.putIfAbsent(tid, () => <String>[]).add(code);
      }
    }
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Step 2: Active Teachers & Assigned Subjects (${_teachers.length})',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 4),
                const Text(
                  'Teaching assignments are loaded automatically. Unavailability blocks below are optional.',
                ),
                const SizedBox(height: 8),
                if (_teachers.isEmpty)
                  const Text('No active teachers loaded.')
                else
                  for (final t in _teachers)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(t['fullName'] as String? ?? 'Teacher'),
                      subtitle: Text(
                        teacherSubjects[t['id']]?.isNotEmpty == true
                            ? 'Assigned: ${teacherSubjects[t['id']]!.join(', ')}'
                            : (t['email'] as String? ??
                                'No subjects in selected section'),
                      ),
                    ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Optional Unavailability Windows (${_unavailability.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_canManage)
                      FilledButton.icon(
                        onPressed: _addUnavailabilityDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Block'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                const Text(
                  'You do not need to add availability blocks to generate a timetable. '
                  'PAMS automatically schedules using teaching assignments, rooms, '
                  'working days and period slots. Add a restriction here only when '
                  'a teacher, room or section must be blocked at a specific time.',
                ),
                const SizedBox(height: 8),
                if (_unavailability.isEmpty)
                  const Text('No optional restrictions configured. All otherwise valid periods are considered available.')
                else
                  for (final u in _unavailability)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        '${_weekdayNames[u['dayOfWeek']] ?? u['dayOfWeek']} • '
                        '${_formatMinutes(u['startsAtMinute'] as int)}-'
                        '${_formatMinutes(u['endsAtMinute'] as int)}',
                      ),
                      subtitle: Text(
                        '${u['teacher']?['fullName'] ?? u['room']?['code'] ?? u['section']?['name'] ?? 'Resource'}'
                        '${u['reason'] != null ? ' • ${u['reason']}' : ''}',
                      ),
                      trailing: _canManage
                          ? IconButton(
                              icon: const Icon(Icons.delete_outline),
                              onPressed: () async {
                                await _runAuth((t) => widget.api
                                    .deleteUnavailability(
                                        t, u['id'] as String));
                                await _loadAll();
                              },
                            )
                          : null,
                    ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Future<void> _editRequirementDialog(Map<String, dynamic> assignment) async {
    final existing = await _runAuth(
      (t) => widget.api.getTimetableRequirement(t, assignment['id'] as String),
    );
    if (!mounted) return;
    final theoryCtrl = TextEditingController(
      text: '${existing?['theoryPeriodsPerWeek'] ?? 3}',
    );
    final pracCtrl = TextEditingController(
      text: '${existing?['practicalPeriodsPerWeek'] ?? 0}',
    );
    final lenCtrl = TextEditingController(
      text: '${existing?['practicalSessionLength'] ?? 1}',
    );
    String? labId = existing?['requiredLabId'] as String?;

    final labs = _rooms.where((r) => r['type'] == 'LABORATORY').toList();

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text('${assignment['subject']?['code']} Requirements'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: theoryCtrl,
                keyboardType: TextInputType.number,
                decoration:
                    const InputDecoration(labelText: 'Theory Periods / Week'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: pracCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                    labelText: 'Practical Periods / Week'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: lenCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                    labelText: 'Consecutive Practical Length'),
              ),
              if (labs.isNotEmpty) ...[
                const SizedBox(height: 8),
                DropdownButtonFormField<String?>(
                  initialValue: labId,
                  decoration:
                      const InputDecoration(labelText: 'Preferred Laboratory'),
                  items: [
                    const DropdownMenuItem<String?>(
                      value: null,
                      child: Text('Any matching lab'),
                    ),
                    for (final l in labs)
                      DropdownMenuItem<String?>(
                        value: l['id'] as String,
                        child: Text('${l['code']} — ${l['name']}'),
                      ),
                  ],
                  onChanged: (v) => setDialogState(() => labId = v),
                ),
              ],
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    if (ok == true) {
      try {
        await _runAuth((t) => widget.api.saveTimetableRequirement(
              t,
              assignment['id'] as String,
              theoryPeriodsPerWeek: int.parse(theoryCtrl.text.trim()),
              practicalPeriodsPerWeek: int.parse(pracCtrl.text.trim()),
              practicalSessionLength: int.parse(lenCtrl.text.trim()),
              requiredLabId: labId,
            ));
        _notice = 'Timetable requirement saved.';
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    theoryCtrl.dispose();
    pracCtrl.dispose();
    lenCtrl.dispose();
  }

  Future<void> _addUnavailabilityDialog() async {
    var resourceType = 'TEACHER';
    String? resourceId =
        _teachers.isNotEmpty ? _teachers.first['id'] as String : null;
    var day = 1;
    final startCtrl = TextEditingController(text: '540');
    final endCtrl = TextEditingController(text: '600');
    final reasonCtrl = TextEditingController();
    String? formError;

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          final items = resourceType == 'TEACHER'
              ? _teachers
              : resourceType == 'ROOM'
                  ? _rooms
                  : _sections;
          if (resourceId == null || !items.any((i) => i['id'] == resourceId)) {
            resourceId = items.isNotEmpty ? items.first['id'] as String : null;
          }
          return AlertDialog(
            title: const Text('Add Unavailability Window'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (formError != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Text(
                        formError!,
                        style: const TextStyle(color: Color(0xFF991B1B)),
                      ),
                    ),
                  DropdownButtonFormField<String>(
                    initialValue: resourceType,
                    decoration:
                        const InputDecoration(labelText: 'Resource Type'),
                    items: const [
                      DropdownMenuItem(
                          value: 'TEACHER', child: Text('Teacher')),
                      DropdownMenuItem(
                          value: 'ROOM', child: Text('Room / Lab')),
                      DropdownMenuItem(
                          value: 'SECTION', child: Text('Section')),
                    ],
                    onChanged: (v) => setDialogState(() {
                      resourceType = v ?? 'TEACHER';
                      resourceId = null;
                      formError = null;
                    }),
                  ),
                  const SizedBox(height: 8),
                  if (items.isEmpty)
                    Text(
                      'No ${resourceType.toLowerCase()} records available in this scope.',
                      style: const TextStyle(color: Color(0xFF92400E)),
                    )
                  else
                    DropdownButtonFormField<String>(
                      initialValue: resourceId,
                      decoration: const InputDecoration(labelText: 'Resource'),
                      items: [
                        for (final item in items)
                          DropdownMenuItem(
                            value: item['id'] as String,
                            child: Text(
                              (item['fullName'] ?? item['name'] ?? item['code'])
                                  as String,
                            ),
                          ),
                      ],
                      onChanged: (v) => setDialogState(() {
                        resourceId = v;
                        formError = null;
                      }),
                    ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<int>(
                    initialValue: day,
                    decoration: const InputDecoration(labelText: 'Weekday'),
                    items: [
                      for (final entry in _weekdayNames.entries)
                        DropdownMenuItem(
                          value: entry.key,
                          child: Text(entry.value),
                        ),
                    ],
                    onChanged: (v) => setDialogState(() => day = v ?? 1),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: startCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText:
                          'Start (minutes from midnight, e.g. 540 = 09:00)',
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: endCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText:
                          'End (minutes from midnight, e.g. 600 = 10:00)',
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: reasonCtrl,
                    decoration:
                        const InputDecoration(labelText: 'Reason (optional)'),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: resourceId == null || resourceId!.trim().isEmpty
                    ? null
                    : () {
                        final start = int.tryParse(startCtrl.text.trim());
                        final end = int.tryParse(endCtrl.text.trim());
                        if (start == null ||
                            end == null ||
                            start < 0 ||
                            end > 1440 ||
                            end <= start) {
                          setDialogState(
                            () => formError =
                                'Enter valid start and end minutes (0 <= start < end <= 1440).',
                          );
                          return;
                        }
                        Navigator.pop(ctx, true);
                      },
                child: const Text('Save'),
              ),
            ],
          );
        },
      ),
    );
    if (ok == true && resourceId != null && resourceId!.trim().isNotEmpty) {
      try {
        await _runAuth((t) => widget.api.createUnavailability(
              t,
              resourceType: resourceType,
              resourceId: resourceId!,
              dayOfWeek: day,
              startsAtMinute: int.parse(startCtrl.text.trim()),
              endsAtMinute: int.parse(endCtrl.text.trim()),
              reason: reasonCtrl.text.trim(),
            ));
        await _loadAll();
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Could not save availability restriction: $e')),
          );
        }
      }
    }
    startCtrl.dispose();
    endCtrl.dispose();
    reasonCtrl.dispose();
  }

  Widget _buildConfigTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Working Days (${_scheduleDays.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_isAdmin)
                      FilledButton.icon(
                        onPressed: _addScheduleDayDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Day'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                for (final d in _scheduleDays)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      _weekdayNames[d['dayOfWeek']] ?? 'Day ${d['dayOfWeek']}',
                    ),
                    subtitle: Text(
                      d['isWorking'] == true ? 'Working Day' : 'Holiday',
                    ),
                    trailing: _isAdmin
                        ? IconButton(
                            icon: const Icon(Icons.delete_outline),
                            onPressed: () async {
                              await _runAuth((t) => widget.api
                                  .deleteScheduleDay(t, d['id'] as String));
                              await _loadAll();
                            },
                          )
                        : null,
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Period & Break Slots (${_periodSlots.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_isAdmin)
                      FilledButton.icon(
                        onPressed: _addPeriodSlotDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Slot'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                for (final s in _periodSlots)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Chip(label: Text('${s['sequence']}')),
                    title: Text('${s['label']} (${s['type']})'),
                    subtitle: Text(
                      '${_formatMinutes(s['startsAtMinute'] as int)} - '
                      '${_formatMinutes(s['endsAtMinute'] as int)}',
                    ),
                    trailing: _isAdmin
                        ? IconButton(
                            icon: const Icon(Icons.delete_outline),
                            onPressed: () async {
                              await _runAuth((t) => widget.api
                                  .deletePeriodSlot(t, s['id'] as String));
                              await _loadAll();
                            },
                          )
                        : null,
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Future<void> _addScheduleDayDialog() async {
    var day = 1;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add Working Day'),
          content: DropdownButtonFormField<int>(
            initialValue: day,
            items: [
              for (final entry in _weekdayNames.entries)
                DropdownMenuItem(value: entry.key, child: Text(entry.value)),
            ],
            onChanged: (v) => setDialogState(() => day = v ?? 1),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Add'),
            ),
          ],
        ),
      ),
    );
    if (ok == true) {
      try {
        await _runAuth((t) => widget.api.createScheduleDay(t, dayOfWeek: day));
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
  }

  Future<void> _addPeriodSlotDialog() async {
    final seqCtrl = TextEditingController(text: '${_periodSlots.length + 1}');
    final labelCtrl =
        TextEditingController(text: 'Period ${_periodSlots.length + 1}');
    final startCtrl = TextEditingController(text: '540');
    final endCtrl = TextEditingController(text: '590');
    var type = 'PERIOD';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add Period / Break Slot'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: seqCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Sequence'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: labelCtrl,
                  decoration: const InputDecoration(labelText: 'Label'),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: type,
                  decoration: const InputDecoration(labelText: 'Type'),
                  items: const [
                    DropdownMenuItem(value: 'PERIOD', child: Text('Period')),
                    DropdownMenuItem(value: 'BREAK', child: Text('Break')),
                  ],
                  onChanged: (v) => setDialogState(() => type = v ?? 'PERIOD'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: startCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Start minute (e.g. 540 = 09:00)',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: endCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'End minute (e.g. 590 = 09:50)',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Add'),
            ),
          ],
        ),
      ),
    );
    if (ok == true) {
      try {
        await _runAuth((t) => widget.api.createPeriodSlot(
              t,
              sequence: int.parse(seqCtrl.text.trim()),
              label: labelCtrl.text.trim(),
              startsAtMinute: int.parse(startCtrl.text.trim()),
              endsAtMinute: int.parse(endCtrl.text.trim()),
              type: type,
            ));
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    seqCtrl.dispose();
    labelCtrl.dispose();
    startCtrl.dispose();
    endCtrl.dispose();
  }
}
