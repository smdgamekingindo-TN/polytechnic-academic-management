import 'dart:async';

import 'auth_session_store.dart';

/// Thrown when the refresh token is expired, revoked, or no longer valid for
/// a teacher account and the user must sign in again.
class SessionExpiredException implements Exception {
  const SessionExpiredException([
    this.message = 'Your session expired. Sign in again.',
  ]);

  final String message;

  @override
  String toString() => message;
}

typedef RefreshSessionCallback = Future<Map<String, dynamic>> Function(
  String refreshToken,
);

typedef IsUnauthorizedError = bool Function(Object error);

/// Coordinates active-session access tokens, single-flight refresh rotation,
/// and secure session persistence without touching local SQLite drafts.
class SessionController {
  SessionController({
    required AuthSessionStore sessionStore,
    required RefreshSessionCallback onRefresh,
    required IsUnauthorizedError isUnauthorized,
    void Function(String message)? onSessionExpired,
    DateTime Function()? now,
  })  : _sessionStore = sessionStore,
        _onRefresh = onRefresh,
        _isUnauthorized = isUnauthorized,
        _onSessionExpired = onSessionExpired,
        _now = now ?? DateTime.now;

  final AuthSessionStore _sessionStore;
  final RefreshSessionCallback _onRefresh;
  final IsUnauthorizedError _isUnauthorized;
  final void Function(String message)? _onSessionExpired;
  final DateTime Function() _now;

  Map<String, dynamic>? _session;
  Future<Map<String, dynamic>>? _inFlightRefresh;

  Map<String, dynamic>? get session => _session;
  String? get accessToken => _session?['accessToken'] as String?;
  String? get refreshToken => _session?['refreshToken'] as String?;
  Map<String, dynamic>? get user => _session?['user'] is Map
      ? Map<String, dynamic>.from(_session!['user'] as Map)
      : null;

  void setSession(Map<String, dynamic>? next) {
    _session = next == null ? null : Map<String, dynamic>.from(next);
  }

  Future<T> runAuthenticated<T>(
    Future<T> Function(String accessToken) action,
  ) async {
    var active = _session;
    if (active == null) {
      throw const SessionExpiredException();
    }

    if (!AuthSessionStore.accessTokenIsUsable(active, now: _now())) {
      active = await _refreshSingleFlight();
    }

    try {
      return await action(active['accessToken'] as String);
    } catch (error) {
      if (!_isUnauthorized(error)) rethrow;
      final refreshed = await _refreshSingleFlight();
      return await action(refreshed['accessToken'] as String);
    }
  }

  Future<Map<String, dynamic>> _refreshSingleFlight() {
    final existing = _inFlightRefresh;
    if (existing != null) return existing;

    final future = _performRefresh().whenComplete(() {
      _inFlightRefresh = null;
    });
    _inFlightRefresh = future;
    return future;
  }

  Future<Map<String, dynamic>> _performRefresh() async {
    final current = _session;
    if (current == null) {
      throw const SessionExpiredException();
    }

    final refreshExpiry = DateTime.tryParse(
      current['refreshTokenExpiresAt'] as String? ?? '',
    );
    if (refreshExpiry == null || !refreshExpiry.isAfter(_now().toUtc())) {
      await _expireSession('Your session expired. Sign in again.');
    }

    try {
      final next = await _onRefresh(current['refreshToken'] as String);
      final nextUser = next['user'];
      const allowedRoles = {'ADMIN', 'HOD', 'TEACHER'};
      if (nextUser is! Map || !allowedRoles.contains(nextUser['role'])) {
        await _expireSession(
          'This account role is not authorized in PAMS.',
        );
      }
      await _sessionStore.save(next);
      _session = Map<String, dynamic>.from(next);
      return _session!;
    } catch (error) {
      if (error is SessionExpiredException) rethrow;
      if (_isUnauthorized(error)) {
        await _expireSession('Your session expired. Sign in again.');
      }
      rethrow;
    }
  }

  Future<Never> _expireSession(String message) async {
    _session = null;
    await _sessionStore.clear();
    _onSessionExpired?.call(message);
    throw SessionExpiredException(message);
  }
}
