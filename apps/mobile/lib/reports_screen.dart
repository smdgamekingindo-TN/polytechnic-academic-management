import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:path/path.dart' as p;

import 'pams_api.dart';
import 'pdf_export_helper.dart';
import 'session_controller.dart';

class ReportsScreen extends StatefulWidget {
  const ReportsScreen({
    super.key,
    required this.api,
    required this.sessionController,
    required this.user,
  });

  final PamsApi api;
  final SessionController sessionController;
  final Map<String, dynamic> user;

  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 3, vsync: this);

  bool _loading = true;
  String? _error;
  String? _notice;

  List<Map<String, dynamic>> _branches = [];
  List<Map<String, dynamic>> _sections = [];
  List<Map<String, dynamic>> _academicYears = [];
  List<Map<String, dynamic>> _semesters = [];
  List<Map<String, dynamic>> _workload = [];

  Map<String, dynamic>? _attendanceReport;
  Map<String, dynamic>? _semesterReport;

  String? _selectedBranchId;
  String? _selectedSectionId;
  String? _selectedYearId;
  String? _selectedSemesterId;

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  @override
  void dispose() {
    _tabs.dispose();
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
        final branches = await widget.api.listBranches(token);
        final branchId = _selectedBranchId != null &&
                branches.any((b) => b['id'] == _selectedBranchId)
            ? _selectedBranchId
            : (branches.isNotEmpty ? branches.first['id'] as String : null);
        final sections = branchId != null
            ? await widget.api.listSections(token, branchId)
            : <Map<String, dynamic>>[];
        final sectionId = _selectedSectionId != null &&
                sections.any((s) => s['id'] == _selectedSectionId)
            ? _selectedSectionId
            : (sections.isNotEmpty ? sections.first['id'] as String : null);

        final years = await widget.api.listAcademicYears(token);
        final yearId = _selectedYearId != null &&
                years.any((y) => y['id'] == _selectedYearId)
            ? _selectedYearId
            : (years.isNotEmpty ? years.first['id'] as String : null);
        final semesters = yearId != null
            ? await widget.api.listSemesters(token, yearId)
            : <Map<String, dynamic>>[];
        final semId = _selectedSemesterId != null &&
                semesters.any((s) => s['id'] == _selectedSemesterId)
            ? _selectedSemesterId
            : (semesters.isNotEmpty ? semesters.first['id'] as String : null);

        final workload = await widget.api.facultyWorkloadReport(token);
        final attendance = sectionId != null
            ? await widget.api.sectionAttendanceSummary(token, sectionId)
            : null;
        final semester = semId != null
            ? await widget.api.semesterSummaryReport(token, semId)
            : null;

        if (!mounted) return;
        setState(() {
          _branches = branches;
          _selectedBranchId = branchId;
          _sections = sections;
          _selectedSectionId = sectionId;
          _academicYears = years;
          _selectedYearId = yearId;
          _semesters = semesters;
          _selectedSemesterId = semId;
          _workload = (workload['teachers'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _attendanceReport = attendance;
          _semesterReport = semester;
        });
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _exportCsv(String name, String csv) async {
    final outPath = p.join(Directory.systemTemp.path, 'pams_$name.csv');
    await File(outPath).writeAsString(csv);
    await Clipboard.setData(ClipboardData(text: csv));
    if (mounted) {
      setState(() => _notice = 'Exported report to $outPath (and copied).');
    }
  }

  Future<void> _exportPdf({
    required String fileName,
    required String title,
    String? subtitle,
    required List<String> lines,
  }) async {
    final outPath = await PdfExportHelper.savePdf(
      fileName: fileName,
      title: title,
      subtitle: subtitle,
      lines: lines.isEmpty ? ['No records found.'] : lines,
    );
    if (mounted) {
      setState(() => _notice = 'Exported PDF report to $outPath');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Reports & Analytics'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: _loading ? null : _loadAll,
            icon: const Icon(Icons.refresh),
          ),
        ],
        bottom: TabBar(
          controller: _tabs,
          tabs: const [
            Tab(text: 'Attendance Report'),
            Tab(text: 'Faculty Workload'),
            Tab(text: 'Semester Summary'),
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
                      _buildAttendanceTab(),
                      _buildWorkloadTab(),
                      _buildSemesterTab(),
                    ],
                  ),
                ),
              ],
            ),
    );
  }

  Widget _buildAttendanceTab() {
    final report = _attendanceReport;
    final students = (report?['students'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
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
                initialValue: _selectedBranchId,
                decoration: const InputDecoration(labelText: 'Branch'),
                items: [
                  for (final b in _branches)
                    DropdownMenuItem(
                      value: b['id'] as String,
                      child: Text('${b['code']} — ${b['name']}'),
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
                initialValue: _selectedSectionId,
                decoration: const InputDecoration(labelText: 'Section'),
                items: [
                  for (final s in _sections)
                    DropdownMenuItem(
                      value: s['id'] as String,
                      child: Text('Year ${s['yearOfStudy']} • ${s['name']}'),
                    ),
                ],
                onChanged: (v) async {
                  _selectedSectionId = v;
                  await _loadAll();
                },
              ),
            ),
            if (report != null) ...[
              OutlinedButton.icon(
                onPressed: () {
                  final lines = [
                    'PIN,Full Name,Conducted,Present,Absent,Percentage,Shortage',
                    for (final s in students)
                      '${s['pin']},${s['fullName']},${s['conductedSessions']},${s['presentSessions']},${s['absentSessions']},${s['attendancePercentage']},${s['isShortage']}',
                  ];
                  _exportCsv('attendance_report', lines.join('\r\n'));
                },
                icon: const Icon(Icons.download_outlined),
                label: const Text('Export CSV'),
              ),
              OutlinedButton.icon(
                onPressed: () => _exportPdf(
                  fileName: 'pams_attendance_report.pdf',
                  title: 'PAMS Section Attendance Report',
                  subtitle:
                      'Sessions: ${report['totalSessions']} | Threshold: ${report['threshold']}% | Shortage: ${report['shortageCount']}',
                  lines: [
                    for (final s in students)
                      '${s['pin']} | ${s['fullName']} | ${s['presentSessions']}/${s['conductedSessions']} | ${s['attendancePercentage']}%${s['isShortage'] == true ? ' [SHORTAGE]' : ''}',
                  ],
                ),
                icon: const Icon(Icons.picture_as_pdf_outlined),
                label: const Text('Export PDF'),
              ),
            ],
          ],
        ),
        const SizedBox(height: 12),
        if (report == null)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('Select a section to view attendance report.'),
            ),
          )
        else ...[
          Text(
            'Sessions: ${report['totalSessions']} • Students: ${report['totalStudents']} • '
            'Shortage (<${report['threshold']}%): ${report['shortageCount']}',
            style: const TextStyle(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          for (final s in students)
            Card(
              child: ListTile(
                title: Text('${s['pin']} — ${s['fullName']}'),
                subtitle: Text(
                  '${s['presentSessions']}/${s['conductedSessions']} sessions',
                ),
                trailing: Chip(
                  backgroundColor: s['isShortage'] == true
                      ? const Color(0xFFFEE2E2)
                      : const Color(0xFFDCFCE7),
                  label: Text('${s['attendancePercentage']}%'),
                ),
              ),
            ),
        ],
      ],
    );
  }

  Widget _buildWorkloadTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'Faculty Weekly Workload (${_workload.length})',
                style: Theme.of(context).textTheme.titleMedium,
              ),
            ),
            OutlinedButton.icon(
              onPressed: () {
                final lines = [
                  'Teacher Code,Full Name,Assignments,Theory Periods,Practical Periods,Total Periods',
                  for (final t in _workload)
                    '${t['teacherCode']},${t['fullName']},${t['assignmentCount']},${t['theoryPeriodsPerWeek']},${t['practicalPeriodsPerWeek']},${t['totalPeriodsPerWeek']}',
                ];
                _exportCsv('faculty_workload', lines.join('\r\n'));
              },
              icon: const Icon(Icons.download_outlined),
              label: const Text('Export CSV'),
            ),
            const SizedBox(width: 8),
            OutlinedButton.icon(
              onPressed: () => _exportPdf(
                fileName: 'pams_faculty_workload.pdf',
                title: 'PAMS Faculty Weekly Workload Report',
                lines: [
                  for (final t in _workload)
                    '${t['teacherCode']} | ${t['fullName']} | Assignments: ${t['assignmentCount']} | Theory: ${t['theoryPeriodsPerWeek']} | Practical: ${t['practicalPeriodsPerWeek']} | Total: ${t['totalPeriodsPerWeek']} hrs/wk',
                ],
              ),
              icon: const Icon(Icons.picture_as_pdf_outlined),
              label: const Text('Export PDF'),
            ),
          ],
        ),
        const SizedBox(height: 12),
        for (final t in _workload)
          Card(
            child: ListTile(
              title: Text('${t['teacherCode']} — ${t['fullName']}'),
              subtitle: Text(
                'Assignments: ${t['assignmentCount']} • '
                'Theory: ${t['theoryPeriodsPerWeek']} • '
                'Practical: ${t['practicalPeriodsPerWeek']}',
              ),
              trailing: Chip(
                label: Text('${t['totalPeriodsPerWeek']} hrs/wk'),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildSemesterTab() {
    final sections =
        (_semesterReport?['sections'] as List<dynamic>? ?? const [])
            .cast<Map<String, dynamic>>();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Wrap(
          spacing: 12,
          runSpacing: 8,
          children: [
            SizedBox(
              width: 220,
              child: DropdownButtonFormField<String>(
                initialValue: _selectedYearId,
                decoration: const InputDecoration(labelText: 'Academic Year'),
                items: [
                  for (final y in _academicYears)
                    DropdownMenuItem(
                      value: y['id'] as String,
                      child: Text(y['name'] as String),
                    ),
                ],
                onChanged: (v) async {
                  _selectedYearId = v;
                  _selectedSemesterId = null;
                  await _loadAll();
                },
              ),
            ),
            SizedBox(
              width: 220,
              child: DropdownButtonFormField<String>(
                initialValue: _selectedSemesterId,
                decoration: const InputDecoration(labelText: 'Semester'),
                items: [
                  for (final s in _semesters)
                    DropdownMenuItem(
                      value: s['id'] as String,
                      child: Text('Semester ${s['number']}'),
                    ),
                ],
                onChanged: (v) async {
                  _selectedSemesterId = v;
                  await _loadAll();
                },
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        for (final s in sections)
          Card(
            child: ListTile(
              title: Text(
                '${s['branchCode']} • Year ${s['yearOfStudy']} • Section ${s['sectionName']}',
              ),
              subtitle: Text(
                'Students: ${s['studentCount']} • Subject Assignments: ${s['assignmentCount']}',
              ),
            ),
          ),
      ],
    );
  }
}
