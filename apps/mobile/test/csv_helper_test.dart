import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/csv_helper.dart';

void main() {
  test('parses quoted CSV cells and guesses student headers', () {
    const csv =
        'Student PIN,"Full Name"\r\n26CM001,"Rao, Asha"\r\n26CM002,Kiran\n';
    final parsed = CsvHelper.parseWithHeaders(csv);

    expect(parsed.headers, ['Student PIN', 'Full Name']);
    expect(parsed.rows.length, 2);
    expect(parsed.rows[0]['Student PIN'], '26CM001');
    expect(parsed.rows[0]['Full Name'], 'Rao, Asha');

    expect(
      CsvHelper.guessHeader(parsed.headers, ['pin', 'rollno']),
      'Student PIN',
    );
    expect(
      CsvHelper.guessHeader(parsed.headers, ['fullname', 'name']),
      'Full Name',
    );
  });

  test('handles empty CSV safely', () {
    final parsed = CsvHelper.parseWithHeaders('   \n  ');
    expect(parsed.headers, isEmpty);
    expect(parsed.rows, isEmpty);
  });
}
