// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'offline_cache_store.dart';
import 'pams_api.dart';
import 'pdf_export_helper.dart';
import 'session_controller.dart';

class ReportsScreen extends StatefulWidget {
  const ReportsScreen({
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
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 6, vsync: this);
  late final OfflineCacheStore _cache =
      widget.cacheStore ?? OfflineCacheStore();

  bool _loading = true;
  bool _showingCached = false;
  String? _error;
  String? _notice;

  List<Map<String, dynamic>> _branches = [];
  List<Map<String, dynamic>> _sections = [];
  List<Map<String, dynamic>> _assignments = [];
  List<Map<String, dynamic>> _students = [];
  List<Map<String, dynamic>> _academicYears = [];
  List<Map<String, dynamic>> _semesters = [];
  List<Map<String, dynamic>> _workload = [];

  Map<String, dynamic>? _attendanceReport;
  Map<String, dynamic>? _subjectMarksReport;
  Map<String, dynamic>? _studentAttendanceReport;
  Map<String, dynamic>? _studentMarksReport;
  Map<String, dynamic>? _coAttainmentReport;
  Map<String, dynamic>? _semesterReport;

  String? _selectedBranchId;
  String? _selectedSectionId;
  String? _selectedAssignmentId;
  String? _selectedStudentId;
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

        final allAssignments = await widget.api.assignments(token);
        final sectionAssignments = sectionId != null
            ? allAssignments
                .where((a) =>
                    (a['section'] as Map<String, dynamic>?)?['id'] == sectionId)
                .toList()
            : allAssignments;
        final assignmentId = _selectedAssignmentId != null &&
                sectionAssignments.any((a) => a['id'] == _selectedAssignmentId)
            ? _selectedAssignmentId
            : (sectionAssignments.isNotEmpty
                ? sectionAssignments.first['id'] as String
                : null);

        final students = sectionId != null
            ? await widget.api.students(token, sectionId)
            : <Map<String, dynamic>>[];
        final studentId = _selectedStudentId != null &&
                students.any((s) => s['id'] == _selectedStudentId)
            ? _selectedStudentId
            : (students.isNotEmpty ? students.first['id'] as String : null);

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
        final subjectMarks = assignmentId != null
            ? await widget.api.subjectMarksReport(token, assignmentId)
            : null;
        final studentAtt = studentId != null
            ? await widget.api.studentAttendanceHistory(token, studentId)
            : null;
        final studentMarks = studentId != null
            ? await widget.api.studentMarksReport(token, studentId)
            : null;
        final coAttainment = assignmentId != null
            ? await widget.api.coAttainmentReport(token, assignmentId)
            : null;
        final semester = semId != null
            ? await widget.api.semesterSummaryReport(token, semId)
            : null;

        if (!mounted) return;
        final userId = widget.user['id'] as String? ?? '';
        if (userId.isNotEmpty) {
          await _cache.put(
            userId: userId,
            key: 'reports_snapshot',
            payload: {
              'branches': branches,
              'selectedBranchId': branchId,
              'sections': sections,
              'selectedSectionId': sectionId,
              'assignments': sectionAssignments,
              'selectedAssignmentId': assignmentId,
              'students': students,
              'selectedStudentId': studentId,
              'academicYears': years,
              'selectedYearId': yearId,
              'semesters': semesters,
              'selectedSemesterId': semId,
              'workload': workload['teachers'] ?? const [],
              'attendanceReport': attendance,
              'subjectMarksReport': subjectMarks,
              'studentAttendanceReport': studentAtt,
              'studentMarksReport': studentMarks,
              'coAttainmentReport': coAttainment,
              'semesterReport': semester,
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
          _assignments = sectionAssignments;
          _selectedAssignmentId = assignmentId;
          _students = students;
          _selectedStudentId = studentId;
          _academicYears = years;
          _selectedYearId = yearId;
          _semesters = semesters;
          _selectedSemesterId = semId;
          _workload = (workload['teachers'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _attendanceReport = attendance;
          _subjectMarksReport = subjectMarks;
          _studentAttendanceReport = studentAtt;
          _studentMarksReport = studentMarks;
          _coAttainmentReport = coAttainment;
          _semesterReport = semester;
        });
      });
    } catch (e) {
      final userId = widget.user['id'] as String? ?? '';
      final cached = userId.isNotEmpty
          ? await _cache.get(userId, 'reports_snapshot')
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
          _assignments = (data['assignments'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _selectedAssignmentId = data['selectedAssignmentId'] as String?;
          _students = (data['students'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _selectedStudentId = data['selectedStudentId'] as String?;
          _academicYears = (data['academicYears'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _selectedYearId = data['selectedYearId'] as String?;
          _semesters = (data['semesters'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _selectedSemesterId = data['selectedSemesterId'] as String?;
          _workload = (data['workload'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          _attendanceReport = data['attendanceReport'] == null
              ? null
              : Map<String, dynamic>.from(data['attendanceReport'] as Map);
          _subjectMarksReport = data['subjectMarksReport'] == null
              ? null
              : Map<String, dynamic>.from(data['subjectMarksReport'] as Map);
          _studentAttendanceReport = data['studentAttendanceReport'] == null
              ? null
              : Map<String, dynamic>.from(
                  data['studentAttendanceReport'] as Map);
          _studentMarksReport = data['studentMarksReport'] == null
              ? null
              : Map<String, dynamic>.from(data['studentMarksReport'] as Map);
          _coAttainmentReport = data['coAttainmentReport'] == null
              ? null
              : Map<String, dynamic>.from(data['coAttainmentReport'] as Map);
          _semesterReport = data['semesterReport'] == null
              ? null
              : Map<String, dynamic>.from(data['semesterReport'] as Map);
          _notice =
              'Offline mode: showing cached reports (${cached['updatedAt']}).';
        });
      } else if (mounted) {
        setState(() => _error = e.toString());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _exportCsv(String name, String csv) async {
    final outPath = await PdfExportHelper.saveTextFile(
      fileName: 'pams_$name.csv',
      content: csv,
    );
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
          isScrollable: true,
          tabs: const [
            Tab(text: 'Attendance'),
            Tab(text: 'Marks'),
            Tab(text: 'Student Detail'),
            Tab(text: 'CO Attainment'),
            Tab(text: 'Workload'),
            Tab(text: 'Semester'),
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
                      'Offline mode: displaying locally cached reports.',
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
                      _buildAttendanceTab(),
                      _buildMarksTab(),
                      _buildStudentDetailTab(),
                      _buildCoAttainmentTab(),
                      _buildWorkloadTab(),
                      _buildSemesterTab(),
                    ],
                  ),
                ),
              ],
            ),
    );
  }

  Widget _buildBranchSectionPickers({List<Widget> extra = const []}) {
    return Wrap(
      spacing: 12,
      runSpacing: 8,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        SizedBox(
          width: 220,
          child: DropdownButtonFormField<String>(
            key: ValueKey('reports_branch_$_selectedBranchId'),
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
              _selectedAssignmentId = null;
              _selectedStudentId = null;
              await _loadAll();
            },
          ),
        ),
        SizedBox(
          width: 220,
          child: DropdownButtonFormField<String>(
            key: ValueKey('reports_section_$_selectedSectionId'),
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
              _selectedAssignmentId = null;
              _selectedStudentId = null;
              await _loadAll();
            },
          ),
        ),
        ...extra,
      ],
    );
  }

  Widget _buildAttendanceTab() {
    final report = _attendanceReport;
    final students = (report?['students'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _buildBranchSectionPickers(
          extra: [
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

  Widget _buildMarksTab() {
    final report = _subjectMarksReport;
    final assessments = (report?['assessments'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final students = (report?['students'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _buildBranchSectionPickers(
          extra: [
            SizedBox(
              width: 260,
              child: DropdownButtonFormField<String>(
                key: ValueKey('reports_assignment_$_selectedAssignmentId'),
                initialValue: _selectedAssignmentId,
                isExpanded: true,
                decoration:
                    const InputDecoration(labelText: 'Subject Assignment'),
                items: [
                  for (final a in _assignments)
                    DropdownMenuItem(
                      value: a['id'] as String,
                      child: Text(
                        '${(a['subject'] as Map<String, dynamic>?)?['code'] ?? ''} — '
                        '${(a['subject'] as Map<String, dynamic>?)?['name'] ?? ''}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: (v) async {
                  _selectedAssignmentId = v;
                  await _loadAll();
                },
              ),
            ),
            if (report != null) ...[
              OutlinedButton.icon(
                onPressed: () {
                  final lines = [
                    'PIN,Full Name,Obtained,Maximum,Percentage,Missing',
                    for (final s in students)
                      '${s['pin']},${s['fullName']},${s['totalObtained']},${s['totalMaximum']},${s['percentage']},${s['missingCount']}',
                  ];
                  _exportCsv('subject_marks_report', lines.join('\r\n'));
                },
                icon: const Icon(Icons.download_outlined),
                label: const Text('Export CSV'),
              ),
              OutlinedButton.icon(
                onPressed: () => _exportPdf(
                  fileName: 'pams_subject_marks_report.pdf',
                  title: 'PAMS Subject-wise Marks Report',
                  subtitle:
                      'Assessments: ${assessments.length} | Students: ${students.length}',
                  lines: [
                    for (final a in assessments)
                      'Assessment: ${a['title']} (${a['category']}) | Max: ${a['maxMarks']} | Avg: ${a['averageMarks']} | Missing: ${a['missingCount']} | ${a['status']}',
                    '',
                    for (final s in students)
                      '${s['pin']} | ${s['fullName']} | ${s['totalObtained']}/${s['totalMaximum']} (${s['percentage']}%) | Missing: ${s['missingCount']}',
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
              child:
                  Text('Select a subject assignment to view marks analytics.'),
            ),
          )
        else ...[
          if (assessments.isNotEmpty) ...[
            Text(
              'Assessments (${assessments.length})',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 6),
            for (final a in assessments)
              Card(
                child: ListTile(
                  title: Text('${a['title']} (${a['category']})'),
                  subtitle: Text(
                    'Max: ${a['maxMarks']} • Avg: ${a['averageMarks']} • '
                    'Entered: ${a['enteredCount']} • Missing: ${a['missingCount']}',
                  ),
                  trailing: Chip(label: Text('${a['status']}')),
                ),
              ),
            const SizedBox(height: 12),
          ],
          Text(
            'Student Totals (${students.length})',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 6),
          for (final s in students)
            Card(
              child: ListTile(
                title: Text('${s['pin']} — ${s['fullName']}'),
                subtitle: Text(
                  'Obtained: ${s['totalObtained']}/${s['totalMaximum']} • Missing: ${s['missingCount']}',
                ),
                trailing: Chip(label: Text('${s['percentage']}%')),
              ),
            ),
        ],
      ],
    );
  }

  Widget _buildStudentDetailTab() {
    final att = _studentAttendanceReport;
    final marks = _studentMarksReport;
    final attSubjects = (att?['subjects'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final markEntries = (marks?['entries'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final studentName = (att?['student'] as Map<String, dynamic>?)?['fullName']
            as String? ??
        (marks?['student'] as Map<String, dynamic>?)?['fullName'] as String? ??
        'Student';
    final studentPin =
        (att?['student'] as Map<String, dynamic>?)?['pin'] as String? ?? '';

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _buildBranchSectionPickers(
          extra: [
            SizedBox(
              width: 260,
              child: DropdownButtonFormField<String>(
                key: ValueKey('reports_student_$_selectedStudentId'),
                initialValue: _selectedStudentId,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Student'),
                items: [
                  for (final s in _students)
                    DropdownMenuItem(
                      value: s['id'] as String,
                      child: Text(
                        '${s['pin']} — ${s['fullName']}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: (v) async {
                  _selectedStudentId = v;
                  await _loadAll();
                },
              ),
            ),
            if (att != null || marks != null) ...[
              OutlinedButton.icon(
                onPressed: () {
                  final lines = <String>[
                    'Type,Subject Code,Subject Name,Metric,Value',
                    for (final s in attSubjects)
                      'Attendance,${s['code']},${s['name']},${s['present']}/${s['conducted']},${s['attendancePercentage']}%',
                    for (final m in markEntries)
                      'Marks,${m['subjectCode']},${m['subjectName']},${m['title']},${m['marks']}/${m['maxMarks']}',
                  ];
                  _exportCsv('student_academic_report', lines.join('\r\n'));
                },
                icon: const Icon(Icons.download_outlined),
                label: const Text('Export CSV'),
              ),
              OutlinedButton.icon(
                onPressed: () => _exportPdf(
                  fileName: 'pams_student_academic_report.pdf',
                  title: 'PAMS Student Academic Report',
                  subtitle: '$studentPin $studentName',
                  lines: [
                    if (att != null)
                      'Overall Attendance: ${att['totalPresent']}/${att['totalConducted']} (${att['overallPercentage']}%)',
                    '',
                    'Subject-wise Attendance:',
                    for (final s in attSubjects)
                      '${s['code']} ${s['name']} | ${s['present']}/${s['conducted']} | ${s['attendancePercentage']}%',
                    '',
                    'Assessment Marks:',
                    for (final m in markEntries)
                      '${m['subjectCode']} | ${m['title']} (${m['category']}) | ${m['marks']}/${m['maxMarks']} | ${m['status']}',
                  ],
                ),
                icon: const Icon(Icons.picture_as_pdf_outlined),
                label: const Text('Export PDF'),
              ),
            ],
          ],
        ),
        const SizedBox(height: 12),
        if (att == null && marks == null)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('Select a student to view academic detail report.'),
            ),
          )
        else ...[
          if (att != null) ...[
            Card(
              child: ListTile(
                title: Text('$studentPin — $studentName'),
                subtitle: Text(
                  'Attendance: ${att['totalPresent']}/${att['totalConducted']} sessions '
                  '(${att['overallPercentage']}%)',
                ),
                trailing: Chip(
                  backgroundColor: att['isShortage'] == true
                      ? const Color(0xFFFEE2E2)
                      : const Color(0xFFDCFCE7),
                  label: Text(att['isShortage'] == true ? 'SHORTAGE' : 'OK'),
                ),
              ),
            ),
            const SizedBox(height: 8),
            for (final s in attSubjects)
              Card(
                child: ListTile(
                  title: Text('${s['code']} — ${s['name']}'),
                  subtitle: Text('${s['present']}/${s['conducted']} sessions'),
                  trailing: Text('${s['attendancePercentage']}%'),
                ),
              ),
          ],
          const SizedBox(height: 12),
          Text(
            'Marks Entries (${markEntries.length})',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 6),
          for (final m in markEntries)
            Card(
              child: ListTile(
                title: Text('${m['subjectCode']} — ${m['title']}'),
                subtitle: Text('${m['category']} • ${m['status']}'),
                trailing: Chip(label: Text('${m['marks']} / ${m['maxMarks']}')),
              ),
            ),
        ],
      ],
    );
  }

  Widget _buildCoAttainmentTab() {
    final report = _coAttainmentReport;
    final outcomes = (report?['outcomes'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _buildBranchSectionPickers(
          extra: [
            SizedBox(
              width: 260,
              child: DropdownButtonFormField<String>(
                key: ValueKey('reports_co_assignment_$_selectedAssignmentId'),
                initialValue: _selectedAssignmentId,
                isExpanded: true,
                decoration:
                    const InputDecoration(labelText: 'Subject Assignment'),
                items: [
                  for (final a in _assignments)
                    DropdownMenuItem(
                      value: a['id'] as String,
                      child: Text(
                        '${(a['subject'] as Map<String, dynamic>?)?['code'] ?? ''} — '
                        '${(a['subject'] as Map<String, dynamic>?)?['name'] ?? ''}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: (v) async {
                  _selectedAssignmentId = v;
                  await _loadAll();
                },
              ),
            ),
            if (report != null && outcomes.isNotEmpty) ...[
              OutlinedButton.icon(
                onPressed: () {
                  final lines = [
                    'CO Code,Description,Questions,Entries,Obtained,Max Marks,Attainment %',
                    for (final o in outcomes)
                      '${o['code']},"${(o['description'] ?? '').toString().replaceAll('"', '""')}",${o['questionCount']},${o['entryCount']},${o['obtainedTotal']},${o['maxMarksTotal']},${o['attainmentPercentage']}',
                  ];
                  _exportCsv('co_attainment_report', lines.join('\r\n'));
                },
                icon: const Icon(Icons.download_outlined),
                label: const Text('Export CSV'),
              ),
              OutlinedButton.icon(
                onPressed: () => _exportPdf(
                  fileName: 'pams_co_attainment_report.pdf',
                  title: 'PAMS Course Outcome (CO) Attainment Report',
                  lines: [
                    for (final o in outcomes)
                      '${o['code']} | ${o['description']} | ${o['obtainedTotal']}/${o['maxMarksTotal']} (${o['attainmentPercentage']}%)',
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
              child: Text('Select a subject assignment to view CO attainment.'),
            ),
          )
        else if (outcomes.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text(
                'No question-wise marks mapped to Course Outcomes yet for this subject.',
              ),
            ),
          )
        else
          for (final o in outcomes)
            Card(
              child: ListTile(
                title: Text('${o['code']} — ${o['description']}'),
                subtitle: Text(
                  'Questions: ${o['questionCount']} • Entries: ${o['entryCount']} • '
                  'Score: ${o['obtainedTotal']}/${o['maxMarksTotal']}',
                ),
                trailing: Chip(
                  label: Text('${o['attainmentPercentage']}%'),
                ),
              ),
            ),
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
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            SizedBox(
              width: 220,
              child: DropdownButtonFormField<String>(
                key: ValueKey('reports_year_$_selectedYearId'),
                initialValue: _selectedYearId,
                isExpanded: true,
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
                key: ValueKey('reports_semester_$_selectedSemesterId'),
                initialValue: _selectedSemesterId,
                isExpanded: true,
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
            OutlinedButton.icon(
              onPressed: () {
                final lines = [
                  'Branch,Year,Section,Students,Assignments',
                  for (final s in sections)
                    '${s['branchCode']},${s['yearOfStudy']},${s['sectionName']},${s['studentCount']},${s['assignmentCount']}',
                ];
                _exportCsv('semester_summary', lines.join('\r\n'));
              },
              icon: const Icon(Icons.download_outlined),
              label: const Text('Export CSV'),
            ),
            OutlinedButton.icon(
              onPressed: () => _exportPdf(
                fileName: 'pams_semester_summary.pdf',
                title: 'PAMS Semester Summary Report',
                lines: [
                  for (final s in sections)
                    '${s['branchCode']} | Year ${s['yearOfStudy']} | Section ${s['sectionName']} | Students: ${s['studentCount']} | Assignments: ${s['assignmentCount']}',
                ],
              ),
              icon: const Icon(Icons.picture_as_pdf_outlined),
              label: const Text('Export PDF'),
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
