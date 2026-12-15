import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'csv_helper.dart';
import 'offline_cache_store.dart';
import 'pams_api.dart';
import 'pdf_export_helper.dart';
import 'session_controller.dart';

class CollegeManagementScreen extends StatefulWidget {
  const CollegeManagementScreen({
    super.key,
    required this.api,
    required this.sessionController,
    required this.user,
    required this.onSignOut,
    this.cacheStore,
  });

  final PamsApi api;
  final SessionController sessionController;
  final Map<String, dynamic> user;
  final Future<void> Function() onSignOut;
  final OfflineCacheStore? cacheStore;

  @override
  State<CollegeManagementScreen> createState() =>
      _CollegeManagementScreenState();
}

class _CollegeManagementScreenState extends State<CollegeManagementScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 5, vsync: this);
  late final OfflineCacheStore _cache =
      widget.cacheStore ?? OfflineCacheStore();

  bool _loading = true;
  bool _showingCached = false;
  String? _error;
  String? _statusMessage;

  Map<String, dynamic>? _college;
  List<Map<String, dynamic>> _calendarEvents = [];
  List<Map<String, dynamic>> _branches = [];
  List<Map<String, dynamic>> _academicYears = [];
  List<Map<String, dynamic>> _semesters = [];
  List<Map<String, dynamic>> _sections = [];
  List<Map<String, dynamic>> _subjects = [];
  List<Map<String, dynamic>> _teachers = [];
  List<Map<String, dynamic>> _assignments = [];
  List<Map<String, dynamic>> _students = [];
  List<Map<String, dynamic>> _rooms = [];
  List<Map<String, dynamic>> _users = [];

  String? _selectedAcademicYearId;
  String? _selectedBranchId;
  String? _selectedSectionId;
  String _studentSearch = '';

  bool get _isAdmin =>
      (widget.user['role'] as String? ?? '').toUpperCase() == 'ADMIN';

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
      final results = await _runAuth((token) async {
        final top = await Future.wait<dynamic>([
          widget.api.getCollege(token),
          widget.api.listCalendarEvents(token),
          widget.api.listBranches(token),
          widget.api.listAcademicYears(token),
          widget.api.listSubjects(token),
          widget.api.listTeachers(token),
          widget.api.assignments(token),
          widget.api.listRooms(token),
          if (_isAdmin)
            widget.api.listUsers(token)
          else
            Future.value(<Map<String, dynamic>>[]),
        ]);
        final college = top[0] as Map<String, dynamic>;
        final calendar = top[1] as List<Map<String, dynamic>>;
        final branches = top[2] as List<Map<String, dynamic>>;
        final years = top[3] as List<Map<String, dynamic>>;
        final subjects = top[4] as List<Map<String, dynamic>>;
        final teachers = top[5] as List<Map<String, dynamic>>;
        final assignments = top[6] as List<Map<String, dynamic>>;
        final rooms = top[7] as List<Map<String, dynamic>>;
        final users = top[8] as List<Map<String, dynamic>>;

        final yearId = _selectedAcademicYearId != null &&
                years.any((y) => y['id'] == _selectedAcademicYearId)
            ? _selectedAcademicYearId
            : (years.isNotEmpty ? years.first['id'] as String : null);
        final branchId = _selectedBranchId != null &&
                branches.any((b) => b['id'] == _selectedBranchId)
            ? _selectedBranchId
            : (branches.isNotEmpty ? branches.first['id'] as String : null);

        final dependent = await Future.wait<List<Map<String, dynamic>>>([
          if (yearId != null)
            widget.api.listSemesters(token, yearId)
          else
            Future.value(<Map<String, dynamic>>[]),
          if (branchId != null)
            widget.api.listSections(token, branchId)
          else
            Future.value(<Map<String, dynamic>>[]),
          widget.api.listStudents(
            token,
            branchId: branchId,
            academicYearId: yearId,
            search: _studentSearch,
          ),
        ]);
        final semesters = dependent[0];
        final sections = dependent[1];
        final students = dependent[2];

        return {
          'college': college,
          'calendar': calendar,
          'branches': branches,
          'years': years,
          'subjects': subjects,
          'teachers': teachers,
          'assignments': assignments,
          'rooms': rooms,
          'users': users,
          'yearId': yearId,
          'branchId': branchId,
          'semesters': semesters,
          'sections': sections,
          'students': students,
        };
      });

      if (!mounted) return;
      final userId = widget.user['id'] as String? ?? '';
      if (userId.isNotEmpty) {
        await _cache.put(
          userId: userId,
          key: 'college_snapshot',
          payload: results,
        );
      }
      if (!mounted) return;
      setState(() {
        _showingCached = false;
        _college = results['college'] as Map<String, dynamic>;
        _calendarEvents = results['calendar'] as List<Map<String, dynamic>>;
        _branches = results['branches'] as List<Map<String, dynamic>>;
        _academicYears = results['years'] as List<Map<String, dynamic>>;
        _subjects = results['subjects'] as List<Map<String, dynamic>>;
        _teachers = results['teachers'] as List<Map<String, dynamic>>;
        _assignments = results['assignments'] as List<Map<String, dynamic>>;
        _rooms = results['rooms'] as List<Map<String, dynamic>>;
        _users = results['users'] as List<Map<String, dynamic>>;
        _selectedAcademicYearId = results['yearId'] as String?;
        _selectedBranchId = results['branchId'] as String?;
        _semesters = results['semesters'] as List<Map<String, dynamic>>;
        _sections = results['sections'] as List<Map<String, dynamic>>;
        if (_selectedSectionId == null ||
            !_sections.any((s) => s['id'] == _selectedSectionId)) {
          _selectedSectionId =
              _sections.isNotEmpty ? _sections.first['id'] as String : null;
        }
        _students = results['students'] as List<Map<String, dynamic>>;
      });
    } catch (e) {
      final userId = widget.user['id'] as String? ?? '';
      final cached = userId.isNotEmpty
          ? await _cache.get(userId, 'college_snapshot')
          : null;
      if (cached != null && mounted) {
        final data = Map<String, dynamic>.from(cached['payload'] as Map);
        setState(() {
          _showingCached = true;
          _college = data['college'] == null
              ? null
              : Map<String, dynamic>.from(data['college'] as Map);
          _calendarEvents = (data['calendar'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _branches = (data['branches'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _academicYears = (data['years'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _subjects = (data['subjects'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _teachers = (data['teachers'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _assignments = (data['assignments'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _rooms = (data['rooms'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _users = (data['users'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _selectedAcademicYearId = data['yearId'] as String?;
          _selectedBranchId = data['branchId'] as String?;
          _semesters = (data['semesters'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _sections = (data['sections'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          if (_selectedSectionId == null ||
              !_sections.any((s) => s['id'] == _selectedSectionId)) {
            _selectedSectionId =
                _sections.isNotEmpty ? _sections.first['id'] as String : null;
          }
          _students = (data['students'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
        });
      } else if (mounted) {
        setState(() => _error = e.toString());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<bool> _confirmDelete(String title, String message) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    return confirmed == true;
  }

  void _showSnack(String message) {
    if (!mounted) return;
    setState(() => _statusMessage = message);
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('College Management'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: _loading ? null : _loadAll,
            icon: const Icon(Icons.refresh),
          ),
          IconButton(
            tooltip: 'Sign out',
            onPressed: widget.onSignOut,
            icon: const Icon(Icons.logout),
          ),
        ],
        bottom: TabBar(
          controller: _tabs,
          isScrollable: true,
          tabs: const [
            Tab(text: 'Overview & Calendar'),
            Tab(text: 'Structure'),
            Tab(text: 'Faculty & Subjects'),
            Tab(text: 'Students & Rooms'),
            Tab(text: 'Import & Export'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_error!,
                            style: const TextStyle(color: Colors.red)),
                        const SizedBox(height: 12),
                        FilledButton(
                          onPressed: _loadAll,
                          child: const Text('Retry'),
                        ),
                      ],
                    ),
                  ),
                )
              : Column(
                  children: [
                    if (_showingCached)
                      Container(
                        width: double.infinity,
                        color: const Color(0xFFFEF3C7),
                        padding: const EdgeInsets.all(8),
                        child: const Text(
                          'Offline mode: displaying locally cached college data (read-only).',
                          style: TextStyle(color: Color(0xFF92400E)),
                        ),
                      ),
                    Expanded(
                      child: TabBarView(
                        controller: _tabs,
                        children: [
                          _buildOverviewTab(),
                          _buildStructureTab(),
                          _buildFacultySubjectsTab(),
                          _buildStudentsRoomsTab(),
                          _ImportExportTab(
                            api: widget.api,
                            runAuth: _runAuth,
                            academicYears: _academicYears,
                            sections: _sections,
                            isAdmin: _isAdmin,
                            onCompleted: _loadAll,
                            onMessage: _showSnack,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
    );
  }

  Widget _buildOverviewTab() {
    final college = _college ?? const <String, dynamic>{};
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (_statusMessage != null)
          Card(
            color: const Color(0xFFEEF2FF),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Text(_statusMessage!),
            ),
          ),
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
                        college['name'] as String? ?? 'Polytechnic College',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                    ),
                    if (_isAdmin)
                      FilledButton.tonalIcon(
                        onPressed: _editCollegeDialog,
                        icon: const Icon(Icons.edit_outlined),
                        label: const Text('Edit College'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                Text('Code: ${college['code'] ?? 'Not set'}'),
                Text(
                  'Attendance shortage threshold: '
                  '${college['attendanceThresholdPercent'] ?? 75}%',
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 12,
          runSpacing: 12,
          children: [
            _StatChip('Branches', _branches.length),
            _StatChip('Academic Years', _academicYears.length),
            _StatChip('Sections', _sections.length),
            _StatChip('Teachers', _teachers.length),
            _StatChip('Subjects', _subjects.length),
            _StatChip('Students', _students.length),
            _StatChip('Rooms/Labs', _rooms.length),
          ],
        ),
        const SizedBox(height: 16),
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
                        'Academic Calendar',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    FilledButton.icon(
                      onPressed: _addCalendarEventDialog,
                      icon: const Icon(Icons.add),
                      label: const Text('Add Event'),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                if (_calendarEvents.isEmpty)
                  const Text('No academic calendar events configured yet.')
                else
                  for (final event in _calendarEvents)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Chip(
                        label: Text(event['eventType'] as String? ?? 'EVENT'),
                      ),
                      title: Text(event['title'] as String? ?? ''),
                      subtitle: Text(
                        '${(event['startsOn'] as String? ?? '').split('T').first}'
                        ' to ${(event['endsOn'] as String? ?? '').split('T').first}'
                        '${event['description'] != null ? ' • ${event['description']}' : ''}',
                      ),
                      trailing: IconButton(
                        tooltip: 'Delete event',
                        icon: const Icon(Icons.delete_outline),
                        onPressed: () async {
                          if (!await _confirmDelete(
                            'Delete calendar event?',
                            'Remove "${event['title']}" from the academic calendar?',
                          )) {
                            return;
                          }
                          await _runAuth((t) => widget.api
                              .deleteCalendarEvent(t, event['id'] as String));
                          _showSnack('Calendar event deleted.');
                          await _loadAll();
                        },
                      ),
                    ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildStructureTab() {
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
                        'Branches',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_isAdmin)
                      FilledButton.icon(
                        onPressed: _addBranchDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Branch'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                if (_branches.isEmpty)
                  const Text('No branches configured.')
                else
                  for (final branch in _branches)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text('${branch['code']} — ${branch['name']}'),
                      selected: branch['id'] == _selectedBranchId,
                      onTap: () async {
                        _selectedBranchId = branch['id'] as String;
                        await _loadAll();
                      },
                      trailing: _isAdmin
                          ? IconButton(
                              icon: const Icon(Icons.delete_outline),
                              onPressed: () async {
                                if (!await _confirmDelete(
                                  'Delete branch?',
                                  'Delete branch ${branch['name']}?',
                                )) {
                                  return;
                                }
                                try {
                                  await _runAuth((t) => widget.api
                                      .deleteBranch(t, branch['id'] as String));
                                  _showSnack('Branch deleted.');
                                  await _loadAll();
                                } catch (e) {
                                  _showSnack(e.toString());
                                }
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
                        'Academic Years & Semesters',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_isAdmin)
                      FilledButton.icon(
                        onPressed: _addAcademicYearDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Year'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                if (_academicYears.isEmpty)
                  const Text('No academic years configured.')
                else ...[
                  DropdownButtonFormField<String>(
                    initialValue: _selectedAcademicYearId,
                    decoration: const InputDecoration(
                      labelText: 'Selected Academic Year',
                    ),
                    items: [
                      for (final year in _academicYears)
                        DropdownMenuItem(
                          value: year['id'] as String,
                          child: Text(year['name'] as String),
                        ),
                    ],
                    onChanged: (value) async {
                      _selectedAcademicYearId = value;
                      await _loadAll();
                    },
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Semesters (${_semesters.length})',
                          style: Theme.of(context).textTheme.titleSmall,
                        ),
                      ),
                      if (_isAdmin && _selectedAcademicYearId != null)
                        TextButton.icon(
                          onPressed: _addSemesterDialog,
                          icon: const Icon(Icons.add),
                          label: const Text('Add Semester'),
                        ),
                    ],
                  ),
                  for (final sem in _semesters)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        'Semester ${sem['number']}'
                        '${sem['name'] != null ? ' — ${sem['name']}' : ''}',
                      ),
                      trailing: _isAdmin
                          ? IconButton(
                              icon: const Icon(Icons.delete_outline),
                              onPressed: () async {
                                try {
                                  await _runAuth((t) => widget.api
                                      .deleteSemester(t, sem['id'] as String));
                                  _showSnack('Semester deleted.');
                                  await _loadAll();
                                } catch (e) {
                                  _showSnack(e.toString());
                                }
                              },
                            )
                          : null,
                    ),
                ],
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
                        'Sections (${_sections.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_isAdmin &&
                        _selectedBranchId != null &&
                        _semesters.isNotEmpty)
                      FilledButton.icon(
                        onPressed: _addSectionDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Section'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                if (_sections.isEmpty)
                  const Text('No sections found for the selected branch.')
                else
                  for (final sec in _sections)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        'Year ${sec['yearOfStudy']} • Section ${sec['name']}',
                      ),
                      subtitle: Text(
                        'Semester ${sec['semester']?['number'] ?? '-'}',
                      ),
                      trailing: _isAdmin
                          ? IconButton(
                              icon: const Icon(Icons.delete_outline),
                              onPressed: () async {
                                try {
                                  await _runAuth((t) => widget.api
                                      .deleteSection(t, sec['id'] as String));
                                  _showSnack('Section deleted.');
                                  await _loadAll();
                                } catch (e) {
                                  _showSnack(e.toString());
                                }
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

  Widget _buildFacultySubjectsTab() {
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
                        'Teachers (${_teachers.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_isAdmin)
                      FilledButton.icon(
                        onPressed: _addTeacherDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Teacher'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                if (_teachers.isEmpty)
                  const Text('No teachers registered.')
                else
                  for (final teacher in _teachers)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        '${teacher['teacherCode']} — ${teacher['fullName']}',
                      ),
                      trailing: _isAdmin
                          ? IconButton(
                              icon: const Icon(Icons.delete_outline),
                              onPressed: () async {
                                try {
                                  await _runAuth((t) => widget.api
                                      .deleteTeacher(
                                          t, teacher['id'] as String));
                                  _showSnack('Teacher deleted.');
                                  await _loadAll();
                                } catch (e) {
                                  _showSnack(e.toString());
                                }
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
                        'Subjects (${_subjects.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_isAdmin && _branches.isNotEmpty)
                      FilledButton.icon(
                        onPressed: _addSubjectDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Subject'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                if (_subjects.isEmpty)
                  const Text('No subjects configured.')
                else
                  for (final subject in _subjects)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text('${subject['code']} — ${subject['name']}'),
                      subtitle: Text(
                        '${subject['type']} • Branch ${subject['branch']?['code'] ?? ''}',
                      ),
                      trailing: _isAdmin
                          ? IconButton(
                              icon: const Icon(Icons.delete_outline),
                              onPressed: () async {
                                try {
                                  await _runAuth((t) => widget.api
                                      .deleteSubject(
                                          t, subject['id'] as String));
                                  _showSnack('Subject deleted.');
                                  await _loadAll();
                                } catch (e) {
                                  _showSnack(e.toString());
                                }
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
                        'Teaching Assignments (${_assignments.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_isAdmin &&
                        _teachers.isNotEmpty &&
                        _subjects.isNotEmpty &&
                        _sections.isNotEmpty)
                      FilledButton.icon(
                        onPressed: _addAssignmentDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Assign Faculty'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                if (_assignments.isEmpty)
                  const Text('No teaching assignments created yet.')
                else
                  for (final a in _assignments)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        '${a['subject']?['code'] ?? ''} ${a['subject']?['name'] ?? ''}',
                      ),
                      subtitle: Text(
                        '${a['teacher']?['fullName'] ?? ''} • '
                        '${a['section']?['branch']?['code'] ?? ''}-${a['section']?['name'] ?? ''}',
                      ),
                      trailing: _isAdmin
                          ? IconButton(
                              icon: const Icon(Icons.delete_outline),
                              onPressed: () async {
                                try {
                                  await _runAuth((t) => widget.api
                                      .deleteAssignment(t, a['id'] as String));
                                  _showSnack('Assignment removed.');
                                  await _loadAll();
                                } catch (e) {
                                  _showSnack(e.toString());
                                }
                              },
                            )
                          : null,
                    ),
              ],
            ),
          ),
        ),
        if (_isAdmin) ...[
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
                          'User Accounts (${_users.length})',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ),
                      FilledButton.icon(
                        onPressed: _provisionUserDialog,
                        icon: const Icon(Icons.person_add_outlined),
                        label: const Text('Provision User'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  for (final u in _users)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text('${u['fullName']} (${u['role']})'),
                      subtitle: Text(u['email'] as String? ?? ''),
                      trailing: Switch(
                        value: u['isActive'] as bool? ?? true,
                        onChanged: u['id'] == widget.user['id']
                            ? null
                            : (next) async {
                                try {
                                  await _runAuth((t) => widget.api.updateUser(
                                      t, u['id'] as String,
                                      isActive: next));
                                  _showSnack('User status updated.');
                                  await _loadAll();
                                } catch (e) {
                                  _showSnack(e.toString());
                                }
                              },
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildStudentsRoomsTab() {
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
                        'Students (${_students.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_academicYears.isNotEmpty && _sections.isNotEmpty)
                      FilledButton.icon(
                        onPressed: _addStudentDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Student'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                TextField(
                  decoration: const InputDecoration(
                    labelText: 'Search by PIN or full name',
                    prefixIcon: Icon(Icons.search),
                  ),
                  onSubmitted: (value) async {
                    _studentSearch = value;
                    await _loadAll();
                  },
                ),
                const SizedBox(height: 8),
                if (_students.isEmpty)
                  const Text('No students match the current filter.')
                else
                  for (final student in _students)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        '${student['pin']} — ${student['fullName']}',
                      ),
                      subtitle: Text(
                        student['enrollments'] is List &&
                                (student['enrollments'] as List).isNotEmpty
                            ? 'Section ${(student['enrollments'] as List).first['section']?['name'] ?? '-'}'
                            : 'No enrollment',
                      ),
                      trailing: IconButton(
                        icon: const Icon(Icons.edit_outlined),
                        onPressed: () => _editStudentDialog(student),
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
                        'Classrooms & Laboratories (${_rooms.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_isAdmin)
                      FilledButton.icon(
                        onPressed: _addRoomDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Room'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                if (_rooms.isEmpty)
                  const Text('No classrooms or laboratories configured.')
                else
                  for (final room in _rooms)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text('${room['code']} — ${room['name']}'),
                      subtitle: Text(
                        '${room['type']} • Capacity: ${room['capacity']}'
                        '${(room['equipment'] as List?)?.isNotEmpty == true ? ' • Equipment: ${(room['equipment'] as List).join(', ')}' : ''}',
                      ),
                      trailing: _isAdmin
                          ? IconButton(
                              icon: const Icon(Icons.delete_outline),
                              onPressed: () async {
                                try {
                                  await _runAuth((t) => widget.api
                                      .deleteRoom(t, room['id'] as String));
                                  _showSnack('Room deleted.');
                                  await _loadAll();
                                } catch (e) {
                                  _showSnack(e.toString());
                                }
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

  Future<void> _editCollegeDialog() async {
    final nameCtrl =
        TextEditingController(text: _college?['name'] as String? ?? '');
    final codeCtrl =
        TextEditingController(text: _college?['code'] as String? ?? '');
    final thresholdCtrl = TextEditingController(
      text: '${_college?['attendanceThresholdPercent'] ?? 75}',
    );
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Edit College Configuration'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: 'College Name'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: codeCtrl,
              decoration: const InputDecoration(labelText: 'College Code'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: thresholdCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Attendance Threshold (%)',
              ),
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
    );
    if (saved == true) {
      try {
        await _runAuth((t) => widget.api.updateCollege(
              t,
              name: nameCtrl.text.trim(),
              code: codeCtrl.text.trim(),
              attendanceThresholdPercent:
                  double.tryParse(thresholdCtrl.text.trim()),
            ));
        _showSnack('College configuration updated.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    nameCtrl.dispose();
    codeCtrl.dispose();
    thresholdCtrl.dispose();
  }

  Future<void> _addCalendarEventDialog() async {
    final titleCtrl = TextEditingController();
    final startsCtrl = TextEditingController(
      text: DateTime.now().toIso8601String().split('T').first,
    );
    final endsCtrl = TextEditingController(
      text: DateTime.now().toIso8601String().split('T').first,
    );
    final descCtrl = TextEditingController();
    var eventType = 'EVENT';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add Academic Calendar Event'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(labelText: 'Event Title'),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: eventType,
                  decoration: const InputDecoration(labelText: 'Type'),
                  items: const [
                    DropdownMenuItem(value: 'EVENT', child: Text('Event')),
                    DropdownMenuItem(value: 'HOLIDAY', child: Text('Holiday')),
                    DropdownMenuItem(value: 'EXAM', child: Text('Exam')),
                    DropdownMenuItem(
                        value: 'WORKING_DAY', child: Text('Working Day')),
                    DropdownMenuItem(
                        value: 'DEADLINE', child: Text('Deadline')),
                  ],
                  onChanged: (v) =>
                      setDialogState(() => eventType = v ?? 'EVENT'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: startsCtrl,
                  decoration: const InputDecoration(
                      labelText: 'Starts On (YYYY-MM-DD)'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: endsCtrl,
                  decoration:
                      const InputDecoration(labelText: 'Ends On (YYYY-MM-DD)'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: descCtrl,
                  decoration: const InputDecoration(labelText: 'Description'),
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
    if (saved == true) {
      try {
        await _runAuth((t) => widget.api.createCalendarEvent(
              t,
              academicYearId: _selectedAcademicYearId,
              title: titleCtrl.text.trim(),
              eventType: eventType,
              startsOn: startsCtrl.text.trim(),
              endsOn: endsCtrl.text.trim(),
              description: descCtrl.text.trim(),
            ));
        _showSnack('Calendar event added.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    titleCtrl.dispose();
    startsCtrl.dispose();
    endsCtrl.dispose();
    descCtrl.dispose();
  }

  Future<void> _addBranchDialog() async {
    final nameCtrl = TextEditingController();
    final codeCtrl = TextEditingController();
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Branch'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: 'Branch Name'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: codeCtrl,
              decoration:
                  const InputDecoration(labelText: 'Branch Code (e.g. CM)'),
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
    if (saved == true) {
      try {
        await _runAuth((t) => widget.api.createBranch(
              t,
              name: nameCtrl.text.trim(),
              code: codeCtrl.text.trim(),
            ));
        _showSnack('Branch created.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    nameCtrl.dispose();
    codeCtrl.dispose();
  }

  Future<void> _addAcademicYearDialog() async {
    final nameCtrl = TextEditingController(text: '2026-27');
    final startsCtrl = TextEditingController(text: '2026-06-01');
    final endsCtrl = TextEditingController(text: '2027-05-31');
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Academic Year'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: nameCtrl,
              decoration:
                  const InputDecoration(labelText: 'Name (e.g. 2026-27)'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: startsCtrl,
              decoration:
                  const InputDecoration(labelText: 'Starts On (YYYY-MM-DD)'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: endsCtrl,
              decoration:
                  const InputDecoration(labelText: 'Ends On (YYYY-MM-DD)'),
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
    if (saved == true) {
      try {
        await _runAuth((t) => widget.api.createAcademicYear(
              t,
              name: nameCtrl.text.trim(),
              startsOn: startsCtrl.text.trim(),
              endsOn: endsCtrl.text.trim(),
            ));
        _showSnack('Academic year created.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    nameCtrl.dispose();
    startsCtrl.dispose();
    endsCtrl.dispose();
  }

  Future<void> _addSemesterDialog() async {
    final numCtrl = TextEditingController(text: '${_semesters.length + 1}');
    final nameCtrl = TextEditingController();
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Semester'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: numCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Semester Number'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: 'Label (optional)'),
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
    if (saved == true && _selectedAcademicYearId != null) {
      try {
        await _runAuth((t) => widget.api.createSemester(
              t,
              _selectedAcademicYearId!,
              number: int.parse(numCtrl.text.trim()),
              name: nameCtrl.text.trim(),
            ));
        _showSnack('Semester created.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    numCtrl.dispose();
    nameCtrl.dispose();
  }

  Future<void> _addSectionDialog() async {
    var semesterId = _semesters.first['id'] as String;
    final yearCtrl = TextEditingController(text: '1');
    final nameCtrl = TextEditingController(text: 'A');
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add Section'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: semesterId,
                decoration: const InputDecoration(labelText: 'Semester'),
                items: [
                  for (final sem in _semesters)
                    DropdownMenuItem(
                      value: sem['id'] as String,
                      child: Text('Semester ${sem['number']}'),
                    ),
                ],
                onChanged: (v) => setDialogState(() => semesterId = v!),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: yearCtrl,
                keyboardType: TextInputType.number,
                decoration:
                    const InputDecoration(labelText: 'Year of Study (1-3)'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: nameCtrl,
                decoration:
                    const InputDecoration(labelText: 'Section Name (e.g. A)'),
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
      ),
    );
    if (saved == true && _selectedBranchId != null) {
      try {
        await _runAuth((t) => widget.api.createSection(
              t,
              _selectedBranchId!,
              semesterId: semesterId,
              yearOfStudy: int.parse(yearCtrl.text.trim()),
              name: nameCtrl.text.trim(),
            ));
        _showSnack('Section created.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    yearCtrl.dispose();
    nameCtrl.dispose();
  }

  Future<void> _addTeacherDialog() async {
    final codeCtrl = TextEditingController();
    final nameCtrl = TextEditingController();
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Teacher'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: codeCtrl,
              decoration: const InputDecoration(labelText: 'Teacher Code'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: 'Full Name'),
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
    if (saved == true) {
      try {
        await _runAuth((t) => widget.api.createTeacher(
              t,
              teacherCode: codeCtrl.text.trim(),
              fullName: nameCtrl.text.trim(),
            ));
        _showSnack('Teacher created.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    codeCtrl.dispose();
    nameCtrl.dispose();
  }

  Future<void> _addSubjectDialog() async {
    var branchId = _selectedBranchId ?? (_branches.first['id'] as String);
    var type = 'THEORY';
    final codeCtrl = TextEditingController();
    final nameCtrl = TextEditingController();
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add Subject'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: branchId,
                decoration: const InputDecoration(labelText: 'Branch'),
                items: [
                  for (final b in _branches)
                    DropdownMenuItem(
                      value: b['id'] as String,
                      child: Text('${b['code']} — ${b['name']}'),
                    ),
                ],
                onChanged: (v) => setDialogState(() => branchId = v!),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: codeCtrl,
                decoration: const InputDecoration(labelText: 'Subject Code'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: nameCtrl,
                decoration: const InputDecoration(labelText: 'Subject Name'),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                initialValue: type,
                decoration: const InputDecoration(labelText: 'Type'),
                items: const [
                  DropdownMenuItem(value: 'THEORY', child: Text('Theory')),
                  DropdownMenuItem(
                      value: 'PRACTICAL', child: Text('Practical')),
                ],
                onChanged: (v) => setDialogState(() => type = v ?? 'THEORY'),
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
      ),
    );
    if (saved == true) {
      try {
        await _runAuth((t) => widget.api.createSubject(
              t,
              branchId: branchId,
              code: codeCtrl.text.trim(),
              name: nameCtrl.text.trim(),
              type: type,
            ));
        _showSnack('Subject created.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    codeCtrl.dispose();
    nameCtrl.dispose();
  }

  Future<void> _addAssignmentDialog() async {
    var teacherId = _teachers.first['id'] as String;
    var subjectId = _subjects.first['id'] as String;
    var sectionId = _sections.first['id'] as String;

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Create Teaching Assignment'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: teacherId,
                decoration: const InputDecoration(labelText: 'Teacher'),
                items: [
                  for (final t in _teachers)
                    DropdownMenuItem(
                      value: t['id'] as String,
                      child: Text('${t['teacherCode']} — ${t['fullName']}'),
                    ),
                ],
                onChanged: (v) => setDialogState(() => teacherId = v!),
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
                initialValue: sectionId,
                decoration: const InputDecoration(labelText: 'Section'),
                items: [
                  for (final sec in _sections)
                    DropdownMenuItem(
                      value: sec['id'] as String,
                      child: Text(
                        'Year ${sec['yearOfStudy']} • Section ${sec['name']}',
                      ),
                    ),
                ],
                onChanged: (v) => setDialogState(() => sectionId = v!),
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
              child: const Text('Assign'),
            ),
          ],
        ),
      ),
    );
    if (saved == true) {
      try {
        await _runAuth((t) => widget.api.createAssignment(
              t,
              teacherId: teacherId,
              subjectId: subjectId,
              sectionId: sectionId,
            ));
        _showSnack('Teaching assignment created.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
  }

  Future<void> _provisionUserDialog() async {
    final emailCtrl = TextEditingController();
    final nameCtrl = TextEditingController();
    final passwordCtrl = TextEditingController();
    var role = 'TEACHER';
    String? teacherId =
        _teachers.isNotEmpty ? _teachers.first['id'] as String : null;
    final selectedBranches = <String>{
      if (_branches.isNotEmpty) _branches.first['id'] as String,
    };

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Provision User Account'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Full Name'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: emailCtrl,
                  decoration: const InputDecoration(labelText: 'College Email'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: passwordCtrl,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Initial Password (min 12 chars)',
                  ),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: role,
                  decoration: const InputDecoration(labelText: 'Role'),
                  items: const [
                    DropdownMenuItem(value: 'TEACHER', child: Text('Teacher')),
                    DropdownMenuItem(value: 'HOD', child: Text('HOD')),
                  ],
                  onChanged: (v) => setDialogState(() => role = v ?? 'TEACHER'),
                ),
                if (role == 'TEACHER' && _teachers.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: teacherId,
                    decoration:
                        const InputDecoration(labelText: 'Teacher Profile'),
                    items: [
                      for (final t in _teachers)
                        DropdownMenuItem(
                          value: t['id'] as String,
                          child: Text('${t['teacherCode']} — ${t['fullName']}'),
                        ),
                    ],
                    onChanged: (v) => setDialogState(() => teacherId = v),
                  ),
                ],
                if (role == 'HOD') ...[
                  const SizedBox(height: 8),
                  const Align(
                    alignment: Alignment.centerLeft,
                    child: Text('Authorized Branches'),
                  ),
                  for (final b in _branches)
                    CheckboxListTile(
                      dense: true,
                      value: selectedBranches.contains(b['id']),
                      title: Text('${b['code']} — ${b['name']}'),
                      onChanged: (checked) => setDialogState(() {
                        if (checked == true) {
                          selectedBranches.add(b['id'] as String);
                        } else {
                          selectedBranches.remove(b['id']);
                        }
                      }),
                    ),
                ],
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
              child: const Text('Provision'),
            ),
          ],
        ),
      ),
    );
    if (saved == true) {
      try {
        await _runAuth((t) => widget.api.provisionUser(
              t,
              email: emailCtrl.text.trim(),
              fullName: nameCtrl.text.trim(),
              password: passwordCtrl.text,
              role: role,
              teacherId: role == 'TEACHER' ? teacherId : null,
              branchIds: role == 'HOD' ? selectedBranches.toList() : null,
            ));
        _showSnack('User provisioned.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    emailCtrl.dispose();
    nameCtrl.dispose();
    passwordCtrl.dispose();
  }

  Future<void> _addStudentDialog() async {
    final pinCtrl = TextEditingController();
    final nameCtrl = TextEditingController();
    var yearId =
        _selectedAcademicYearId ?? (_academicYears.first['id'] as String);
    var sectionId = _selectedSectionId ?? (_sections.first['id'] as String);
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add Student'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: pinCtrl,
                decoration: const InputDecoration(labelText: 'Student PIN'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: nameCtrl,
                decoration: const InputDecoration(labelText: 'Full Name'),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                initialValue: yearId,
                decoration: const InputDecoration(labelText: 'Academic Year'),
                items: [
                  for (final y in _academicYears)
                    DropdownMenuItem(
                      value: y['id'] as String,
                      child: Text(y['name'] as String),
                    ),
                ],
                onChanged: (v) => setDialogState(() => yearId = v!),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                initialValue: sectionId,
                decoration: const InputDecoration(labelText: 'Section'),
                items: [
                  for (final s in _sections)
                    DropdownMenuItem(
                      value: s['id'] as String,
                      child: Text('Year ${s['yearOfStudy']} • ${s['name']}'),
                    ),
                ],
                onChanged: (v) => setDialogState(() => sectionId = v!),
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
      ),
    );
    if (saved == true) {
      try {
        await _runAuth((t) => widget.api.createStudent(
              t,
              pin: pinCtrl.text.trim(),
              fullName: nameCtrl.text.trim(),
              academicYearId: yearId,
              sectionId: sectionId,
            ));
        _showSnack('Student created.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    pinCtrl.dispose();
    nameCtrl.dispose();
  }

  Future<void> _editStudentDialog(Map<String, dynamic> student) async {
    final pinCtrl =
        TextEditingController(text: student['pin'] as String? ?? '');
    final nameCtrl =
        TextEditingController(text: student['fullName'] as String? ?? '');
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Edit Student'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: pinCtrl,
              decoration: const InputDecoration(labelText: 'Student PIN'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: 'Full Name'),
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
    );
    if (saved == true) {
      try {
        await _runAuth((t) => widget.api.updateStudent(
              t,
              student['id'] as String,
              pin: pinCtrl.text.trim(),
              fullName: nameCtrl.text.trim(),
            ));
        _showSnack('Student updated.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    pinCtrl.dispose();
    nameCtrl.dispose();
  }

  Future<void> _addRoomDialog() async {
    final codeCtrl = TextEditingController();
    final nameCtrl = TextEditingController();
    final capCtrl = TextEditingController(text: '60');
    final equipCtrl = TextEditingController();
    var type = 'CLASSROOM';
    String? branchId = _selectedBranchId;

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add Classroom or Laboratory'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: codeCtrl,
                  decoration: const InputDecoration(labelText: 'Room Code'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Room Name'),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: type,
                  decoration: const InputDecoration(labelText: 'Room Type'),
                  items: const [
                    DropdownMenuItem(
                        value: 'CLASSROOM', child: Text('Classroom')),
                    DropdownMenuItem(
                        value: 'LABORATORY', child: Text('Laboratory')),
                  ],
                  onChanged: (v) =>
                      setDialogState(() => type = v ?? 'CLASSROOM'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: capCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Capacity'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: equipCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Equipment (comma separated)',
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
              child: const Text('Create'),
            ),
          ],
        ),
      ),
    );
    if (saved == true) {
      try {
        final equipment = equipCtrl.text
            .split(',')
            .map((e) => e.trim())
            .where((e) => e.isNotEmpty)
            .toList();
        await _runAuth((t) => widget.api.createRoom(
              t,
              branchId: branchId,
              code: codeCtrl.text.trim(),
              name: nameCtrl.text.trim(),
              type: type,
              capacity: int.parse(capCtrl.text.trim()),
              equipment: equipment,
            ));
        _showSnack('Room created.');
        await _loadAll();
      } catch (e) {
        _showSnack(e.toString());
      }
    }
    codeCtrl.dispose();
    nameCtrl.dispose();
    capCtrl.dispose();
    equipCtrl.dispose();
  }
}

class _StatChip extends StatelessWidget {
  const _StatChip(this.label, this.count);

  final String label;
  final int count;

  @override
  Widget build(BuildContext context) {
    return Chip(
      label: Text('$label: $count'),
      backgroundColor: Colors.white,
    );
  }
}

class _ImportExportTab extends StatefulWidget {
  const _ImportExportTab({
    required this.api,
    required this.runAuth,
    required this.academicYears,
    required this.sections,
    required this.isAdmin,
    required this.onCompleted,
    required this.onMessage,
  });

  final PamsApi api;
  final Future<T> Function<T>(Future<T> Function(String token) action) runAuth;
  final List<Map<String, dynamic>> academicYears;
  final List<Map<String, dynamic>> sections;
  final bool isAdmin;
  final Future<void> Function() onCompleted;
  final void Function(String message) onMessage;

  @override
  State<_ImportExportTab> createState() => _ImportExportTabState();
}

class _ImportExportTabState extends State<_ImportExportTab> {
  final _csvCtrl = TextEditingController();
  final _filePathCtrl = TextEditingController();
  String _kind = 'students';
  String? _yearId;
  String? _sectionId;
  ParsedCsv _parsed = const ParsedCsv(headers: [], rows: []);
  String? _codeHeader;
  String? _nameHeader;
  Map<String, dynamic>? _importResult;
  String? _exportedCsv;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _yearId = widget.academicYears.isNotEmpty
        ? widget.academicYears.first['id'] as String
        : null;
    _sectionId = widget.sections.isNotEmpty
        ? widget.sections.first['id'] as String
        : null;
  }

  @override
  void dispose() {
    _csvCtrl.dispose();
    _filePathCtrl.dispose();
    super.dispose();
  }

  void _parseInput() {
    final parsed = CsvHelper.parseWithHeaders(_csvCtrl.text);
    setState(() {
      _parsed = parsed;
      _importResult = null;
      _codeHeader = CsvHelper.guessHeader(
        parsed.headers,
        _kind == 'students'
            ? ['pin', 'studentpin', 'rollno', 'code']
            : ['teachercode', 'code', 'empid', 'staffid'],
      );
      _nameHeader = CsvHelper.guessHeader(
        parsed.headers,
        ['fullname', 'name', 'studentname', 'teachername'],
      );
    });
  }

  Future<void> _loadFromFile() async {
    final path = _filePathCtrl.text.trim();
    if (path.isEmpty) return;
    try {
      final contents = await File(path).readAsString();
      _csvCtrl.text = contents;
      _parseInput();
    } catch (e) {
      widget.onMessage('Could not read file: $e');
    }
  }

  Future<void> _runImport() async {
    if (_parsed.rows.isEmpty || _codeHeader == null || _nameHeader == null) {
      widget.onMessage('Parse CSV rows and select column mappings first.');
      return;
    }
    setState(() => _busy = true);
    try {
      final result = await widget.runAuth((token) {
        if (_kind == 'students') {
          if (_yearId == null || _sectionId == null) {
            throw StateError('Select an academic year and section.');
          }
          final students = _parsed.rows
              .map((row) => {
                    'pin': row[_codeHeader!] ?? '',
                    'fullName': row[_nameHeader!] ?? '',
                  })
              .toList();
          return widget.api.importStudents(
            token,
            academicYearId: _yearId!,
            sectionId: _sectionId!,
            students: students,
          );
        } else {
          final teachers = _parsed.rows
              .map((row) => {
                    'teacherCode': row[_codeHeader!] ?? '',
                    'fullName': row[_nameHeader!] ?? '',
                  })
              .toList();
          return widget.api.importTeachers(token, teachers: teachers);
        }
      });
      if (!mounted) return;
      setState(() => _importResult = result);
      widget.onMessage(
        'Import finished: ${result['imported']} imported, '
        '${result['rejected']} rejected.',
      );
      await widget.onCompleted();
    } catch (e) {
      widget.onMessage(e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _exportCsv(String type) async {
    setState(() => _busy = true);
    try {
      final csv = await widget.runAuth(
        (token) => type == 'students'
            ? widget.api.exportStudentsCsv(token)
            : widget.api.exportTeachersCsv(token),
      );
      if (!mounted) return;
      setState(() => _exportedCsv = csv);
      final outPath = await PdfExportHelper.saveTextFile(
        fileName: 'pams_${type}_export.csv',
        content: csv,
      );
      widget.onMessage('Exported $type CSV to $outPath');
    } catch (e) {
      widget.onMessage(e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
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
                  'Bulk CSV Import',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 8),
                SegmentedButton<String>(
                  segments: [
                    const ButtonSegment(
                      value: 'students',
                      label: Text('Students'),
                    ),
                    if (widget.isAdmin)
                      const ButtonSegment(
                        value: 'teachers',
                        label: Text('Teachers'),
                      ),
                  ],
                  selected: {_kind},
                  onSelectionChanged: (values) => setState(() {
                    _kind = values.first;
                    _parseInput();
                  }),
                ),
                if (_kind == 'students') ...[
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: _yearId,
                    decoration:
                        const InputDecoration(labelText: 'Academic Year'),
                    items: [
                      for (final y in widget.academicYears)
                        DropdownMenuItem(
                          value: y['id'] as String,
                          child: Text(y['name'] as String),
                        ),
                    ],
                    onChanged: (v) => setState(() => _yearId = v),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: _sectionId,
                    decoration: const InputDecoration(labelText: 'Section'),
                    items: [
                      for (final s in widget.sections)
                        DropdownMenuItem(
                          value: s['id'] as String,
                          child:
                              Text('Year ${s['yearOfStudy']} • ${s['name']}'),
                        ),
                    ],
                    onChanged: (v) => setState(() => _sectionId = v),
                  ),
                ],
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _filePathCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Optional CSV file path',
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton.tonal(
                      onPressed: _loadFromFile,
                      child: const Text('Load File'),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _csvCtrl,
                  maxLines: 5,
                  decoration: const InputDecoration(
                    labelText: 'Paste CSV content (with header row)',
                    hintText: 'PIN,Full Name\n26CM001,Asha Rao',
                  ),
                ),
                const SizedBox(height: 8),
                FilledButton.tonal(
                  onPressed: _parseInput,
                  child: const Text('Preview & Map Columns'),
                ),
                if (_parsed.headers.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: _codeHeader,
                    decoration: InputDecoration(
                      labelText: _kind == 'students'
                          ? 'Column for Student PIN'
                          : 'Column for Teacher Code',
                    ),
                    items: [
                      for (final h in _parsed.headers)
                        DropdownMenuItem(value: h, child: Text(h)),
                    ],
                    onChanged: (v) => setState(() => _codeHeader = v),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: _nameHeader,
                    decoration: const InputDecoration(
                      labelText: 'Column for Full Name',
                    ),
                    items: [
                      for (final h in _parsed.headers)
                        DropdownMenuItem(value: h, child: Text(h)),
                    ],
                    onChanged: (v) => setState(() => _nameHeader = v),
                  ),
                  const SizedBox(height: 8),
                  Text(
                      'Previewing ${_parsed.rows.length} rows (first 5 shown):'),
                  for (final row in _parsed.rows.take(5))
                    ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text(row[_nameHeader] ?? ''),
                      subtitle: Text(row[_codeHeader] ?? ''),
                    ),
                  const SizedBox(height: 8),
                  FilledButton(
                    onPressed: _busy ? null : _runImport,
                    child: Text(_busy ? 'Importing…' : 'Run Import'),
                  ),
                ],
                if (_importResult != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    'Imported: ${_importResult!['imported']} • '
                    'Rejected: ${_importResult!['rejected']}',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  for (final item
                      in (_importResult!['results'] as List<dynamic>).take(20))
                    Text(
                      'Row ${item['row']}: ${item['status']} — ${item['message']}',
                    ),
                ],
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
                Text(
                  'CSV Export',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 12,
                  children: [
                    FilledButton.icon(
                      onPressed: _busy ? null : () => _exportCsv('students'),
                      icon: const Icon(Icons.download_outlined),
                      label: const Text('Export Students CSV'),
                    ),
                    FilledButton.icon(
                      onPressed: _busy ? null : () => _exportCsv('teachers'),
                      icon: const Icon(Icons.download_outlined),
                      label: const Text('Export Teachers CSV'),
                    ),
                  ],
                ),
                if (_exportedCsv != null) ...[
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      const Expanded(child: Text('CSV Preview')),
                      TextButton.icon(
                        onPressed: () {
                          Clipboard.setData(ClipboardData(text: _exportedCsv!));
                          widget.onMessage('CSV copied to clipboard.');
                        },
                        icon: const Icon(Icons.copy),
                        label: const Text('Copy'),
                      ),
                    ],
                  ),
                  SelectableText(
                    _exportedCsv!,
                    maxLines: 8,
                    style:
                        const TextStyle(fontFamily: 'monospace', fontSize: 12),
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}
