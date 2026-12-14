import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:path/path.dart' as p;

import 'offline_cache_store.dart';
import 'pams_api.dart';
import 'pdf_export_helper.dart';
import 'session_controller.dart';

class QuestionPapersScreen extends StatefulWidget {
  const QuestionPapersScreen({
    super.key,
    required this.api,
    required this.sessionController,
    required this.user,
  });

  final PamsApi api;
  final SessionController sessionController;
  final Map<String, dynamic> user;

  @override
  State<QuestionPapersScreen> createState() => _QuestionPapersScreenState();
}

class _QuestionPapersScreenState extends State<QuestionPapersScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 4, vsync: this);
  final _cache = OfflineCacheStore();

  bool _loading = true;
  bool _busy = false;
  String? _error;
  String? _notice;

  List<Map<String, dynamic>> _curriculums = [];
  List<Map<String, dynamic>> _subjects = [];
  List<Map<String, dynamic>> _units = [];
  List<Map<String, dynamic>> _courseOutcomes = [];
  List<Map<String, dynamic>> _questionBank = [];
  List<Map<String, dynamic>> _patterns = [];
  List<Map<String, dynamic>> _papers = [];

  String? _selectedCurriculumId;
  String? _selectedSubjectId;
  final Set<String> _selectedUnitIds = {};
  final Set<String> _selectedTopicIds = {};

  String get _role =>
      (widget.user['role'] as String? ?? 'TEACHER').toUpperCase();
  bool get _isAdmin => _role == 'ADMIN';
  bool get _isManager => _role == 'ADMIN' || _role == 'HOD';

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
        final curriculums = await widget.api.listCurriculums(token);
        final curriculumId = _selectedCurriculumId != null &&
                curriculums.any((c) => c['id'] == _selectedCurriculumId)
            ? _selectedCurriculumId
            : (curriculums.isNotEmpty
                ? curriculums.first['id'] as String
                : null);

        final subjects = curriculumId != null
            ? await widget.api.listCurriculumSubjects(token, curriculumId)
            : <Map<String, dynamic>>[];
        final subjectId = _selectedSubjectId != null &&
                subjects.any((s) => s['id'] == _selectedSubjectId)
            ? _selectedSubjectId
            : (subjects.isNotEmpty ? subjects.first['id'] as String : null);

        final units = subjectId != null
            ? await widget.api.listCurriculumUnits(token, subjectId)
            : <Map<String, dynamic>>[];
        final cos = subjectId != null
            ? await widget.api.listCourseOutcomes(token, subjectId)
            : <Map<String, dynamic>>[];
        final bank = await widget.api.listQuestionBank(
          token,
          subjectId: subjectId,
        );
        final patterns = await widget.api.listPaperPatterns(token);
        final papers = await widget.api.listQuestionPapers(
          token,
          subjectId: subjectId,
        );

        if (!mounted) return;
        final userId = widget.user['id'] as String? ?? 'anon';
        await _cache.put(
          userId: userId,
          key: 'qp_snapshot_${subjectId ?? 'none'}',
          payload: {
            'curriculums': curriculums,
            'subjects': subjects,
            'units': units,
            'cos': cos,
            'bank': bank,
            'patterns': patterns,
            'papers': papers,
          },
        );
        setState(() {
          _curriculums = curriculums;
          _selectedCurriculumId = curriculumId;
          _subjects = subjects;
          _selectedSubjectId = subjectId;
          _units = units;
          _courseOutcomes = cos;
          _questionBank = bank;
          _patterns = patterns;
          _papers = papers;
        });
      });
    } catch (e) {
      final userId = widget.user['id'] as String? ?? 'anon';
      final cached = await _cache.get(
        userId,
        'qp_snapshot_${_selectedSubjectId ?? 'none'}',
      );
      if (cached != null && mounted) {
        final payload = Map<String, dynamic>.from(cached['payload'] as Map);
        setState(() {
          _curriculums = (payload['curriculums'] as List<dynamic>).cast<Map<String, dynamic>>();
          _subjects = (payload['subjects'] as List<dynamic>).cast<Map<String, dynamic>>();
          _units = (payload['units'] as List<dynamic>).cast<Map<String, dynamic>>();
          _courseOutcomes = (payload['cos'] as List<dynamic>).cast<Map<String, dynamic>>();
          _questionBank = (payload['bank'] as List<dynamic>).cast<Map<String, dynamic>>();
          _patterns = (payload['patterns'] as List<dynamic>).cast<Map<String, dynamic>>();
          _papers = (payload['papers'] as List<dynamic>).cast<Map<String, dynamic>>();
          _notice = 'Offline mode: showing cached question bank & papers.';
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
        title: const Text('Question Paper Generator'),
        actions: [
          if (_isAdmin)
            IconButton(
              tooltip: 'Gemini AI Settings',
              onPressed: _openAiSettingsDialog,
              icon: const Icon(Icons.smart_toy_outlined),
            ),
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
            Tab(text: 'Papers & Generator'),
            Tab(text: 'Question Bank'),
            Tab(text: 'Syllabus & COs'),
            Tab(text: 'Paper Patterns'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                  child: Wrap(
                    spacing: 12,
                    runSpacing: 8,
                    children: [
                      SizedBox(
                        width: 240,
                        child: DropdownButtonFormField<String>(
                          value: _selectedCurriculumId,
                          decoration:
                              const InputDecoration(labelText: 'Curriculum'),
                          items: [
                            for (final c in _curriculums)
                              DropdownMenuItem(
                                value: c['id'] as String,
                                child: Text('${c['code']} — ${c['name']}'),
                              ),
                          ],
                          onChanged: (v) async {
                            _selectedCurriculumId = v;
                            _selectedSubjectId = null;
                            _selectedUnitIds.clear();
                            _selectedTopicIds.clear();
                            await _loadAll();
                          },
                        ),
                      ),
                      SizedBox(
                        width: 280,
                        child: DropdownButtonFormField<String>(
                          value: _selectedSubjectId,
                          decoration:
                              const InputDecoration(labelText: 'Subject'),
                          items: [
                            for (final s in _subjects)
                              DropdownMenuItem(
                                value: s['id'] as String,
                                child: Text(
                                  'Sem ${s['semester']} • ${s['code']} ${s['name']}',
                                ),
                              ),
                          ],
                          onChanged: (v) async {
                            _selectedSubjectId = v;
                            _selectedUnitIds.clear();
                            _selectedTopicIds.clear();
                            await _loadAll();
                          },
                        ),
                      ),
                      if (_isAdmin)
                        OutlinedButton.icon(
                          onPressed: _busy ? null : _createCurriculumDialog,
                          icon: const Icon(Icons.add),
                          label: const Text('Curriculum'),
                        ),
                      if (_isAdmin && _selectedCurriculumId != null)
                        OutlinedButton.icon(
                          onPressed: _busy ? null : _createCurriculumSubjectDialog,
                          icon: const Icon(Icons.add),
                          label: const Text('Subject'),
                        ),
                    ],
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
                      _buildPapersTab(),
                      _buildQuestionBankTab(),
                      _buildSyllabusTab(),
                      _buildPatternsTab(),
                    ],
                  ),
                ),
              ],
            ),
    );
  }

  Widget _buildPapersTab() {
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
                    'Question Papers (${_papers.length})',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                if (_selectedSubjectId != null)
                  FilledButton.icon(
                    onPressed: _busy ? null : _createPaperDialog,
                    icon: const Icon(Icons.add),
                    label: const Text('New Paper'),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        if (_papers.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('No question papers created for this subject yet.'),
            ),
          )
        else
          for (final paper in _papers) _buildPaperCard(paper),
      ],
    );
  }

  Widget _buildPaperCard(Map<String, dynamic> paper) {
    final versions = (paper['versions'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final latest = versions.isNotEmpty ? versions.first : null;
    final items = (latest?['itemsJson'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final status = paper['status'] as String? ?? 'DRAFT';

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    paper['title'] as String? ?? 'Question Paper',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                Chip(label: Text('$status • v${latest?['version'] ?? 1}')),
              ],
            ),
            if (latest?['sourceCoverageNote'] != null)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  latest!['sourceCoverageNote'] as String,
                  style: const TextStyle(fontSize: 12, color: Colors.black54),
                ),
              ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.tonalIcon(
                  onPressed: _busy
                      ? null
                      : () => _generatePaper(paper['id'] as String, useAi: false),
                  icon: const Icon(Icons.library_books_outlined),
                  label: const Text('Generate from Bank'),
                ),
                FilledButton.icon(
                  onPressed: _busy
                      ? null
                      : () => _generatePaper(paper['id'] as String, useAi: true),
                  icon: const Icon(Icons.auto_awesome),
                  label: const Text('Generate with Gemini AI'),
                ),
                OutlinedButton.icon(
                  onPressed: () => _previewAndEditPaper(paper),
                  icon: const Icon(Icons.preview_outlined),
                  label: Text('Preview & Edit (${items.length})'),
                ),
                OutlinedButton.icon(
                  onPressed: () => _exportPaper(paper),
                  icon: const Icon(Icons.print_outlined),
                  label: const Text('Export TXT'),
                ),
                OutlinedButton.icon(
                  onPressed: () => _exportPaperPdf(paper),
                  icon: const Icon(Icons.picture_as_pdf_outlined),
                  label: const Text('Export PDF'),
                ),
                if (paper['requiresHodApproval'] == true && status == 'DRAFT')
                  OutlinedButton(
                    onPressed: _busy
                        ? null
                        : () => _transitionPaper(
                            paper['id'] as String, 'submit-review'),
                    child: const Text('Submit for HOD Approval'),
                  ),
                if (_isManager && status == 'SUBMITTED_FOR_REVIEW') ...[
                  FilledButton.tonal(
                    onPressed: _busy
                        ? null
                        : () =>
                            _transitionPaper(paper['id'] as String, 'approve'),
                    child: const Text('Approve'),
                  ),
                  TextButton(
                    onPressed: _busy
                        ? null
                        : () =>
                            _transitionPaper(paper['id'] as String, 'reject'),
                    child: const Text('Reject'),
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildQuestionBankTab() {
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
                    'Question Bank (${_questionBank.length})',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                if (_selectedSubjectId != null)
                  FilledButton.icon(
                    onPressed: _busy ? null : _addQuestionDialog,
                    icon: const Icon(Icons.add),
                    label: const Text('Author Question'),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        if (_questionBank.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('No questions authored for this subject yet.'),
            ),
          )
        else
          for (final q in _questionBank)
            Card(
              child: ListTile(
                title: Text(q['prompt'] as String? ?? ''),
                subtitle: Text(
                  '${q['questionType']} • ${q['marks']} marks'
                  '${q['courseOutcome'] != null ? ' • ${q['courseOutcome']['code']}' : ''}',
                ),
                trailing: IconButton(
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () async {
                    await _runAuth((t) => widget.api
                        .deleteQuestionBankItem(t, q['id'] as String));
                    await _loadAll();
                  },
                ),
              ),
            ),
      ],
    );
  }

  Widget _buildSyllabusTab() {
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
                        'Course Outcomes (${_courseOutcomes.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_selectedSubjectId != null)
                      FilledButton.icon(
                        onPressed: _addCoDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add CO'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                if (_courseOutcomes.isEmpty)
                  const Text('No Course Outcomes defined yet.')
                else
                  for (final co in _courseOutcomes)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Chip(label: Text(co['code'] as String)),
                      title: Text(co['description'] as String),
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
                        'Syllabus Units & Topics Filter (for Generation)',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    if (_isManager && _selectedSubjectId != null)
                      FilledButton.icon(
                        onPressed: _addUnitDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Unit'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                if (_units.isEmpty)
                  const Text('No syllabus units found for this subject.')
                else
                  for (final u in _units)
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: CheckboxListTile(
                                value: _selectedUnitIds.contains(u['id']),
                                title: Text('Unit ${u['number']}: ${u['title']}'),
                                onChanged: (checked) => setState(() {
                                  if (checked == true) {
                                    _selectedUnitIds.add(u['id'] as String);
                                  } else {
                                    _selectedUnitIds.remove(u['id']);
                                  }
                                }),
                              ),
                            ),
                            if (_isManager)
                              TextButton.icon(
                                onPressed: () =>
                                    _addTopicDialog(u['id'] as String),
                                icon: const Icon(Icons.add, size: 16),
                                label: const Text('Topic'),
                              ),
                          ],
                        ),
                        for (final topic
                            in (u['topics'] as List<dynamic>? ?? const []))
                          Padding(
                            padding: const EdgeInsets.only(left: 24),
                            child: CheckboxListTile(
                              dense: true,
                              value: _selectedTopicIds.contains(topic['id']),
                              title: Text(
                                '${topic['number']}. ${topic['title']}',
                              ),
                              onChanged: (checked) => setState(() {
                                if (checked == true) {
                                  _selectedTopicIds.add(topic['id'] as String);
                                } else {
                                  _selectedTopicIds.remove(topic['id']);
                                }
                              }),
                            ),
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

  Widget _buildPatternsTab() {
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
                    'Paper Patterns (${_patterns.length})',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                FilledButton.icon(
                  onPressed: _addPatternDialog,
                  icon: const Icon(Icons.add),
                  label: const Text('New Pattern'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        for (final pattern in _patterns)
          Card(
            child: ListTile(
              title: Text(pattern['name'] as String? ?? ''),
              subtitle: Text(
                '${pattern['totalMarks']} marks • ${pattern['durationMinutes']} min',
              ),
            ),
          ),
      ],
    );
  }

  Future<void> _generatePaper(String paperId, {required bool useAi}) async {
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      await _runAuth((t) => widget.api.generateQuestionPaper(
            t,
            paperId,
            unitIds: _selectedUnitIds.isEmpty ? null : _selectedUnitIds.toList(),
            topicIds:
                _selectedTopicIds.isEmpty ? null : _selectedTopicIds.toList(),
            useAi: useAi,
          ));
      _notice = useAi
          ? 'Generated new paper version using Gemini AI. Please review and edit before exporting.'
          : 'Generated new paper version from question bank.';
      await _loadAll();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _transitionPaper(String paperId, String action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _runAuth((t) => widget.api.transitionQuestionPaper(t, paperId, action));
      _notice = 'Paper status updated.';
      await _loadAll();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _previewAndEditPaper(Map<String, dynamic> paper) async {
    final versions = (paper['versions'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final latest = versions.isNotEmpty ? versions.first : null;
    final items = (latest?['itemsJson'] as List<dynamic>? ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final controllers = [
      for (final item in items)
        TextEditingController(text: item['prompt'] as String? ?? ''),
    ];

    final save = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('${paper['title']} (v${latest?['version'] ?? 1})'),
        content: SizedBox(
          width: 600,
          child: items.isEmpty
              ? const Text('No questions in this version yet. Generate or add questions.')
              : ListView.builder(
                  shrinkWrap: true,
                  itemCount: items.length,
                  itemBuilder: (_, i) {
                    final item = items[i];
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Q${i + 1} [${item['sectionTitle']}] (${item['marks']} marks'
                            '${item['courseOutcomeCode'] != null ? ', ${item['courseOutcomeCode']}' : ''})',
                            style: const TextStyle(fontWeight: FontWeight.bold),
                          ),
                          const SizedBox(height: 4),
                          TextField(
                            controller: controllers[i],
                            maxLines: 3,
                            decoration: const InputDecoration(),
                          ),
                        ],
                      ),
                    );
                  },
                ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Close'),
          ),
          if (items.isNotEmpty)
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Save as New Version'),
            ),
        ],
      ),
    );
    if (save == true) {
      final updatedItems = <Map<String, dynamic>>[];
      for (var i = 0; i < items.length; i++) {
        updatedItems.add({
          ...items[i],
          'prompt': controllers[i].text.trim(),
        });
      }
      try {
        await _runAuth((t) => widget.api.addQuestionPaperVersion(
              t,
              paper['id'] as String,
              items: updatedItems,
              sourceCoverageNote: 'Reviewed and edited by teacher',
            ));
        _notice = 'Saved edited paper as a new version.';
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    for (final c in controllers) {
      c.dispose();
    }
  }

  Future<void> _exportPaper(Map<String, dynamic> paper) async {
    final versions = (paper['versions'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final latest = versions.isNotEmpty ? versions.first : null;
    final items = (latest?['itemsJson'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final buf = StringBuffer()
      ..writeln(paper['title'] ?? 'QUESTION PAPER')
      ..writeln('Subject: ${paper['subject']?['code']} — ${paper['subject']?['name']}')
      ..writeln('Version: v${latest?['version'] ?? 1}')
      ..writeln('=' * 60);
    for (var i = 0; i < items.length; i++) {
      final q = items[i];
      buf.writeln(
        '\nQ${i + 1}. [${q['sectionTitle']}] (${q['marks']} marks)'
        '${q['courseOutcomeCode'] != null ? ' [${q['courseOutcomeCode']}]' : ''}',
      );
      buf.writeln(q['prompt'] ?? '');
      final opts = (q['options'] as List<dynamic>? ?? const []);
      for (var o = 0; o < opts.length; o++) {
        buf.writeln('   ${String.fromCharCode(65 + o)}) ${opts[o]}');
      }
    }
    final text = buf.toString();
    final outPath = p.join(
      Directory.systemTemp.path,
      'pams_paper_${paper['id']}.txt',
    );
    await File(outPath).writeAsString(text);
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) {
      setState(() {
        _notice = 'Question paper exported to $outPath (and copied to clipboard).';
      });
    }
  }

  Future<void> _exportPaperPdf(Map<String, dynamic> paper) async {
    final versions = (paper['versions'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final latest = versions.isNotEmpty ? versions.first : null;
    final items = (latest?['itemsJson'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final lines = <String>[];
    for (var i = 0; i < items.length; i++) {
      final q = items[i];
      lines.add(
        'Q${i + 1}. [${q['sectionTitle']}] (${q['marks']} marks)'
        '${q['courseOutcomeCode'] != null ? ' [${q['courseOutcomeCode']}]' : ''}',
      );
      lines.add('${q['prompt'] ?? ''}');
      final opts = (q['options'] as List<dynamic>? ?? const []);
      for (var o = 0; o < opts.length; o++) {
        lines.add('   ${String.fromCharCode(65 + o)}) ${opts[o]}');
      }
      lines.add('');
    }
    final pdfPath = await PdfExportHelper.savePdf(
      fileName: 'pams_paper_${paper['id']}.pdf',
      title: paper['title'] as String? ?? 'Question Paper',
      subtitle:
          '${paper['subject']?['code'] ?? ''} ${paper['subject']?['name'] ?? ''} | Version v${latest?['version'] ?? 1}',
      lines: lines.isEmpty ? ['No questions in this version.'] : lines,
    );
    if (mounted) {
      setState(() => _notice = 'Question paper PDF saved to $pdfPath');
    }
  }

  Future<void> _addUnitDialog() async {
    final numCtrl = TextEditingController(text: '${_units.length + 1}');
    final titleCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Syllabus Unit'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: numCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Unit Number'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: titleCtrl,
              decoration: const InputDecoration(labelText: 'Unit Title'),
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
            child: const Text('Add'),
          ),
        ],
      ),
    );
    if (ok == true && _selectedSubjectId != null) {
      try {
        await _runAuth((t) => widget.api.createCurriculumUnit(
              t,
              _selectedSubjectId!,
              number: int.parse(numCtrl.text.trim()),
              title: titleCtrl.text.trim(),
            ));
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    numCtrl.dispose();
    titleCtrl.dispose();
  }

  Future<void> _createCurriculumDialog() async {
    final codeCtrl = TextEditingController(text: 'C-23');
    final nameCtrl = TextEditingController(text: 'Diploma Curriculum');
    final branches = await _runAuth(widget.api.listBranches);
    if (!mounted) return;
    final selectedBranches = <String>{
      for (final b in branches) b['id'] as String,
    };

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Create Curriculum'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: codeCtrl,
                  decoration: const InputDecoration(labelText: 'Code (e.g. C-23)'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Name'),
                ),
                const SizedBox(height: 8),
                for (final b in branches)
                  CheckboxListTile(
                    dense: true,
                    value: selectedBranches.contains(b['id']),
                    title: Text('${b['code']} — ${b['name']}'),
                    onChanged: (v) => setDialogState(() {
                      if (v == true) {
                        selectedBranches.add(b['id'] as String);
                      } else {
                        selectedBranches.remove(b['id']);
                      }
                    }),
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
    if (ok == true) {
      try {
        final created = await _runAuth((t) => widget.api.createCurriculum(
              t,
              code: codeCtrl.text.trim(),
              name: nameCtrl.text.trim(),
              branchIds: selectedBranches.toList(),
            ));
        _selectedCurriculumId = created['id'] as String;
        _selectedSubjectId = null;
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    codeCtrl.dispose();
    nameCtrl.dispose();
  }

  Future<void> _createCurriculumSubjectDialog() async {
    final branches = await _runAuth(widget.api.listBranches);
    if (!mounted || branches.isEmpty || _selectedCurriculumId == null) return;
    var branchId = branches.first['id'] as String;
    var type = 'THEORY';
    final semCtrl = TextEditingController(text: '1');
    final codeCtrl = TextEditingController();
    final nameCtrl = TextEditingController();

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add Curriculum Subject'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  value: branchId,
                  decoration: const InputDecoration(labelText: 'Branch'),
                  items: [
                    for (final b in branches)
                      DropdownMenuItem(
                        value: b['id'] as String,
                        child: Text('${b['code']} — ${b['name']}'),
                      ),
                  ],
                  onChanged: (v) => setDialogState(() => branchId = v!),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: semCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Semester (1-6)'),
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
                  value: type,
                  decoration: const InputDecoration(labelText: 'Type'),
                  items: const [
                    DropdownMenuItem(value: 'THEORY', child: Text('Theory')),
                    DropdownMenuItem(value: 'PRACTICAL', child: Text('Practical')),
                  ],
                  onChanged: (v) => setDialogState(() => type = v ?? 'THEORY'),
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
        final created = await _runAuth((t) => widget.api.createCurriculumSubject(
              t,
              _selectedCurriculumId!,
              branchId: branchId,
              semester: int.parse(semCtrl.text.trim()),
              code: codeCtrl.text.trim(),
              name: nameCtrl.text.trim(),
              type: type,
            ));
        _selectedSubjectId = created['id'] as String;
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    semCtrl.dispose();
    codeCtrl.dispose();
    nameCtrl.dispose();
  }

  Future<void> _addTopicDialog(String unitId) async {
    final numCtrl = TextEditingController(text: '1');
    final titleCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Syllabus Topic'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: numCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Topic Number'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: titleCtrl,
              decoration: const InputDecoration(labelText: 'Topic Title'),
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
            child: const Text('Add'),
          ),
        ],
      ),
    );
    if (ok == true) {
      try {
        await _runAuth((t) => widget.api.createCurriculumTopic(
              t,
              unitId,
              number: int.parse(numCtrl.text.trim()),
              title: titleCtrl.text.trim(),
            ));
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    numCtrl.dispose();
    titleCtrl.dispose();
  }

  Future<void> _createCurriculumDialog() async {
    final codeCtrl = TextEditingController(text: 'C-23');
    final nameCtrl = TextEditingController(text: 'Diploma Curriculum');
    final branches = await _runAuth(widget.api.listBranches);
    if (!mounted) return;
    final selectedBranches = <String>{
      for (final b in branches) b['id'] as String,
    };

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Create Curriculum'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: codeCtrl,
                  decoration: const InputDecoration(labelText: 'Code (e.g. C-23)'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Name'),
                ),
                const SizedBox(height: 8),
                for (final b in branches)
                  CheckboxListTile(
                    dense: true,
                    value: selectedBranches.contains(b['id']),
                    title: Text('${b['code']} — ${b['name']}'),
                    onChanged: (v) => setDialogState(() {
                      if (v == true) {
                        selectedBranches.add(b['id'] as String);
                      } else {
                        selectedBranches.remove(b['id']);
                      }
                    }),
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
    if (ok == true) {
      try {
        final created = await _runAuth((t) => widget.api.createCurriculum(
              t,
              code: codeCtrl.text.trim(),
              name: nameCtrl.text.trim(),
              branchIds: selectedBranches.toList(),
            ));
        _selectedCurriculumId = created['id'] as String;
        _selectedSubjectId = null;
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    codeCtrl.dispose();
    nameCtrl.dispose();
  }

  Future<void> _createCurriculumSubjectDialog() async {
    final branches = await _runAuth(widget.api.listBranches);
    if (!mounted || branches.isEmpty || _selectedCurriculumId == null) return;
    var branchId = branches.first['id'] as String;
    var type = 'THEORY';
    final semCtrl = TextEditingController(text: '1');
    final codeCtrl = TextEditingController();
    final nameCtrl = TextEditingController();

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add Curriculum Subject'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  value: branchId,
                  decoration: const InputDecoration(labelText: 'Branch'),
                  items: [
                    for (final b in branches)
                      DropdownMenuItem(
                        value: b['id'] as String,
                        child: Text('${b['code']} — ${b['name']}'),
                      ),
                  ],
                  onChanged: (v) => setDialogState(() => branchId = v!),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: semCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Semester (1-6)'),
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
                  value: type,
                  decoration: const InputDecoration(labelText: 'Type'),
                  items: const [
                    DropdownMenuItem(value: 'THEORY', child: Text('Theory')),
                    DropdownMenuItem(value: 'PRACTICAL', child: Text('Practical')),
                  ],
                  onChanged: (v) => setDialogState(() => type = v ?? 'THEORY'),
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
        final created = await _runAuth((t) => widget.api.createCurriculumSubject(
              t,
              _selectedCurriculumId!,
              branchId: branchId,
              semester: int.parse(semCtrl.text.trim()),
              code: codeCtrl.text.trim(),
              name: nameCtrl.text.trim(),
              type: type,
            ));
        _selectedSubjectId = created['id'] as String;
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    semCtrl.dispose();
    codeCtrl.dispose();
    nameCtrl.dispose();
  }

  Future<void> _createPaperDialog() async {
    final titleCtrl = TextEditingController();
    String? patternId =
        _patterns.isNotEmpty ? _patterns.first['id'] as String : null;
    var requiresHod = false;

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Create Question Paper'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: titleCtrl,
                decoration: const InputDecoration(labelText: 'Paper Title'),
              ),
              if (_patterns.isNotEmpty) ...[
                const SizedBox(height: 8),
                DropdownButtonFormField<String?>(
                  value: patternId,
                  decoration: const InputDecoration(labelText: 'Paper Pattern'),
                  items: [
                    const DropdownMenuItem<String?>(
                      value: null,
                      child: Text('Default Pattern'),
                    ),
                    for (final pat in _patterns)
                      DropdownMenuItem<String?>(
                        value: pat['id'] as String,
                        child: Text(
                          '${pat['name']} (${pat['totalMarks']} marks)',
                        ),
                      ),
                  ],
                  onChanged: (v) => setDialogState(() => patternId = v),
                ),
              ],
              CheckboxListTile(
                value: requiresHod,
                title: const Text('Require optional HOD approval'),
                onChanged: (v) => setDialogState(() => requiresHod = v ?? false),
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
    if (ok == true && _selectedSubjectId != null) {
      try {
        await _runAuth((t) => widget.api.createQuestionPaper(
              t,
              subjectId: _selectedSubjectId!,
              patternId: patternId,
              title: titleCtrl.text.trim(),
              requiresHodApproval: requiresHod,
            ));
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    titleCtrl.dispose();
  }

  Future<void> _addQuestionDialog() async {
    final promptCtrl = TextEditingController();
    final marksCtrl = TextEditingController(text: '2');
    final optionsCtrl = TextEditingController();
    var qType = 'SHORT';
    String? coId = _courseOutcomes.isNotEmpty
        ? _courseOutcomes.first['id'] as String
        : null;

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Author Question Bank Item'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  value: qType,
                  decoration: const InputDecoration(labelText: 'Question Type'),
                  items: const [
                    DropdownMenuItem(value: 'MCQ', child: Text('MCQ')),
                    DropdownMenuItem(value: 'SHORT', child: Text('Short Answer')),
                    DropdownMenuItem(value: 'LONG', child: Text('Long Answer')),
                  ],
                  onChanged: (v) => setDialogState(() => qType = v ?? 'SHORT'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: promptCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(labelText: 'Question Text'),
                ),
                if (qType == 'MCQ') ...[
                  const SizedBox(height: 8),
                  TextField(
                    controller: optionsCtrl,
                    decoration: const InputDecoration(
                      labelText: 'MCQ Options (comma separated)',
                    ),
                  ),
                ],
                const SizedBox(height: 8),
                TextField(
                  controller: marksCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Marks'),
                ),
                if (_courseOutcomes.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String?>(
                    value: coId,
                    decoration:
                        const InputDecoration(labelText: 'Course Outcome'),
                    items: [
                      const DropdownMenuItem<String?>(
                        value: null,
                        child: Text('None'),
                      ),
                      for (final co in _courseOutcomes)
                        DropdownMenuItem<String?>(
                          value: co['id'] as String,
                          child: Text(co['code'] as String),
                        ),
                    ],
                    onChanged: (v) => setDialogState(() => coId = v),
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
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    if (ok == true && _selectedSubjectId != null) {
      try {
        final opts = qType == 'MCQ'
            ? optionsCtrl.text
                .split(',')
                .map((e) => e.trim())
                .where((e) => e.isNotEmpty)
                .toList()
            : <String>[];
        await _runAuth((t) => widget.api.createQuestionBankItem(
              t,
              subjectId: _selectedSubjectId!,
              courseOutcomeId: coId,
              questionType: qType,
              prompt: promptCtrl.text.trim(),
              options: opts,
              marks: int.parse(marksCtrl.text.trim()),
            ));
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    promptCtrl.dispose();
    marksCtrl.dispose();
    optionsCtrl.dispose();
  }

  Future<void> _addCoDialog() async {
    final codeCtrl =
        TextEditingController(text: 'CO${_courseOutcomes.length + 1}');
    final descCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Course Outcome'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: codeCtrl,
              decoration: const InputDecoration(labelText: 'Code (e.g. CO1)'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: descCtrl,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Description'),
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
            child: const Text('Add'),
          ),
        ],
      ),
    );
    if (ok == true && _selectedSubjectId != null) {
      try {
        await _runAuth((t) => widget.api.createCourseOutcome(
              t,
              _selectedSubjectId!,
              code: codeCtrl.text.trim(),
              description: descCtrl.text.trim(),
            ));
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    codeCtrl.dispose();
    descCtrl.dispose();
  }

  Future<void> _addPatternDialog() async {
    final nameCtrl = TextEditingController(text: 'Midterm 20 Marks');
    final totalCtrl = TextEditingController(text: '20');
    final durCtrl = TextEditingController(text: '90');
    final shortCountCtrl = TextEditingController(text: '5');
    final longCountCtrl = TextEditingController(text: '2');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Create Paper Pattern'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: nameCtrl,
                decoration: const InputDecoration(labelText: 'Pattern Name'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: totalCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Total Marks'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: durCtrl,
                keyboardType: TextInputType.number,
                decoration:
                    const InputDecoration(labelText: 'Duration (minutes)'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: shortCountCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                    labelText: 'Part A Short Questions (2 marks each)'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: longCountCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                    labelText: 'Part B Long Questions (5 marks each)'),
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
    );
    if (ok == true) {
      try {
        await _runAuth((t) => widget.api.createPaperPattern(
              t,
              name: nameCtrl.text.trim(),
              totalMarks: int.parse(totalCtrl.text.trim()),
              durationMinutes: int.parse(durCtrl.text.trim()),
              sections: [
                {
                  'title': 'Part A — Short Answer',
                  'questionType': 'SHORT',
                  'count': int.parse(shortCountCtrl.text.trim()),
                  'marksPerQuestion': 2,
                },
                {
                  'title': 'Part B — Long Answer',
                  'questionType': 'LONG',
                  'count': int.parse(longCountCtrl.text.trim()),
                  'marksPerQuestion': 5,
                },
              ],
            ));
        await _loadAll();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    }
    nameCtrl.dispose();
    totalCtrl.dispose();
    durCtrl.dispose();
    shortCountCtrl.dispose();
    longCountCtrl.dispose();
  }

  Future<void> _openAiSettingsDialog() async {
    final existing = await _runAuth(widget.api.getAiConfiguration);
    if (!mounted) return;
    final keyCtrl = TextEditingController();
    final modelCtrl = TextEditingController(
      text: existing['model'] as String? ?? 'gemini-2.5-flash',
    );
    var enabled = existing['enabled'] as bool? ?? true;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Admin Gemini AI Configuration'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                existing['configured'] == true
                    ? 'API key is configured on server (hidden).'
                    : 'No API key configured yet.',
              ),
              const SizedBox(height: 8),
              TextField(
                controller: keyCtrl,
                obscureText: true,
                decoration: const InputDecoration(
                  labelText: 'Gemini API Key (leave blank to keep existing)',
                ),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: modelCtrl,
                decoration: const InputDecoration(labelText: 'Gemini Model'),
              ),
              SwitchListTile(
                value: enabled,
                title: const Text('Enable AI Paper Generation'),
                onChanged: (v) => setDialogState(() => enabled = v),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () async {
                try {
                  final res = await _runAuth(widget.api.testAiConfiguration);
                  if (ctx.mounted) {
                    ScaffoldMessenger.of(ctx).showSnackBar(
                      SnackBar(content: Text('Connected: ${res['model']}')),
                    );
                  }
                } catch (e) {
                  if (ctx.mounted) {
                    ScaffoldMessenger.of(ctx).showSnackBar(
                      SnackBar(content: Text(e.toString())),
                    );
                  }
                }
              },
              child: const Text('Test Connection'),
            ),
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Close'),
            ),
            FilledButton(
              onPressed: () async {
                try {
                  await _runAuth((t) => widget.api.saveAiConfiguration(
                        t,
                        apiKey: keyCtrl.text.trim(),
                        model: modelCtrl.text.trim(),
                        enabled: enabled,
                      ));
                  if (ctx.mounted) Navigator.pop(ctx);
                  _notice = 'Gemini AI settings saved on server.';
                  if (mounted) setState(() {});
                } catch (e) {
                  if (mounted) setState(() => _error = e.toString());
                }
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    keyCtrl.dispose();
    modelCtrl.dispose();
  }
}
