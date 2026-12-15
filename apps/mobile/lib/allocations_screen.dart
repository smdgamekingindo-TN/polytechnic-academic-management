// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'offline_cache_store.dart';
import 'pams_api.dart';
import 'pdf_export_helper.dart';
import 'session_controller.dart';

class AllocationsScreen extends StatefulWidget {
  const AllocationsScreen({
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
  State<AllocationsScreen> createState() => _AllocationsScreenState();
}

class _AllocationsScreenState extends State<AllocationsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 2, vsync: this);
  late final OfflineCacheStore _cache =
      widget.cacheStore ?? OfflineCacheStore();

  bool _loading = true;
  bool _showingCached = false;
  final bool _busy = false;
  String? _error;
  String? _notice;

  List<Map<String, dynamic>> _branches = [];
  List<Map<String, dynamic>> _sections = [];
  List<Map<String, dynamic>> _subjects = [];
  List<Map<String, dynamic>> _teachers = [];
  List<Map<String, dynamic>> _rooms = [];
  List<Map<String, dynamic>> _students = [];
  List<Map<String, dynamic>> _batches = [];
  List<Map<String, dynamic>> _examSessions = [];

  String? _selectedBranchId;
  String? _selectedSectionId;

  String get _role =>
      (widget.user['role'] as String? ?? 'TEACHER').toUpperCase();
  bool get _canManage => _role == 'ADMIN' || _role == 'HOD';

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
        final top = await Future.wait<List<Map<String, dynamic>>>([
          widget.api.listBranches(token),
          widget.api.listTeachers(token),
          widget.api.listRooms(token),
          widget.api.listExamSessions(token),
        ]);
        final branches = top[0];
        final teachers = top[1];
        final rooms = top[2];
        final exams = top[3];

        final branchId = _selectedBranchId != null &&
                branches.any((b) => b['id'] == _selectedBranchId)
            ? _selectedBranchId
            : (branches.isNotEmpty ? branches.first['id'] as String : null);

        final branchDeps = await Future.wait<List<Map<String, dynamic>>>([
          if (branchId != null)
            widget.api.listSections(token, branchId)
          else
            Future.value(<Map<String, dynamic>>[]),
          widget.api.listSubjects(token, branchId: branchId),
        ]);
        final sections = branchDeps[0];
        final subjects = branchDeps[1];

        final sectionId = _selectedSectionId != null &&
                sections.any((s) => s['id'] == _selectedSectionId)
            ? _selectedSectionId
            : (sections.isNotEmpty ? sections.first['id'] as String : null);

        final sectionDeps = await Future.wait<List<Map<String, dynamic>>>([
          if (sectionId != null)
            widget.api.students(token, sectionId)
          else
            Future.value(<Map<String, dynamic>>[]),
          widget.api.listPracticalBatches(
            token,
            sectionId: sectionId,
          ),
        ]);
        final students = sectionDeps[0];
        final batches = sectionDeps[1];

        if (!mounted) return;
        final userId = widget.user['id'] as String? ?? '';
        if (userId.isNotEmpty) {
          await _cache.put(
            userId: userId,
            key: 'allocations_snapshot',
            payload: {
              'branches': branches,
              'selectedBranchId': branchId,
              'sections': sections,
              'selectedSectionId': sectionId,
              'subjects': subjects,
              'teachers': teachers,
              'rooms': rooms,
              'students': students,
              'batches': batches,
              'examSessions': exams,
            },
          );
        }
        if (!mounted) return;
        setState(() {
          _showingCached = false;
          _branches = branches;
          _selectedBranchId = branchId;
          _sections = sections;
          _selectedSectionId = sectionId;
          _subjects = subjects;
          _teachers = teachers;
          _rooms = rooms;
          _students = students;
          _batches = batches;
          _examSessions = exams;
        });
      });
    } catch (e) {
      final userId = widget.user['id'] as String? ?? '';
      final cached = userId.isNotEmpty
          ? await _cache.get(userId, 'allocations_snapshot')
          : null;
      if (cached != null && mounted) {
        final data = Map<String, dynamic>.from(cached['payload'] as Map);
        setState(() {
          _showingCached = true;
          _branches = (data['branches'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _selectedBranchId = data['selectedBranchId'] as String?;
          _sections = (data['sections'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _selectedSectionId = data['selectedSectionId'] as String?;
          _subjects = (data['subjects'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _teachers = (data['teachers'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _rooms = (data['rooms'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _students = (data['students'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _batches = (data['batches'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _examSessions = (data['examSessions'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _notice =
              'Offline mode: showing cached allocations (${cached['updatedAt']}).';
        });
      } else if (mounted) {
        setState(() => _error = e.toString());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Practical & Exam Allocation'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: _loading || _busy ? null : _loadAll,
            icon: const Icon(Icons.refresh),
          ),
        ],
        bottom: TabBar(
          controller: _tabs,
          tabs: const [
            Tab(text: 'Practical Batches'),
            Tab(text: 'Exam Room Seating'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_showingCached)
                  Container(
                    width: double.infinity,
                    color: const Color(0xFFFEF3C7),
                    padding: const EdgeInsets.all(8),
                    child: const Text(
                      'Offline mode: displaying locally cached allocations.',
                      style: TextStyle(color: Color(0xFF92400E)),
                    ),
                  ),
                if (_error != null)
                  Container(
                    width: double.infinity,
                    color: const Color(0xFFFEE2E2),
                    padding: const EdgeInsets.all(10),
                    child: Text(_error!,
                        style: const TextStyle(color: Color(0xFF991B1B))),
                  ),
                if (_notice != null)
                  Container(
                    width: double.infinity,
                    color: const Color(0xFFEEF2FF),
                    padding: const EdgeInsets.all(10),
                    child: Text(_notice!),
                  ),
                Expanded(
                  child: TabBarView(
                    controller: _tabs,
                    children: [
                      _buildPracticalTab(),
                      _buildExamTab(),
                    ],
                  ),
                ),
              ],
            ),
    );
  }

  Widget _buildPracticalTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Wrap(
          spacing: 12,
          runSpacing: 8,
          children: [
            SizedBox(
              width: 240,
              child: DropdownButtonFormField<String>(
                key: ValueKey('alloc_branch_$_selectedBranchId'),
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
                  await _loadAll();
                },
              ),
            ),
            SizedBox(
              width: 240,
              child: DropdownButtonFormField<String>(
                key: ValueKey('alloc_section_$_selectedSectionId'),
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
                  await _loadAll();
                },
              ),
            ),
            if (_canManage &&
                _selectedSectionId != null &&
                _subjects.isNotEmpty &&
                _teachers.isNotEmpty &&
                _rooms.isNotEmpty &&
                _students.isNotEmpty)
              FilledButton.icon(
                onPressed: _busy ? null : _createPracticalBatchDialog,
                icon: const Icon(Icons.add),
                label: const Text('Allocate Practical Batch'),
              ),
          ],
        ),
        const SizedBox(height: 12),
        if (_batches.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('No practical batches allocated for this section.'),
            ),
          )
        else
          for (final b in _batches)
            Card(
              child: ListTile(
                title: Text(b['name'] as String? ?? 'Batch'),
                subtitle: Text(
                  'Students: ${(b['studentIds'] as List?)?.length ?? 0}'
                  '${b['dayOfWeek'] != null ? ' • Day ${b['dayOfWeek']}' : ''}',
                ),
                trailing: _canManage
                    ? IconButton(
                        icon: const Icon(Icons.delete_outline),
                        onPressed: () async {
                          await _runAuth((t) => widget.api
                              .deletePracticalBatch(t, b['id'] as String));
                          await _loadAll();
                        },
                      )
                    : null,
              ),
            ),
      ],
    );
  }

  Widget _buildExamTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    'Examination Sessions (${_examSessions.length})',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                if (_canManage)
                  FilledButton.icon(
                    onPressed: _busy ? null : _createExamSessionDialog,
                    icon: const Icon(Icons.add),
                    label: const Text('New Exam Session'),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        if (_examSessions.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('No examination sessions scheduled yet.'),
            ),
          )
        else
          for (final session in _examSessions)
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
                            session['title'] as String? ?? 'Exam Session',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                        ),
                        if (_canManage)
                          IconButton(
                            icon: const Icon(Icons.delete_outline),
                            onPressed: () async {
                              await _runAuth((t) => widget.api
                                  .deleteExamSession(
                                      t, session['id'] as String));
                              await _loadAll();
                            },
                          ),
                      ],
                    ),
                    Text(
                      'Date: ${(session['examDate'] as String? ?? '').split('T').first} • '
                      'Rooms allocated: ${(session['allocations'] as List?)?.length ?? 0}',
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      children: [
                        if (_canManage &&
                            _rooms.isNotEmpty &&
                            _students.isNotEmpty)
                          FilledButton.tonalIcon(
                            onPressed: _busy
                                ? null
                                : () => _allocateExamRoomDialog(
                                    session['id'] as String),
                            icon: const Icon(Icons.meeting_room_outlined),
                            label: const Text('Allocate Room & Seating'),
                          ),
                        OutlinedButton.icon(
                          onPressed: _busy
                              ? null
                              : () => _exportSeating(session['id'] as String),
                          icon: const Icon(Icons.download_outlined),
                          label: const Text('Export Seating CSV'),
                        ),
                        OutlinedButton.icon(
                          onPressed:
                              _busy ? null : () => _exportSeatingPdf(session),
                          icon: const Icon(Icons.picture_as_pdf_outlined),
                          label: const Text('Export PDF'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
      ],
    );
  }

  Future<void> _createPracticalBatchDialog() async {
    final nameCtrl = TextEditingController(text: 'Batch A');
    final equipCtrl = TextEditingController();
    var subjectId = _subjects.first['id'] as String;
    var teacherId = _teachers.first['id'] as String;
    var roomId = _rooms.first['id'] as String;
    final selectedStudents = <String>{
      for (final s in _students.take(20)) s['id'] as String,
    };

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Allocate Practical Batch'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Batch Name'),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: subjectId,
                  decoration: const InputDecoration(labelText: 'Subject'),
                  items: [
                    for (final s in _subjects)
                      DropdownMenuItem(
                        value: s['id'] as String,
                        child: Text('${s['code']} — ${s['name']}'),
                      ),
                  ],
                  onChanged: (v) => setDialogState(() => subjectId = v!),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: teacherId,
                  decoration: const InputDecoration(labelText: 'Instructor'),
                  items: [
                    for (final t in _teachers)
                      DropdownMenuItem(
                        value: t['id'] as String,
                        child: Text(t['fullName'] as String),
                      ),
                  ],
                  onChanged: (v) => setDialogState(() => teacherId = v!),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: roomId,
                  decoration: const InputDecoration(labelText: 'Laboratory'),
                  items: [
                    for (final r in _rooms)
                      DropdownMenuItem(
                        value: r['id'] as String,
                        child: Text('${r['code']} (cap ${r['capacity']})'),
                      ),
                  ],
                  onChanged: (v) => setDialogState(() => roomId = v!),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: equipCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Required equipment (comma separated)',
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                    'Selected ${selectedStudents.length} students from section'),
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
              child: const Text('Allocate'),
            ),
          ],
        ),
      ),
    );
    if (ok == true) {
      try {
        final reqEquip = equipCtrl.text
            .split(',')
            .map((e) => e.trim())
            .where((e) => e.isNotEmpty)
            .toList();
        await _runAuth((t) => widget.api.createPracticalBatch(
              t,
              sectionId: _selectedSectionId!,
              subjectId: subjectId,
              teacherId: teacherId,
              roomId: roomId,
              name: nameCtrl.text.trim(),
              studentIds: selectedStudents.toList(),
              requiredEquipment: reqEquip,
            ));
        _notice = 'Practical batch allocated.';
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    nameCtrl.dispose();
    equipCtrl.dispose();
  }

  Future<void> _createExamSessionDialog() async {
    final titleCtrl = TextEditingController();
    final dateCtrl = TextEditingController(
      text: DateTime.now().toIso8601String().split('T').first,
    );
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Create Exam Session'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: titleCtrl,
              decoration: const InputDecoration(labelText: 'Exam Title'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: dateCtrl,
              decoration: const InputDecoration(labelText: 'Date (YYYY-MM-DD)'),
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
            child: const Text('Create'),
          ),
        ],
      ),
    );
    if (ok == true) {
      try {
        await _runAuth((t) => widget.api.createExamSession(
              t,
              title: titleCtrl.text.trim(),
              examDate: dateCtrl.text.trim(),
              startsAtMinute: 600,
              endsAtMinute: 780,
            ));
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    titleCtrl.dispose();
    dateCtrl.dispose();
  }

  Future<void> _allocateExamRoomDialog(String sessionId) async {
    var roomId = _rooms.first['id'] as String;
    final selectedStudents = <String>{
      for (final s in _students) s['id'] as String,
    };
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Allocate Exam Room'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: roomId,
                decoration: const InputDecoration(labelText: 'Room'),
                items: [
                  for (final r in _rooms)
                    DropdownMenuItem(
                      value: r['id'] as String,
                      child: Text('${r['code']} (cap ${r['capacity']})'),
                    ),
                ],
                onChanged: (v) => setDialogState(() => roomId = v!),
              ),
              const SizedBox(height: 8),
              Text(
                  'Assigning ${selectedStudents.length} students from current section'),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Allocate'),
            ),
          ],
        ),
      ),
    );
    if (ok == true) {
      try {
        await _runAuth((t) => widget.api.allocateExamRoom(
              t,
              sessionId,
              roomId: roomId,
              studentIds: selectedStudents.toList(),
            ));
        _notice = 'Exam room seating allocated.';
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
  }

  Future<void> _exportSeating(String sessionId) async {
    try {
      final csv = await _runAuth(
        (t) => widget.api.exportExamSeatingCsv(t, sessionId),
      );
      final outPath = await PdfExportHelper.saveTextFile(
        fileName: 'pams_exam_seating_$sessionId.csv',
        content: csv,
      );
      await Clipboard.setData(ClipboardData(text: csv));
      if (mounted) {
        setState(() {
          _notice = 'Exam seating CSV exported to $outPath (and copied).';
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _exportSeatingPdf(Map<String, dynamic> session) async {
    try {
      final csv = await _runAuth(
        (t) => widget.api.exportExamSeatingCsv(t, session['id'] as String),
      );
      final rows = csv
          .split(RegExp(r'\r?\n'))
          .skip(1)
          .where((l) => l.isNotEmpty)
          .toList();
      final outPath = await PdfExportHelper.savePdf(
        fileName: 'pams_exam_seating_${session['id']}.pdf',
        title: 'Exam Room Seating — ${session['title']}',
        subtitle:
            'Date: ${(session['examDate'] as String? ?? '').split('T').first}',
        lines: rows,
      );
      if (mounted) {
        setState(() => _notice = 'Exam seating PDF exported to $outPath');
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }
}
