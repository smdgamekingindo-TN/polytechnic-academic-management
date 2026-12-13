import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/main.dart';

void main() {
  testWidgets('PAMS home screen shows the core academic modules', (
    tester,
  ) async {
    await tester.pumpWidget(const PamsApp());

    expect(find.text('PAMS'), findsOneWidget);
    expect(find.text('College setup'), findsOneWidget);
    expect(find.text('Timetable'), findsOneWidget);
    expect(find.text('Question papers'), findsOneWidget);
    expect(find.text('Marks'), findsOneWidget);
    expect(find.text('Attendance'), findsOneWidget);

    // Reports is below the initial viewport in the scrollable home screen.
    // Scroll it into view before asserting that it is rendered.
    await tester.scrollUntilVisible(
      find.text('Reports'),
      300,
      scrollable: find.byType(Scrollable),
    );
    expect(find.text('Reports'), findsOneWidget);
  });
}
