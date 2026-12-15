import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;

import 'offline_cache_store.dart';
import 'pams_api.dart';
import 'pdf_export_helper.dart';
import 'session_controller.dart';

const _resourceTypes = [
  'OFFICIAL_SYLLABUS',
  'TEXTBOOK',
  'TEACHER_NOTES',
  'REFERENCE',
  'SAMPLE_PAPER',
  'OTHER',
];

String _guessMimeType(String fileName) {
  final ext = p.extension(fileName).toLowerCase();
  switch (ext) {
    case '.pdf':
      return 'application/pdf';
    case '.txt':
      return 'text/plain';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case '.pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case '.xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case '.doc':
      return 'application/msword';
    case '.xls':
      return 'application/vnd.ms-excel';
    case '.ppt':
      return 'application/vnd.ms-powerpoint';
    default:
      return 'application/octet-stream';
  }
}

class ResourcesScreen extends StatefulWidget {
  const ResourcesScreen({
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
  State<ResourcesScreen> createState() => _ResourcesScreenState();
}

class _ResourcesScreenState extends State<ResourcesScreen> {
  final _searchCtrl = TextEditingController();
  late final OfflineCacheStore _cache =
      widget.cacheStore ?? OfflineCacheStore();
  bool _loading = true;
  bool _busy = false;
  String? _error;
  String? _notice;

  List<Map<String, dynamic>> _resources = [];
  List<Map<String, dynamic>> _curriculums = [];
  List<Map<String, dynamic>> _branches = [];
  String? _filterCurriculumId;
  String? _filterBranchId;
  String? _filterType;
  int? _filterSemester;

  String get _role =>
      (widget.user['role'] as String? ?? 'TEACHER').toUpperCase();
  bool get _canUpload => _role == 'ADMIN' || _role == 'TEACHER';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _cache.close();
    super.dispose();
  }

  Future<T> _runAuth<T>(Future<T> Function(String token) action) =>
      widget.sessionController.runAuthenticated(action);

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await _runAuth((token) async {
        final results = await Future.wait<List<Map<String, dynamic>>>([
          widget.api.listCurriculums(token),
          widget.api.listBranches(token),
          widget.api.listResources(
            token,
            curriculumId: _filterCurriculumId,
            branchId: _filterBranchId,
            semester: _filterSemester,
            resourceType: _filterType,
            search: _searchCtrl.text,
            includePending: true,
          ),
        ]);
        final curriculums = results[0];
        final branches = results[1];
        final resources = results[2];
        if (!mounted) return;
        final userId = widget.user['id'] as String? ?? 'anon';
        await _cache.put(
          userId: userId,
          key: 'resources_snapshot',
          payload: {
            'curriculums': curriculums,
            'branches': branches,
            'resources': resources,
          },
        );
        setState(() {
          _curriculums = curriculums;
          _branches = branches;
          _resources = resources;
        });
      });
    } catch (e) {
      final userId = widget.user['id'] as String? ?? 'anon';
      final cached = await _cache.get(userId, 'resources_snapshot');
      if (cached != null && mounted) {
        final payload = Map<String, dynamic>.from(cached['payload'] as Map);
        setState(() {
          _curriculums = (payload['curriculums'] as List<dynamic>)
              .cast<Map<String, dynamic>>();
          _branches = (payload['branches'] as List<dynamic>)
              .cast<Map<String, dynamic>>();
          _resources = (payload['resources'] as List<dynamic>)
              .cast<Map<String, dynamic>>();
          _notice = 'Offline mode: showing cached academic resources.';
        });
      } else if (mounted) {
        setState(() => _error = e.toString());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _uploadDialog() async {
    final titleCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final pathCtrl = TextEditingController();
    final semCtrl = TextEditingController();
    var resourceType = 'TEACHER_NOTES';
    String? curriculumId = _filterCurriculumId;
    String? branchId = _filterBranchId;

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Upload Shared Academic Resource'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleCtrl,
                  decoration:
                      const InputDecoration(labelText: 'Resource Title'),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: resourceType,
                  decoration: const InputDecoration(labelText: 'Resource Type'),
                  items: [
                    for (final t in _resourceTypes)
                      DropdownMenuItem(value: t, child: Text(t)),
                  ],
                  onChanged: (v) =>
                      setDialogState(() => resourceType = v ?? 'TEACHER_NOTES'),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String?>(
                  initialValue: curriculumId,
                  decoration:
                      const InputDecoration(labelText: 'Curriculum (optional)'),
                  items: [
                    const DropdownMenuItem<String?>(
                        value: null, child: Text('All Curriculums')),
                    for (final c in _curriculums)
                      DropdownMenuItem<String?>(
                        value: c['id'] as String,
                        child: Text('${c['code']} — ${c['name']}'),
                      ),
                  ],
                  onChanged: (v) => setDialogState(() => curriculumId = v),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String?>(
                  initialValue: branchId,
                  decoration:
                      const InputDecoration(labelText: 'Branch (optional)'),
                  items: [
                    const DropdownMenuItem<String?>(
                        value: null, child: Text('All Branches')),
                    for (final b in _branches)
                      DropdownMenuItem<String?>(
                        value: b['id'] as String,
                        child: Text('${b['code']} — ${b['name']}'),
                      ),
                  ],
                  onChanged: (v) => setDialogState(() => branchId = v),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: semCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                      labelText: 'Semester (1-6, optional)'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: descCtrl,
                  decoration: const InputDecoration(labelText: 'Description'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: pathCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Local file path (PDF, DOCX, TXT, PNG, JPG)',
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
              child: const Text('Upload'),
            ),
          ],
        ),
      ),
    );
    if (ok == true) {
      setState(() {
        _busy = true;
        _error = null;
        _notice = null;
      });
      try {
        final title = titleCtrl.text.trim();
        if (title.length < 2) {
          throw Exception('Resource title must be at least 2 characters.');
        }
        final filePath = pathCtrl.text.trim();
        if (filePath.isEmpty) {
          throw Exception('Please provide a local file path to upload.');
        }
        final file = File(filePath);
        if (!await file.exists()) {
          throw Exception('Selected file does not exist: $filePath');
        }
        final bytes = await file.readAsBytes();
        final fileName = p.basename(file.path);
        final mimeType = _guessMimeType(fileName);
        final sem = int.tryParse(semCtrl.text.trim());

        await _runAuth((token) async {
          final init = await widget.api.beginResourceUpload(
            token,
            curriculumId: curriculumId,
            branchId: branchId,
            semester: sem,
            resourceType: resourceType,
            title: title,
            description: descCtrl.text.trim(),
            fileName: fileName,
            mimeType: mimeType,
            sizeBytes: bytes.length,
          );
          final resource = init['resource'] as Map<String, dynamic>;
          await widget.api.uploadResourceBytes(
            token,
            init['uploadUrl'] as String,
            bytes,
            mimeType,
          );
          await widget.api.completeResourceUpload(
            token,
            resource['id'] as String,
          );
        });
        _notice = 'Resource uploaded and shared automatically.';
        await _load();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
        await _load().catchError((_) {});
      } finally {
        if (mounted) setState(() => _busy = false);
      }
    }
    titleCtrl.dispose();
    descCtrl.dispose();
    pathCtrl.dispose();
    semCtrl.dispose();
  }

  Future<void> _downloadResource(Map<String, dynamic> resource) async {
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      final bytes = await _runAuth(
        (t) => widget.api.downloadResourceBytes(t, resource['id'] as String),
      );
      final outPath = await PdfExportHelper.saveBytesFile(
        fileName: resource['fileName'] as String? ?? 'resource.bin',
        bytes: bytes,
      );
      if (mounted) {
        setState(
            () => _notice = 'Downloaded to $outPath (${bytes.length} bytes).');
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _deleteResource(Map<String, dynamic> resource) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete resource?'),
        content: Text(
          'Remove "${resource['title']}" from shared academic resources?',
        ),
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
    if (confirmed != true) return;
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      await _runAuth(
        (t) => widget.api.deleteResource(t, resource['id'] as String),
      );
      _notice = 'Resource deleted.';
      await _load();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _retryComplete(Map<String, dynamic> resource) async {
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      await _runAuth(
        (t) => widget.api.completeResourceUpload(t, resource['id'] as String),
      );
      _notice = 'Resource verified and marked READY.';
      await _load();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Shared Academic Resources'),
        actions: [
          if (_canUpload)
            FilledButton.icon(
              onPressed: _busy ? null : _uploadDialog,
              icon: const Icon(Icons.upload_file),
              label: const Text('Upload'),
            ),
          IconButton(
            tooltip: 'Refresh',
            onPressed: _loading || _busy ? null : _load,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (_error != null)
                  Card(
                    color: const Color(0xFFFEE2E2),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Text(_error!,
                          style: const TextStyle(color: Color(0xFF991B1B))),
                    ),
                  ),
                if (_notice != null)
                  Card(
                    color: const Color(0xFFEEF2FF),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Text(_notice!),
                    ),
                  ),
                Wrap(
                  spacing: 12,
                  runSpacing: 8,
                  children: [
                    SizedBox(
                      width: 240,
                      child: TextField(
                        controller: _searchCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Search title or filename',
                          prefixIcon: Icon(Icons.search),
                        ),
                        onSubmitted: (_) => _load(),
                      ),
                    ),
                    SizedBox(
                      width: 200,
                      child: DropdownButtonFormField<String?>(
                        initialValue: _filterType,
                        isExpanded: true,
                        decoration: const InputDecoration(labelText: 'Type'),
                        items: [
                          const DropdownMenuItem<String?>(
                              value: null, child: Text('All Types')),
                          for (final t in _resourceTypes)
                            DropdownMenuItem<String?>(value: t, child: Text(t)),
                        ],
                        onChanged: (v) {
                          _filterType = v;
                          _load();
                        },
                      ),
                    ),
                    SizedBox(
                      width: 160,
                      child: DropdownButtonFormField<int?>(
                        initialValue: _filterSemester,
                        isExpanded: true,
                        decoration:
                            const InputDecoration(labelText: 'Semester'),
                        items: [
                          const DropdownMenuItem<int?>(
                              value: null, child: Text('All Semesters')),
                          for (var s = 1; s <= 6; s++)
                            DropdownMenuItem<int?>(
                                value: s, child: Text('Semester $s')),
                        ],
                        onChanged: (v) {
                          _filterSemester = v;
                          _load();
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                if (_resources.isEmpty)
                  const Card(
                    child: Padding(
                      padding: EdgeInsets.all(16),
                      child: Text(
                          'No shared academic resources match your filters.'),
                    ),
                  )
                else
                  for (final r in _resources)
                    Card(
                      child: ListTile(
                        leading: Icon(
                          r['status'] == 'UPLOADING'
                              ? Icons.cloud_upload_outlined
                              : Icons.description_outlined,
                        ),
                        title: Text(r['title'] as String? ?? ''),
                        subtitle: Text(
                          '${r['resourceType']} • ${r['fileName']} '
                          '(${r['sizeBytes']} bytes) • '
                          '${r['storageProvider'] == 'LOCAL' ? 'Local' : 'Google Drive'}\n'
                          'Uploaded by ${r['uploadedBy']?['fullName'] ?? 'Faculty'}'
                          '${r['status'] == 'UPLOADING' ? ' • Pending${r['lastError'] != null ? ' (${r['lastError']})' : ''}' : ''}',
                        ),
                        isThreeLine: true,
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (r['status'] == 'UPLOADING')
                              IconButton(
                                tooltip: 'Verify & Complete',
                                icon: const Icon(Icons.refresh),
                                onPressed:
                                    _busy ? null : () => _retryComplete(r),
                              )
                            else
                              IconButton(
                                tooltip: 'Download',
                                icon: const Icon(Icons.download_outlined),
                                onPressed:
                                    _busy ? null : () => _downloadResource(r),
                              ),
                            if (_role == 'ADMIN' ||
                                _role == 'HOD' ||
                                r['uploadedBy']?['id'] == widget.user['id'])
                              IconButton(
                                tooltip: 'Delete',
                                icon: const Icon(Icons.delete_outline),
                                onPressed:
                                    _busy ? null : () => _deleteResource(r),
                              ),
                          ],
                        ),
                      ),
                    ),
              ],
            ),
    );
  }
}
