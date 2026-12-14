import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/auth_session_store.dart';
import 'package:pams_mobile/main.dart';
import 'package:pams_mobile/session_controller.dart';

class _MemorySecureStorage implements SecureStorageBackend {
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

String _tokenWithExpiry(DateTime expiry) {
  final payload = base64Url
      .encode(
        utf8.encode(
          jsonEncode({'exp': expiry.millisecondsSinceEpoch ~/ 1000}),
        ),
      )
      .replaceAll('=', '');
  return 'header.$payload.signature';
}

Map<String, dynamic> _sessionPayload({
  required DateTime accessExpiry,
  required DateTime refreshExpiry,
  String refreshToken = 'refresh-1',
  String role = 'TEACHER',
}) {
  return {
    'accessToken': _tokenWithExpiry(accessExpiry),
    'refreshToken': refreshToken,
    'refreshTokenExpiresAt': refreshExpiry.toUtc().toIso8601String(),
    'accessTokenExpiresAt': accessExpiry.toUtc().toIso8601String(),
    'user': {'id': 'teacher-1', 'role': role},
  };
}

void main() {
  test('proactively refreshes expiring access token before action', () async {
    final backend = _MemorySecureStorage();
    final store = AuthSessionStore(backend: backend);
    final now = DateTime.utc(2026, 12, 14, 10, 0);
    final freshAccess = _tokenWithExpiry(
      now.add(const Duration(minutes: 15)),
    );
    var refreshCalls = 0;

    final controller = SessionController(
      sessionStore: store,
      now: () => now,
      isUnauthorized: (error) =>
          error is ApiException && error.statusCode == 401,
      onRefresh: (refreshToken) async {
        refreshCalls++;
        expect(refreshToken, 'refresh-1');
        return {
          'accessToken': freshAccess,
          'refreshToken': 'refresh-2',
          'refreshTokenExpiresAt':
              now.add(const Duration(days: 30)).toIso8601String(),
          'user': {'id': 'teacher-1', 'role': 'TEACHER'},
        };
      },
    );

    controller.setSession(
      _sessionPayload(
        accessExpiry: now.add(const Duration(seconds: 30)),
        refreshExpiry: now.add(const Duration(days: 10)),
      ),
    );

    final seenToken = await controller.runAuthenticated((token) async => token);
    expect(seenToken, freshAccess);
    expect(refreshCalls, 1);
    expect(controller.refreshToken, 'refresh-2');
    expect((await store.read())?['accessToken'], freshAccess);
  });

  test('coalesces concurrent 401 refreshes into a single rotation call',
      () async {
    final backend = _MemorySecureStorage();
    final store = AuthSessionStore(backend: backend);
    final now = DateTime.utc(2026, 12, 14, 10, 0);
    final oldAccess = _tokenWithExpiry(now.add(const Duration(minutes: 10)));
    final freshAccess = _tokenWithExpiry(now.add(const Duration(minutes: 25)));
    var refreshCalls = 0;

    final controller = SessionController(
      sessionStore: store,
      now: () => now,
      isUnauthorized: (error) =>
          error is ApiException && error.statusCode == 401,
      onRefresh: (_) async {
        refreshCalls++;
        await Future<void>.delayed(const Duration(milliseconds: 10));
        return {
          'accessToken': freshAccess,
          'refreshToken': 'refresh-2',
          'refreshTokenExpiresAt':
              now.add(const Duration(days: 30)).toIso8601String(),
          'user': {'id': 'teacher-1', 'role': 'TEACHER'},
        };
      },
    );

    controller.setSession(
      _sessionPayload(
        accessExpiry: now.add(const Duration(minutes: 10)),
        refreshExpiry: now.add(const Duration(days: 10)),
      ),
    );

    final results = await Future.wait([
      controller.runAuthenticated((token) async {
        if (token == oldAccess) {
          throw const ApiException(401, 'Expired');
        }
        return token;
      }),
      controller.runAuthenticated((token) async {
        if (token == oldAccess) {
          throw const ApiException(401, 'Expired');
        }
        return token;
      }),
    ]);

    expect(results, [freshAccess, freshAccess]);
    expect(refreshCalls, 1);
  });

  test('clears secure session on 401 refresh failure and notifies expiry',
      () async {
    final backend = _MemorySecureStorage();
    final store = AuthSessionStore(backend: backend);
    final now = DateTime.utc(2026, 12, 14, 10, 0);
    String? expiredMessage;

    final initial = _sessionPayload(
      accessExpiry: now.add(const Duration(minutes: 10)),
      refreshExpiry: now.add(const Duration(days: 10)),
    );
    await store.save(initial);

    final controller = SessionController(
      sessionStore: store,
      now: () => now,
      isUnauthorized: (error) =>
          error is ApiException && error.statusCode == 401,
      onSessionExpired: (message) => expiredMessage = message,
      onRefresh: (_) async => throw const ApiException(401, 'Revoked'),
    );
    controller.setSession(initial);

    await expectLater(
      controller.runAuthenticated((_) async {
        throw const ApiException(401, 'Expired');
      }),
      throwsA(isA<SessionExpiredException>()),
    );

    expect(expiredMessage, 'Your session expired. Sign in again.');
    expect(await store.read(), isNull);
    expect(controller.session, isNull);
  });

  test('allows ADMIN and HOD roles during token refresh', () async {
    for (final role in ['ADMIN', 'HOD']) {
      final backend = _MemorySecureStorage();
      final store = AuthSessionStore(backend: backend);
      final now = DateTime.utc(2026, 12, 14, 10, 0);
      final freshAccess = _tokenWithExpiry(
        now.add(const Duration(minutes: 15)),
      );

      final controller = SessionController(
        sessionStore: store,
        now: () => now,
        isUnauthorized: (error) =>
            error is ApiException && error.statusCode == 401,
        onRefresh: (_) async => {
          'accessToken': freshAccess,
          'refreshToken': 'refresh-2',
          'refreshTokenExpiresAt':
              now.add(const Duration(days: 30)).toIso8601String(),
          'user': {'id': 'user-1', 'role': role},
        },
      );

      controller.setSession(
        _sessionPayload(
          accessExpiry: now.add(const Duration(seconds: 30)),
          refreshExpiry: now.add(const Duration(days: 10)),
          role: role,
        ),
      );

      final seenToken =
          await controller.runAuthenticated((token) async => token);
      expect(seenToken, freshAccess);
      expect(controller.user?['role'], role);
    }
  });
}
