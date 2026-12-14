// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/pams_shell.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

List<WorkspaceDestination> _buildDestinations() {
  final labels = [
    'College',
    'Attendance',
    'Marks',
    'Timetable',
    'Papers',
    'Resources',
    'Allocations',
    'Reports',
    'Calculators',
  ];
  return [
    for (final label in labels)
      WorkspaceDestination(
        id: label.toLowerCase(),
        label: label,
        icon: Icons.circle_outlined,
        selectedIcon: Icons.circle,
        builder: (_) => Center(child: Text('Body: $label')),
      ),
  ];
}

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  testWidgets('desktop width uses NavigationRail and shows all destinations',
      (tester) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: PamsWorkspaceShell(
          user: const {
            'id': '',
            'role': 'ADMIN',
            'fullName': 'Principal Admin',
          },
          onSignOut: () async {},
          destinations: _buildDestinations(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(NavigationRail), findsOneWidget);
    expect(find.byType(NavigationBar), findsNothing);
    expect(find.text('Principal Admin'), findsOneWidget);
    expect(find.text('ADMIN'), findsOneWidget);
    expect(find.text('Body: College'), findsOneWidget);

    await tester.tap(find.text('Reports'));
    await tester.pumpAndSettle();
    expect(find.text('Body: Reports'), findsOneWidget);
  });

  testWidgets('mobile width groups >5 destinations under More sheet',
      (tester) async {
    tester.view.physicalSize = const Size(400, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    var signedOut = false;
    await tester.pumpWidget(
      MaterialApp(
        home: PamsWorkspaceShell(
          user: const {
            'id': '',
            'role': 'TEACHER',
            'fullName': 'Prof. Demo',
          },
          onSignOut: () async {
            signedOut = true;
          },
          destinations: _buildDestinations(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(NavigationBar), findsOneWidget);
    expect(find.byType(NavigationRail), findsNothing);
    expect(find.text('More'), findsOneWidget);
    expect(find.text('Body: College'), findsOneWidget);

    await tester.tap(find.text('More'));
    await tester.pumpAndSettle();

    expect(find.text('Prof. Demo'), findsOneWidget);
    expect(find.text('Reports'), findsOneWidget);
    await tester.tap(find.text('Reports'));
    await tester.pumpAndSettle();
    expect(find.text('Body: Reports'), findsOneWidget);

    await tester.tap(find.text('More'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();
    expect(signedOut, isTrue);
  });
}
