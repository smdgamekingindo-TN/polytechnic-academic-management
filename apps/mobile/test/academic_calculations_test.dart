import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/academic_calculations.dart';

void main() {
  group('marks calculator', () {
    test('calculates totals and percentage without assuming a grade formula',
        () {
      final result = AcademicCalculations.calculateMarks(const [
        MarksComponent(obtained: 18, maximum: 20),
        MarksComponent(obtained: 42, maximum: 50),
      ]);

      expect(result.totalObtained, 60);
      expect(result.totalMaximum, 70);
      expect(result.percentage, closeTo(85.7142857, 0.0001));
      expect(result.weightedPercentage, isNull);
    });

    test('calculates weighted percentage from explicit component weights', () {
      final result = AcademicCalculations.calculateMarks(const [
        MarksComponent(obtained: 18, maximum: 20, weight: 40),
        MarksComponent(obtained: 40, maximum: 50, weight: 60),
      ]);

      expect(result.weightedPercentage, closeTo(84, 0.0001));
    });

    test('rejects partial weighting and marks outside maximum', () {
      expect(
        () => AcademicCalculations.calculateMarks(const [
          MarksComponent(obtained: 18, maximum: 20, weight: 40),
          MarksComponent(obtained: 40, maximum: 50),
        ]),
        throwsArgumentError,
      );
      expect(
        () => AcademicCalculations.calculateMarks(const [
          MarksComponent(obtained: 21, maximum: 20),
        ]),
        throwsArgumentError,
      );
    });
  });

  group('attendance calculator', () {
    test('calculates current percentage and additional classes needed', () {
      final result = AcademicCalculations.calculateAttendance(
        attended: 80,
        conducted: 100,
        targetPercentage: 85,
      );

      expect(result.percentage, 80);
      expect(result.classesToAttend, 34);
      expect(result.additionalAbsencesAllowed, 0);
    });

    test('calculates how many future classes can be missed', () {
      final result = AcademicCalculations.calculateAttendance(
        attended: 80,
        conducted: 100,
        targetPercentage: 75,
      );

      expect(result.classesToAttend, 0);
      expect(result.additionalAbsencesAllowed, 6);
    });

    test('does not claim finite recovery to a 100 percent target', () {
      final result = AcademicCalculations.calculateAttendance(
        attended: 9,
        conducted: 10,
        targetPercentage: 100,
      );

      expect(result.classesToAttend, isNull);
      expect(result.additionalAbsencesAllowed, 0);
    });

    test('handles zero conducted classes and validates input', () {
      final result = AcademicCalculations.calculateAttendance(
        attended: 0,
        conducted: 0,
        targetPercentage: 75,
      );
      expect(result.percentage, isNull);
      expect(result.classesToAttend, 0);

      expect(
        () => AcademicCalculations.calculateAttendance(
          attended: 11,
          conducted: 10,
          targetPercentage: 75,
        ),
        throwsArgumentError,
      );
    });
  });
}
