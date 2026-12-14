class MarksComponent {
  const MarksComponent({
    required this.obtained,
    required this.maximum,
    this.weight,
  });

  final double obtained;
  final double maximum;
  final double? weight;
}

class MarksCalculation {
  const MarksCalculation({
    required this.totalObtained,
    required this.totalMaximum,
    required this.percentage,
    required this.weightedPercentage,
  });

  final double totalObtained;
  final double totalMaximum;
  final double percentage;
  final double? weightedPercentage;
}

class AttendanceCalculation {
  const AttendanceCalculation({
    required this.attended,
    required this.conducted,
    required this.percentage,
    required this.targetPercentage,
    required this.classesToAttend,
    required this.additionalAbsencesAllowed,
  });

  final int attended;
  final int conducted;
  final double? percentage;
  final double targetPercentage;

  /// Null means the target cannot be reached by attending a finite number
  /// of additional classes (for example, below 100% when the target is 100%).
  final int? classesToAttend;

  /// Null means there is no attendance threshold to constrain absences.
  final int? additionalAbsencesAllowed;
}

class AcademicCalculations {
  const AcademicCalculations._();

  static MarksCalculation calculateMarks(List<MarksComponent> components) {
    if (components.isEmpty) {
      throw ArgumentError('Add at least one marks component.');
    }

    var totalObtained = 0.0;
    var totalMaximum = 0.0;
    var weightedTotal = 0.0;
    var totalWeight = 0.0;
    var hasWeight = false;

    for (final component in components) {
      final obtained = component.obtained;
      final maximum = component.maximum;
      final weight = component.weight;

      if (!obtained.isFinite ||
          !maximum.isFinite ||
          maximum <= 0 ||
          obtained < 0 ||
          obtained > maximum) {
        throw ArgumentError(
            'Obtained marks must be between zero and a positive maximum.');
      }
      if (weight != null) {
        if (!weight.isFinite || weight <= 0 || weight > 100) {
          throw ArgumentError(
              'Each weight must be greater than zero and at most 100.');
        }
        hasWeight = true;
        weightedTotal += (obtained / maximum) * weight;
        totalWeight += weight;
      }

      totalObtained += obtained;
      totalMaximum += maximum;
    }

    if (hasWeight && components.any((component) => component.weight == null)) {
      throw ArgumentError(
          'Enter a weight for every component or leave all weights blank.');
    }

    return MarksCalculation(
      totalObtained: totalObtained,
      totalMaximum: totalMaximum,
      percentage: totalObtained / totalMaximum * 100,
      weightedPercentage: hasWeight ? weightedTotal / totalWeight * 100 : null,
    );
  }

  static AttendanceCalculation calculateAttendance({
    required int attended,
    required int conducted,
    required double targetPercentage,
  }) {
    if (conducted < 0 || attended < 0 || attended > conducted) {
      throw ArgumentError(
          'Attended classes must be between zero and conducted classes.');
    }
    if (!targetPercentage.isFinite ||
        targetPercentage < 0 ||
        targetPercentage > 100) {
      throw ArgumentError('Target percentage must be between 0 and 100.');
    }

    final percentage = conducted == 0 ? null : attended / conducted * 100;
    int? classesToAttend;
    if (targetPercentage == 0 ||
        (percentage != null && percentage >= targetPercentage)) {
      classesToAttend = 0;
    } else if (targetPercentage == 100) {
      classesToAttend = null;
    } else {
      final required = (targetPercentage * conducted - 100 * attended) /
          (100 - targetPercentage);
      classesToAttend = required <= 0 ? 0 : required.ceil();
    }

    int? additionalAbsencesAllowed;
    if (targetPercentage == 0) {
      additionalAbsencesAllowed = null;
    } else if (percentage == null || percentage < targetPercentage) {
      additionalAbsencesAllowed = 0;
    } else {
      final allowance = attended * 100 / targetPercentage - conducted;
      additionalAbsencesAllowed = allowance < 0 ? 0 : allowance.floor();
    }

    return AttendanceCalculation(
      attended: attended,
      conducted: conducted,
      percentage: percentage,
      targetPercentage: targetPercentage,
      classesToAttend: classesToAttend,
      additionalAbsencesAllowed: additionalAbsencesAllowed,
    );
  }
}
