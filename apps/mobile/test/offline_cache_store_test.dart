import 'package:flutter_test/flutter_test.dart';
import 'package:pams_mobile/offline_cache_store.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

void main() {
  setUpAll(() {
    sqfliteFfiInit();
  });

  test('stores and retrieves account-scoped offline cache snapshots', () async {
    final store = OfflineCacheStore(
      factory: databaseFactoryFfi,
      databasePath: inMemoryDatabasePath,
    );

    await store.put(
      userId: 'user-1',
      key: 'qp_snapshot_sub1',
      payload: {
        'papers': [
          {'id': 'p1', 'title': 'Midterm'}
        ]
      },
    );

    final user1 = await store.get('user-1', 'qp_snapshot_sub1');
    final user2 = await store.get('user-2', 'qp_snapshot_sub1');

    expect(user1, isNotNull);
    expect((user1!['payload'] as Map)['papers'][0]['title'], 'Midterm');
    expect(user2, isNull);

    await store.close();
  });
}
