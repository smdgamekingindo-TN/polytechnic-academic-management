import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/pdf_export_helper.dart';

void main() {
  test('generates valid multi-page PDF 1.4 bytes with escaped text', () {
    final lines = List.generate(
      60,
      (i) => 'Line ${i + 1}: (Sample) \\ text for PAMS PDF export',
    );
    final bytes = PdfExportHelper.buildPdfBytes(
      title: 'PAMS Test Report',
      subtitle: 'Synthetic Unit Test',
      lines: lines,
    );
    final content = utf8.decode(bytes);

    expect(content, startsWith('%PDF-1.4'));
    expect(content, contains('/Count 2'));
    expect(content, contains('PAMS Test Report'));
    expect(content, contains('\\(Sample\\) \\\\ text'));
    expect(content.trimRight(), endsWith('%%EOF'));
  });

  test('resolveExportDirectory returns an existing directory', () async {
    final dir = await PdfExportHelper.resolveExportDirectory();
    expect(await dir.exists(), isTrue);
  });
}
