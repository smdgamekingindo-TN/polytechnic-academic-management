// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/auth_session_store.dart';
import 'package:pams_mobile/main.dart';

class TestSecureStorage implements SecureStorageBackend {
  @override
  Future<String?> read(String key) async => null;

  @override
  Future<void> write(String key, String value) async {}

  @override
  Future<void> delete(String key) async {}
}

Future<void> pumpApp(WidgetTester tester) async {
  await tester.pumpWidget(
    PamsApp(sessionStore: AuthSessionStore(backend: TestSecureStorage())),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('PAMS opens the teacher sign-in screen', (tester) async {
    await pumpApp(tester);

    expect(find.text('PAMS Teacher'), findsOneWidget);
    expect(find.text('College email'), findsOneWidget);
    expect(find.text('Password'), findsOneWidget);
    expect(find.text('Sign in'), findsOneWidget);
  });

  testWidgets('sign-in validates empty credentials without making a request',
      (tester) async {
    await pumpApp(tester);
    await tester.tap(find.text('Sign in'));
    await tester.pump();

    expect(find.text('Enter your college email and password.'), findsOneWidget);
  });

  testWidgets('sign-in screen toggles password visibility', (tester) async {
    await pumpApp(tester);

    expect(find.byIcon(Icons.visibility_outlined), findsOneWidget);
    await tester.tap(find.byIcon(Icons.visibility_outlined));
    await tester.pump();

    expect(find.byIcon(Icons.visibility_off_outlined), findsOneWidget);
  });
}
