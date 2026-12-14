// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import 'offline_cache_store.dart';
import 'pams_api.dart';
import 'session_controller.dart';

class AttendanceAnalyticsScreen extends StatefulWidget {
  const AttendanceAnalyticsScreen({
    super.key,
    required this.api,
    required this.sessionController,
    required this.assignmentId,
    required this.subjectLabel,
    this.cacheStore,
  });

  final PamsApi api;
  final SessionController sessionController;
  final String assignmentId;
  final String subjectLabel;
  final OfflineCacheStore? cacheStore;

  @override
  State<AttendanceAnalyticsScreen> createState() =>
      _AttendanceAnalyticsScreenState();
}

class _AttendanceAnalyticsScreenState extends State<AttendanceAnalyticsScreen> {
  late final OfflineCacheStore _cache =
      widget.cacheStore ?? OfflineCacheStore();
  bool _loading = true;
  bool _showingCached = false;
  String? _error;
  Map<String, dynamic>? _report;
  bool _shortageOnly = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _cache.close();
    super.dispose();
  }

  String get _cacheUserId =>
      widget.sessionController.user?['id'] as String? ?? 'anon';

  Future<void> _load() async {
    final userId = _cacheUserId;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final report = await widget.sessionController.runAuthenticated(
        (token) => widget.api.subjectAttendanceSummary(
          token,
          widget.assignmentId,
        ),
      );
      await _cache.put(
        userId: userId,
        key: 'attendance_summary_${widget.assignmentId}',
        payload: report,
      );
      if (!mounted) return;
      setState(() {
        _showingCached = false;
        _report = report;
      });
    } catch (e) {
      final cached = await _cache.get(
        userId,
        'attendance_summary_${widget.assignmentId}',
      );
      if (cached != null && mounted) {
        setState(() {
          _showingCached = true;
          _report = Map<String, dynamic>.from(cached['payload'] as Map);
        });
      } else if (mounted) {
        setState(() => _error = e.toString());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openStudentHistory(String studentId, String name) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        maxChildSize: 0.95,
        builder: (ctx, scrollController) => _StudentAttendanceSheet(
          api: widget.api,
          sessionController: widget.sessionController,
          studentId: studentId,
          studentName: name,
          scrollController: scrollController,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final report = _report;
    final monthly = (report?['monthly'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final allStudents = (report?['students'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final students = _shortageOnly
        ? allStudents.where((s) => s['isShortage'] == true).toList()
        : allStudents;

    return Scaffold(
      appBar: AppBar(
        title: Text('Attendance Summary • ${widget.subjectLabel}'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: _loading ? null : _load,
            icon: const Icon(Icons.refresh),
          ),
        ],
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
                          onPressed: _load,
                          child: const Text('Retry'),
                        ),
                      ],
                    ),
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    if (_showingCached)
                      Container(
                        width: double.infinity,
                        margin: const EdgeInsets.only(bottom: 12),
                        color: const Color(0xFFFEF3C7),
                        padding: const EdgeInsets.all(8),
                        child: const Text(
                          'Offline mode: displaying locally cached attendance summary.',
                          style: TextStyle(color: Color(0xFF92400E)),
                        ),
                      ),
                    Wrap(
                      spacing: 12,
                      runSpacing: 8,
                      children: [
                        Chip(
                          label: Text(
                            'Sessions: ${report?['totalSessions'] ?? 0}',
                          ),
                        ),
                        Chip(
                          label: Text(
                            'Threshold: ${report?['threshold'] ?? 75}%',
                          ),
                        ),
                        Chip(
                          backgroundColor:
                              (report?['shortageCount'] as int? ?? 0) > 0
                                  ? const Color(0xFFFEE2E2)
                                  : const Color(0xFFDCFCE7),
                          label: Text(
                            'Shortage Students: ${report?['shortageCount'] ?? 0}',
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    if (monthly.isNotEmpty) ...[
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Monthly Breakdown',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              const SizedBox(height: 8),
                              for (final m in monthly)
                                ListTile(
                                  dense: true,
                                  contentPadding: EdgeInsets.zero,
                                  title: Text(m['month'] as String? ?? ''),
                                  subtitle: Text(
                                    '${m['sessions']} sessions conducted',
                                  ),
                                  trailing: Text(
                                    '${m['attendancePercentage']}%',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                    ],
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'Student Attendance (${students.length})',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                        ),
                        FilterChip(
                          label: const Text('Shortage only'),
                          selected: _shortageOnly,
                          onSelected: (value) =>
                              setState(() => _shortageOnly = value),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    if (students.isEmpty)
                      const Card(
                        child: Padding(
                          padding: EdgeInsets.all(16),
                          child: Text('No students match the current filter.'),
                        ),
                      )
                    else
                      for (final s in students)
                        Card(
                          child: ListTile(
                            title: Text('${s['pin']} — ${s['fullName']}'),
                            subtitle: Text(
                              'Present ${s['presentSessions']} / '
                              '${s['conductedSessions']} '
                              '(Absent ${s['absentSessions']})',
                            ),
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Chip(
                                  backgroundColor: s['isShortage'] == true
                                      ? const Color(0xFFFEE2E2)
                                      : const Color(0xFFDCFCE7),
                                  label: Text('${s['attendancePercentage']}%'),
                                ),
                                const Icon(Icons.chevron_right),
                              ],
                            ),
                            onTap: () => _openStudentHistory(
                              s['studentId'] as String,
                              s['fullName'] as String,
                            ),
                          ),
                        ),
                  ],
                ),
    );
  }
}

class _StudentAttendanceSheet extends StatefulWidget {
  const _StudentAttendanceSheet({
    required this.api,
    required this.sessionController,
    required this.studentId,
    required this.studentName,
    required this.scrollController,
  });

  final PamsApi api;
  final SessionController sessionController;
  final String studentId;
  final String studentName;
  final ScrollController scrollController;

  @override
  State<_StudentAttendanceSheet> createState() =>
      _StudentAttendanceSheetState();
}

class _StudentAttendanceSheetState extends State<_StudentAttendanceSheet> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _history;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await widget.sessionController.runAuthenticated(
        (token) => widget.api.studentAttendanceHistory(token, widget.studentId),
      );
      if (mounted) setState(() => _history = data);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(_error!, style: const TextStyle(color: Colors.red)),
        ),
      );
    }
    final h = _history ?? const <String, dynamic>{};
    final subjects = (h['subjects'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final recent = (h['recentRecords'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();

    return ListView(
      controller: widget.scrollController,
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          widget.studentName,
          style: Theme.of(context).textTheme.titleLarge,
        ),
        const SizedBox(height: 6),
        Text(
          'Overall: ${h['overallPercentage'] ?? 0}% '
          '(${h['totalPresent'] ?? 0}/${h['totalConducted'] ?? 0}) • '
          'Threshold: ${h['threshold'] ?? 75}%',
        ),
        const Divider(height: 24),
        Text(
          'Subject-wise Breakdown',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 8),
        for (final sub in subjects)
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('${sub['code']} — ${sub['name']}'),
            subtitle: Text('${sub['present']}/${sub['conducted']} present'),
            trailing: Chip(
              backgroundColor: sub['isShortage'] == true
                  ? const Color(0xFFFEE2E2)
                  : const Color(0xFFDCFCE7),
              label: Text('${sub['attendancePercentage']}%'),
            ),
          ),
        const Divider(height: 24),
        Text(
          'Recent Sessions',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 8),
        for (final r in recent)
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            title: Text(
              '${r['subjectCode']} • ${(r['attendanceDate'] as String).split('T').first}',
            ),
            trailing: Text(
              r['status'] as String,
              style: TextStyle(
                fontWeight: FontWeight.bold,
                color: r['status'] == 'PRESENT' ? Colors.green : Colors.red,
              ),
            ),
          ),
      ],
    );
  }
}
