import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:path/path.dart' as p;
import 'package:pams_mobile/attendance_draft_store.dart';
import 'package:pams_mobile/marks_draft_store.dart';
import 'package:pams_mobile/sync_status_bus.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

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

  test('AttendanceDraftStore and MarksDraftStore emit SyncStatusBus updates',
      () async {
    var notifications = 0;
    void listener() => notifications++;
    SyncStatusBus.revision.addListener(listener);
    addTearDown(() => SyncStatusBus.revision.removeListener(listener));

    final dir = Directory.systemTemp.createTempSync('pams_sync_bus_test_');
    final attStore = AttendanceDraftStore(
      factory: databaseFactoryFfi,
      databasePath: p.join(dir.path, 'att.db'),
    );
    final marksStore = MarksDraftStore(
      factory: databaseFactoryFfi,
      databasePath: p.join(dir.path, 'marks.db'),
    );
    addTearDown(() async {
      await attStore.close();
      await marksStore.close();
      if (await dir.exists()) {
        await dir.delete(recursive: true);
      }
    });

    await attStore.saveDraft(
      id: 'att-1',
      userId: 'u-1',
      assignmentId: 'a-1',
      attendanceDate: '2026-12-14',
      records: const [
        {'studentId': 's-1', 'status': 'PRESENT'}
      ],
    );
    await attStore.enqueueDraftForSubmission(
      id: 'att-1',
      userId: 'u-1',
      assignmentId: 'a-1',
      attendanceDate: '2026-12-14',
      records: const [
        {'studentId': 's-1', 'status': 'PRESENT'}
      ],
    );
    await attStore.recordOutboxFailure(
      draftId: 'att-1',
      userId: 'u-1',
      error: 'Conflict',
      blocked: true,
    );
    await attStore.retryBlockedOutbox(draftId: 'att-1', userId: 'u-1');
    await attStore.markSynced(
      id: 'att-1',
      userId: 'u-1',
      serverSessionId: 'srv-1',
    );

    await marksStore.saveDraft(
      id: 'm-1',
      userId: 'u-1',
      assessmentId: 'asmt-1',
      maxMarks: 20,
      entries: const [
        {'studentId': 's-1', 'marks': 18}
      ],
    );
    await marksStore.enqueueForSubmission(
      draftId: 'm-1',
      userId: 'u-1',
      idempotencyKey: 'key-1',
    );
    await marksStore.markSynced(draftId: 'm-1', userId: 'u-1');

    // 4 attendance transitions + 2 marks transitions = 6 notifications.
    expect(notifications, 6);
  });
}
