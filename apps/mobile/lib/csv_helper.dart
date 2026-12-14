class ParsedCsv {
  const ParsedCsv({required this.headers, required this.rows});

  final List<String> headers;
  final List<Map<String, String>> rows;
}

class CsvHelper {
  const CsvHelper._();

  static List<List<String>> parseMatrix(String input) {
    final rows = <List<String>>[];
    var currentRow = <String>[];
    final currentCell = StringBuffer();
    var inQuotes = false;

    for (var i = 0; i < input.length; i++) {
      final char = input[i];
      if (inQuotes) {
        if (char == '"') {
          if (i + 1 < input.length && input[i + 1] == '"') {
            currentCell.write('"');
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          currentCell.write(char);
        }
      } else {
        if (char == '"') {
          inQuotes = true;
        } else if (char == ',') {
          currentRow.add(currentCell.toString().trim());
          currentCell.clear();
        } else if (char == '\r') {
          if (i + 1 < input.length && input[i + 1] == '\n') {
            i++;
          }
          currentRow.add(currentCell.toString().trim());
          currentCell.clear();
          if (currentRow.any((cell) => cell.isNotEmpty)) {
            rows.add(currentRow);
          }
          currentRow = <String>[];
        } else if (char == '\n') {
          currentRow.add(currentCell.toString().trim());
          currentCell.clear();
          if (currentRow.any((cell) => cell.isNotEmpty)) {
            rows.add(currentRow);
          }
          currentRow = <String>[];
        } else {
          currentCell.write(char);
        }
      }
    }

    currentRow.add(currentCell.toString().trim());
    if (currentRow.any((cell) => cell.isNotEmpty)) {
      rows.add(currentRow);
    }

    return rows;
  }

  static ParsedCsv parseWithHeaders(String input) {
    final matrix = parseMatrix(input);
    if (matrix.isEmpty) {
      return const ParsedCsv(headers: [], rows: []);
    }

    final rawHeaders = matrix.first;
    final headers = <String>[
      for (var i = 0; i < rawHeaders.length; i++)
        rawHeaders[i].isNotEmpty ? rawHeaders[i] : 'Column ${i + 1}',
    ];

    final rows = <Map<String, String>>[];
    for (var r = 1; r < matrix.length; r++) {
      final values = matrix[r];
      if (!values.any((v) => v.isNotEmpty)) continue;
      final row = <String, String>{};
      for (var c = 0; c < headers.length; c++) {
        row[headers[c]] = c < values.length ? values[c] : '';
      }
      rows.add(row);
    }

    return ParsedCsv(headers: headers, rows: rows);
  }

  static String? guessHeader(List<String> headers, List<String> candidates) {
    for (final candidate in candidates) {
      final normalizedCandidate =
          candidate.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
      for (final header in headers) {
        final normalizedHeader =
            header.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
        if (normalizedHeader == normalizedCandidate ||
            normalizedHeader.contains(normalizedCandidate)) {
          return header;
        }
      }
    }
    return headers.isNotEmpty ? headers.first : null;
  }
}
