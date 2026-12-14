import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Narrow interface so session persistence can be tested without platform
/// channels or exposing credentials to the ordinary SQLite database.
abstract interface class SecureStorageBackend {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

class FlutterSecureStorageBackend implements SecureStorageBackend {
  FlutterSecureStorageBackend({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

/// Stores the complete authentication session as one encrypted value.
class AuthSessionStore {
  AuthSessionStore({SecureStorageBackend? backend})
      : _backend = backend ?? FlutterSecureStorageBackend();

  static const _sessionKey = 'pams.auth.session.v1';
  final SecureStorageBackend _backend;

  Future<void> save(Map<String, dynamic> response) async {
    final accessToken = response['accessToken'];
    final refreshToken = response['refreshToken'];
    final refreshExpiry = response['refreshTokenExpiresAt'];
    final user = response['user'];

    if (accessToken is! String ||
        refreshToken is! String ||
        refreshExpiry is! String ||
        user is! Map) {
      throw const FormatException(
          'The API returned an incomplete auth session.');
    }

    final accessExpiry = accessTokenExpiry(accessToken);
    if (accessExpiry == null) {
      throw const FormatException('The API returned an invalid access token.');
    }

    final session = <String, dynamic>{
      'accessToken': accessToken,
      'refreshToken': refreshToken,
      'refreshTokenExpiresAt': refreshExpiry,
      'accessTokenExpiresAt': accessExpiry.toUtc().toIso8601String(),
      'user': Map<String, dynamic>.from(user),
    };
    await _backend.write(_sessionKey, jsonEncode(session));
  }

  Future<Map<String, dynamic>?> read() async {
    final encoded = await _backend.read(_sessionKey);
    if (encoded == null || encoded.isEmpty) return null;

    try {
      final decoded = jsonDecode(encoded);
      if (decoded is! Map) {
        throw const FormatException('Invalid stored session.');
      }
      final session = Map<String, dynamic>.from(decoded);
      if (session['accessToken'] is! String ||
          session['refreshToken'] is! String ||
          session['accessTokenExpiresAt'] is! String ||
          session['refreshTokenExpiresAt'] is! String ||
          session['user'] is! Map) {
        throw const FormatException('Incomplete stored session.');
      }
      return session;
    } on FormatException {
      await clear();
      return null;
    }
  }

  Future<void> clear() => _backend.delete(_sessionKey);

  static DateTime? accessTokenExpiry(String token) {
    final parts = token.split('.');
    if (parts.length != 3) return null;
    try {
      final payload = jsonDecode(
        utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
      );
      if (payload is! Map || payload['exp'] is! num) return null;
      return DateTime.fromMillisecondsSinceEpoch(
        (payload['exp'] as num).toInt() * 1000,
        isUtc: true,
      );
    } on FormatException {
      return null;
    }
  }

  static bool accessTokenIsUsable(
    Map<String, dynamic> session, {
    DateTime? now,
  }) {
    final expiry = DateTime.tryParse(
      session['accessTokenExpiresAt'] as String? ?? '',
    );
    return expiry != null &&
        expiry.isAfter((now ?? DateTime.now()).toUtc().add(
              const Duration(seconds: 60),
            ));
  }
}
