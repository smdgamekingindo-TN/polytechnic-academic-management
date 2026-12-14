// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/academic_calculators_screen.dart';

void main() {
  testWidgets('AcademicCalculatorsScreen computes marks and attendance offline',
      (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: AcademicCalculatorsScreen()),
    );
    await tester.pumpAndSettle();

    await tester.enterText(
      find.widgetWithText(TextField, 'Obtained').first,
      '40',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Maximum').first,
      '50',
    );
    await tester.tap(find.text('Calculate marks'));
    await tester.pumpAndSettle();

    expect(find.text('Calculation result'), findsOneWidget);
    expect(find.textContaining('80.00%'), findsOneWidget);

    await tester.tap(find.text('Attendance'));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.widgetWithText(TextField, 'Classes attended'),
      '30',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Classes conducted'),
      '40',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Target attendance percentage'),
      '75',
    );
    await tester.tap(find.text('Calculate attendance'));
    await tester.pumpAndSettle();

    expect(find.textContaining('75.00%'), findsAtLeastNWidgets(1));
  });
}
