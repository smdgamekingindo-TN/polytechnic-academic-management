import 'dart:convert';
import 'dart:io';

import 'package:path/path.dart' as p;

/// Pure-Dart PDF 1.4 generator with zero native/plugin dependencies.
/// Produces valid, printable PDF files on Android, Windows, and Linux.
class PdfExportHelper {
  const PdfExportHelper._();

  static String _escapePdfText(String input) {
    final sanitized = input
        .replaceAll(RegExp(r'[^\x20-\x7E]'), ' ')
        .replaceAll('\\', '\\\\')
        .replaceAll('(', '\\(')
        .replaceAll(')', '\\)');
    return sanitized;
  }

  static List<String> _wrapLine(String text, int maxChars) {
    if (text.length <= maxChars) return [text];
    final words = text.split(' ');
    final lines = <String>[];
    var current = StringBuffer();
    for (final word in words) {
      if (current.isEmpty) {
        current.write(word);
      } else if (current.length + 1 + word.length <= maxChars) {
        current.write(' $word');
      } else {
        lines.add(current.toString());
        current = StringBuffer(word);
      }
    }
    if (current.isNotEmpty) lines.add(current.toString());
    return lines;
  }

  static List<int> buildPdfBytes({
    required String title,
    String? subtitle,
    required List<String> lines,
  }) {
    final wrapped = <String>[];
    for (final line in lines) {
      if (line.trim().isEmpty) {
        wrapped.add('');
      } else {
        wrapped.addAll(_wrapLine(line, 88));
      }
    }

    const linesPerPage = 48;
    final pages = <List<String>>[];
    for (var i = 0; i < wrapped.length; i += linesPerPage) {
      pages.add(wrapped.sublist(
        i,
        i + linesPerPage > wrapped.length ? wrapped.length : i + linesPerPage,
      ));
    }
    if (pages.isEmpty) pages.add(['']);

    // Object IDs:
    // 1: Catalog, 2: Pages, 3: Font Regular, 4: Font Bold
    // Per page p (0..n-1): Page obj = 5 + p*2, Content obj = 6 + p*2
    final objects = <int, String>{};
    final pageIds = <int>[];

    for (var pIdx = 0; pIdx < pages.length; pIdx++) {
      final pageObjId = 5 + pIdx * 2;
      final contentObjId = 6 + pIdx * 2;
      pageIds.add(pageObjId);

      final stream = StringBuffer()..writeln('BT');
      var y = 760;
      if (pIdx == 0) {
        stream.writeln('/F2 15 Tf');
        stream.writeln('50 $y Td');
        stream.writeln('(${_escapePdfText(title)}) Tj');
        y -= 20;
        if (subtitle != null && subtitle.isNotEmpty) {
          stream.writeln('/F1 10 Tf');
          stream.writeln('0 -20 Td');
          stream.writeln('(${_escapePdfText(subtitle)}) Tj');
          y -= 16;
        }
        stream.writeln('/F1 10 Tf');
        stream.writeln('0 -22 Td');
      } else {
        stream.writeln('/F1 10 Tf');
        stream.writeln('50 $y Td');
      }

      for (final line in pages[pIdx]) {
        stream.writeln('(${_escapePdfText(line)}) Tj');
        stream.writeln('0 -14 Td');
      }
      stream.writeln('ET');

      final contentStr = stream.toString();
      objects[pageObjId] =
          '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] '
          '/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> '
          '/Contents $contentObjId 0 R >>';
      objects[contentObjId] =
          '<< /Length ${utf8.encode(contentStr).length} >>\nstream\n$contentStr\nendstream';
    }

    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[2] =
        '<< /Type /Pages /Kids [${pageIds.map((id) => '$id 0 R').join(' ')}] /Count ${pageIds.length} >>';
    objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
    objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';

    final out = StringBuffer()..writeln('%PDF-1.4');
    final offsets = <int, int>{};
    final maxId = 4 + pages.length * 2;

    for (var id = 1; id <= maxId; id++) {
      offsets[id] = utf8.encode(out.toString()).length;
      out.writeln('$id 0 obj');
      out.writeln(objects[id]);
      out.writeln('endobj');
    }

    final xrefOffset = utf8.encode(out.toString()).length;
    out.writeln('xref');
    out.writeln('0 ${maxId + 1}');
    out.writeln('0000000000 65535 f ');
    for (var id = 1; id <= maxId; id++) {
      out.writeln('${offsets[id]!.toString().padLeft(10, '0')} 00000 n ');
    }
    out.writeln('trailer');
    out.writeln('<< /Size ${maxId + 1} /Root 1 0 R >>');
    out.writeln('startxref');
    out.writeln('$xrefOffset');
    out.writeln('%%EOF');

    return utf8.encode(out.toString());
  }

  static Future<Directory> resolveExportDirectory() async {
    final candidates = <Directory>[];
    if (Platform.isAndroid) {
      candidates.add(Directory('/storage/emulated/0/Download'));
    } else if (Platform.isWindows) {
      final home = Platform.environment['USERPROFILE'];
      if (home != null && home.isNotEmpty) {
        candidates.add(Directory(p.join(home, 'Downloads')));
        candidates.add(Directory(p.join(home, 'Documents')));
      }
    } else {
      final home = Platform.environment['HOME'];
      if (home != null && home.isNotEmpty) {
        candidates.add(Directory(p.join(home, 'Downloads')));
        candidates.add(Directory(p.join(home, 'Documents')));
      }
    }
    candidates.add(Directory.systemTemp);

    for (final dir in candidates) {
      try {
        if (await dir.exists()) {
          final probe = File(p.join(dir.path,
              '.pams_write_probe_${DateTime.now().microsecondsSinceEpoch}'));
          await probe.writeAsString('ok');
          await probe.delete();
          return dir;
        }
      } catch (_) {
        // Fall through to the next candidate directory.
      }
    }
    return Directory.systemTemp;
  }

  static Future<String> saveTextFile({
    required String fileName,
    required String content,
  }) async {
    final dir = await resolveExportDirectory();
    final outPath = p.join(dir.path, fileName);
    await File(outPath).writeAsString(content, flush: true);
    return outPath;
  }

  static Future<String> saveBytesFile({
    required String fileName,
    required List<int> bytes,
  }) async {
    final dir = await resolveExportDirectory();
    final outPath = p.join(dir.path, fileName);
    await File(outPath).writeAsBytes(bytes, flush: true);
    return outPath;
  }

  static Future<String> savePdf({
    required String fileName,
    required String title,
    String? subtitle,
    required List<String> lines,
  }) async {
    final safeName = fileName.endsWith('.pdf') ? fileName : '$fileName.pdf';
    final dir = await resolveExportDirectory();
    final outPath = p.join(dir.path, safeName);
    final bytes = buildPdfBytes(title: title, subtitle: subtitle, lines: lines);
    await File(outPath).writeAsBytes(bytes, flush: true);
    return outPath;
  }
}
