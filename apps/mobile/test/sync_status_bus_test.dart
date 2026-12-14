import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/sync_status_bus.dart';

void main() {
  test('SyncStatusBus increments revision and notifies listeners', () {
    var notifications = 0;
    void listener() => notifications++;

    SyncStatusBus.revision.addListener(listener);
    addTearDown(() => SyncStatusBus.revision.removeListener(listener));

    final before = SyncStatusBus.revision.value;
    SyncStatusBus.notify();
    SyncStatusBus.notify();

    expect(SyncStatusBus.revision.value, before + 2);
    expect(notifications, 2);
  });
}
