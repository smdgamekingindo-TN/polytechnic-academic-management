import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/auth_session_store.dart';

class MemorySecureStorage implements SecureStorageBackend {
  final values = <String, String>{};

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async {
    values[key] = value;
  }

  @override
  Future<void> delete(String key) async {
    values.remove(key);
  }
}

String tokenWithExpiry(DateTime expiry) {
  final payload = base64Url
      .encode(utf8.encode(
        jsonEncode({'exp': expiry.millisecondsSinceEpoch ~/ 1000}),
      ))
      .replaceAll('=', '');
  return 'header.$payload.signature';
}

void main() {
  late MemorySecureStorage backend;
  late AuthSessionStore store;

  setUp(() {
    backend = MemorySecureStorage();
    store = AuthSessionStore(backend: backend);
  });

  test('saves and restores the complete session as one secure value', () async {
    final accessToken = tokenWithExpiry(
        DateTime.now().toUtc().add(const Duration(minutes: 15)));
    final response = {
      'accessToken': accessToken,
      'refreshToken': 'refresh-token-value',
      'refreshTokenExpiresAt': DateTime.now()
          .toUtc()
          .add(const Duration(days: 30))
          .toIso8601String(),
      'user': {'id': 'teacher-1', 'role': 'TEACHER'},
    };

    await store.save(response);
    final restored = await store.read();

    expect(restored?['accessToken'], accessToken);
    expect(restored?['refreshToken'], 'refresh-token-value');
    expect((restored?['user'] as Map)['id'], 'teacher-1');
    expect(backend.values, hasLength(1));
  });

  test('clears malformed stored session instead of reusing it', () async {
    backend.values['pams.auth.session.v1'] = '{"accessToken":';
    expect(await store.read(), isNull);
    expect(backend.values, isEmpty);
  });

  test('rejects malformed access tokens before storing credentials', () async {
    await expectLater(
      store.save({
        'accessToken': 'not-a-jwt',
        'refreshToken': 'refresh-token-value',
        'refreshTokenExpiresAt': DateTime.now()
            .toUtc()
            .add(const Duration(days: 30))
            .toIso8601String(),
        'user': {'id': 'teacher-1', 'role': 'TEACHER'},
      }),
      throwsFormatException,
    );
    expect(backend.values, isEmpty);
  });

  test('treats tokens expiring within one minute as unusable', () {
    final now = DateTime.utc(2026, 12, 14, 10);
    expect(
      AuthSessionStore.accessTokenIsUsable({
        'accessTokenExpiresAt':
            now.add(const Duration(seconds: 30)).toIso8601String(),
      }, now: now),
      isFalse,
    );
    expect(
      AuthSessionStore.accessTokenIsUsable({
        'accessTokenExpiresAt':
            now.add(const Duration(minutes: 2)).toIso8601String(),
      }, now: now),
      isTrue,
    );
  });
}
