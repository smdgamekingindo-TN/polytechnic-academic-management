// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import 'academic_calculations.dart';

class AcademicCalculatorsScreen extends StatefulWidget {
  const AcademicCalculatorsScreen({super.key});

  @override
  State<AcademicCalculatorsScreen> createState() =>
      _AcademicCalculatorsScreenState();
}

class _AcademicCalculatorsScreenState extends State<AcademicCalculatorsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  final List<_MarksRow> _rows = [_MarksRow()];
  final _attendedController = TextEditingController(text: '0');
  final _conductedController = TextEditingController(text: '0');
  final _targetController = TextEditingController(text: '75');
  MarksCalculation? _marksResult;
  AttendanceCalculation? _attendanceResult;
  String? _marksError;
  String? _attendanceError;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabs.dispose();
    for (final row in _rows) {
      row.dispose();
    }
    _attendedController.dispose();
    _conductedController.dispose();
    _targetController.dispose();
    super.dispose();
  }

  void _addRow() {
    setState(() {
      _rows.add(_MarksRow());
      _marksResult = null;
      _marksError = null;
    });
  }

  void _removeRow(int index) {
    if (_rows.length == 1) return;
    setState(() {
      _rows.removeAt(index).dispose();
      _marksResult = null;
      _marksError = null;
    });
  }

  void _calculateMarks() {
    try {
      final components = _rows.map((row) {
        final obtained = double.tryParse(row.obtained.text.trim());
        final maximum = double.tryParse(row.maximum.text.trim());
        final weightText = row.weight.text.trim();
        final weight = weightText.isEmpty ? null : double.tryParse(weightText);
        if (obtained == null ||
            maximum == null ||
            (weightText.isNotEmpty && weight == null)) {
          throw const FormatException(
              'Enter valid numbers in every marks field.');
        }
        return MarksComponent(
          obtained: obtained,
          maximum: maximum,
          weight: weight,
        );
      }).toList();
      final result = AcademicCalculations.calculateMarks(components);
      setState(() {
        _marksResult = result;
        _marksError = null;
      });
    } catch (error) {
      setState(() {
        _marksResult = null;
        _marksError =
            error.toString().replaceFirst('Invalid argument(s): ', '');
      });
    }
  }

  void _calculateAttendance() {
    try {
      final attended = int.tryParse(_attendedController.text.trim());
      final conducted = int.tryParse(_conductedController.text.trim());
      final target = double.tryParse(_targetController.text.trim());
      if (attended == null || conducted == null || target == null) {
        throw const FormatException(
            'Enter valid numbers for all attendance fields.');
      }
      final result = AcademicCalculations.calculateAttendance(
        attended: attended,
        conducted: conducted,
        targetPercentage: target,
      );
      setState(() {
        _attendanceResult = result;
        _attendanceError = null;
      });
    } catch (error) {
      setState(() {
        _attendanceResult = null;
        _attendanceError =
            error.toString().replaceFirst('Invalid argument(s): ', '');
      });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('Academic Calculators'),
          bottom: TabBar(
            controller: _tabs,
            tabs: const [
              Tab(icon: Icon(Icons.calculate_outlined), text: 'Marks'),
              Tab(icon: Icon(Icons.fact_check_outlined), text: 'Attendance'),
            ],
          ),
        ),
        body: TabBarView(
          controller: _tabs,
          children: [
            _buildMarksCalculator(),
            _buildAttendanceCalculator(),
          ],
        ),
      );

  Widget _buildMarksCalculator() => ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const _OfflineNote(
            text:
                'Works entirely on this device. No college grading formula is assumed.',
          ),
          const SizedBox(height: 12),
          Text('Marks components',
              style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 4),
          const Text(
              'Enter obtained marks and maximum marks for each component.'),
          const SizedBox(height: 12),
          for (var i = 0; i < _rows.length; i++)
            _MarksComponentCard(
              key: ObjectKey(_rows[i]),
              index: i,
              row: _rows[i],
              canRemove: _rows.length > 1,
              onRemove: () => _removeRow(i),
              onChanged: () => setState(() {
                _marksResult = null;
                _marksError = null;
              }),
            ),
          OutlinedButton.icon(
            onPressed: _addRow,
            icon: const Icon(Icons.add),
            label: const Text('Add component'),
          ),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: _calculateMarks,
            icon: const Icon(Icons.calculate),
            label: const Text('Calculate marks'),
          ),
          if (_marksError != null) ...[
            const SizedBox(height: 12),
            _ResultCard(
                title: 'Check your inputs', message: _marksError!, error: true),
          ],
          if (_marksResult != null) ...[
            const SizedBox(height: 12),
            _buildMarksResult(_marksResult!),
          ],
        ],
      );

  Widget _buildMarksResult(MarksCalculation result) => Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Calculation result',
                  style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 12),
              _ResultLine(
                label: 'Total marks',
                value:
                    '${_number(result.totalObtained)} / ${_number(result.totalMaximum)}',
              ),
              _ResultLine(
                  label: 'Percentage',
                  value: '${result.percentage.toStringAsFixed(2)}%'),
              if (result.weightedPercentage != null)
                _ResultLine(
                  label: 'Weighted percentage',
                  value: '${result.weightedPercentage!.toStringAsFixed(2)}%',
                ),
              const Divider(),
              const Text(
                'Weighted percentage uses the weights entered for every component. '
                'It is a calculator result, not an official grade or pass decision.',
              ),
            ],
          ),
        ),
      );

  Widget _buildAttendanceCalculator() => ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const _OfflineNote(
            text:
                'Uses attended and conducted class counts. No internet or attendance upload is required.',
          ),
          const SizedBox(height: 12),
          Text('Attendance inputs',
              style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 12),
          TextField(
            controller: _attendedController,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(
              labelText: 'Classes attended',
              prefixIcon: Icon(Icons.check_circle_outline),
            ),
            onChanged: (_) => setState(() => _attendanceResult = null),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _conductedController,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(
              labelText: 'Classes conducted',
              prefixIcon: Icon(Icons.calendar_month_outlined),
            ),
            onChanged: (_) => setState(() => _attendanceResult = null),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _targetController,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(
              labelText: 'Target attendance percentage',
              suffixText: '%',
            ),
            onChanged: (_) => setState(() => _attendanceResult = null),
          ),
          const SizedBox(height: 14),
          FilledButton.icon(
            onPressed: _calculateAttendance,
            icon: const Icon(Icons.calculate),
            label: const Text('Calculate attendance'),
          ),
          if (_attendanceError != null) ...[
            const SizedBox(height: 12),
            _ResultCard(
                title: 'Check your inputs',
                message: _attendanceError!,
                error: true),
          ],
          if (_attendanceResult != null) ...[
            const SizedBox(height: 12),
            _buildAttendanceResult(_attendanceResult!),
          ],
        ],
      );

  Widget _buildAttendanceResult(AttendanceCalculation result) => Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Attendance result',
                  style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 12),
              _ResultLine(
                label: 'Current attendance',
                value: result.percentage == null
                    ? 'No classes conducted'
                    : '${result.percentage!.toStringAsFixed(2)}%',
              ),
              _ResultLine(
                label: 'Attendance count',
                value: '${result.attended} / ${result.conducted}',
              ),
              _ResultLine(
                label: 'Target',
                value: '${result.targetPercentage.toStringAsFixed(2)}%',
              ),
              const Divider(),
              _ResultLine(
                label: 'Consecutive classes to attend',
                value: result.classesToAttend == null
                    ? 'Cannot reach 100% with a finite number of classes'
                    : result.classesToAttend.toString(),
              ),
              _ResultLine(
                label: 'Additional classes you can miss',
                value: result.additionalAbsencesAllowed == null
                    ? 'No restriction at a 0% target'
                    : result.additionalAbsencesAllowed.toString(),
              ),
              const SizedBox(height: 8),
              const Text(
                'This is a mathematical estimate based on the counts entered. '
                'College rules about cancelled or combined classes may change the official total.',
              ),
            ],
          ),
        ),
      );
}

class _MarksRow {
  final obtained = TextEditingController();
  final maximum = TextEditingController();
  final weight = TextEditingController();

  void dispose() {
    obtained.dispose();
    maximum.dispose();
    weight.dispose();
  }
}

class _MarksComponentCard extends StatelessWidget {
  const _MarksComponentCard({
    super.key,
    required this.index,
    required this.row,
    required this.canRemove,
    required this.onRemove,
    required this.onChanged,
  });

  final int index;
  final _MarksRow row;
  final bool canRemove;
  final VoidCallback onRemove;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) => Card(
        margin: const EdgeInsets.only(bottom: 10),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text('Component ${index + 1}',
                        style: Theme.of(context).textTheme.titleMedium),
                  ),
                  if (canRemove)
                    IconButton(
                      tooltip: 'Remove component',
                      onPressed: onRemove,
                      icon: const Icon(Icons.delete_outline),
                    ),
                ],
              ),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: row.obtained,
                      keyboardType:
                          const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(labelText: 'Obtained'),
                      onChanged: (_) => onChanged(),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: row.maximum,
                      keyboardType:
                          const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(labelText: 'Maximum'),
                      onChanged: (_) => onChanged(),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: row.weight,
                      keyboardType:
                          const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(
                        labelText: 'Weight %',
                        hintText: 'Optional',
                      ),
                      onChanged: (_) => onChanged(),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      );
}

class _OfflineNote extends StatelessWidget {
  const _OfflineNote({required this.text});
  final String text;

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(Icons.offline_bolt_outlined),
              const SizedBox(width: 10),
              Expanded(child: Text(text)),
            ],
          ),
        ),
      );
}

class _ResultCard extends StatelessWidget {
  const _ResultCard({
    required this.title,
    required this.message,
    this.error = false,
  });

  final String title;
  final String message;
  final bool error;

  @override
  Widget build(BuildContext context) => Card(
        color: error ? Theme.of(context).colorScheme.errorContainer : null,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: Theme.of(context).textTheme.titleMedium),
              Text(message),
            ],
          ),
        ),
      );
}

class _ResultLine extends StatelessWidget {
  const _ResultLine({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: Text(label)),
            const SizedBox(width: 12),
            Flexible(
              child: Text(
                value,
                textAlign: TextAlign.end,
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
            ),
          ],
        ),
      );
}

String _number(double value) => value == value.roundToDouble()
    ? value.toStringAsFixed(0)
    : value.toStringAsFixed(2);
