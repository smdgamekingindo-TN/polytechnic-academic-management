// ignore: deprecated_member_use
import 'package:flutter/foundation.dart';

/// Broadcasts local outbox state changes so the global sync banner
/// updates immediately when attendance or marks items are queued,
/// retried, blocked, or synced.
class SyncStatusBus {
  SyncStatusBus._();

  static final ValueNotifier<int> revision = ValueNotifier<int>(0);

  static void notify() {
    revision.value = revision.value + 1;
  }
}
