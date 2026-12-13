import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/main.dart';

void main() {
  testWidgets('PAMS opens the teacher sign-in screen', (tester) async {
    await tester.pumpWidget(const PamsApp());

    expect(find.text('PAMS Teacher'), findsOneWidget);
    expect(find.text('College email'), findsOneWidget);
    expect(find.text('Password'), findsOneWidget);
    expect(find.text('Sign in'), findsOneWidget);
  });

  testWidgets('sign-in validates empty credentials without making a request',
      (tester) async {
    await tester.pumpWidget(const PamsApp());
    await tester.tap(find.text('Sign in'));
    await tester.pump();

    expect(find.text('Enter your college email and password.'), findsOneWidget);
  });
}
