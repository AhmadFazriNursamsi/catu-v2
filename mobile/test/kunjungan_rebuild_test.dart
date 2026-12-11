import 'package:flutter_test/flutter_test.dart';
import 'package:catu_mobile/core/models/models.dart';
import 'package:catu_mobile/features/home/kunjungan_rebuild.dart';

Order _order(int id, String notes, {String lokasi = 'bek', String kota = 'KABUPATEN BEKASI', String tgl = '2026-12-11'}) =>
    Order.fromJson({'id': id, 'notes': notes, 'location_name': lokasi, 'kabupaten_kota_name': kota, 'scheduled_date': tgl, 'status': 'PENDING'});

void main() {
  test('kunjungan yang hilang disusun ulang dari pesanan', () {
    final orders = [
      _order(1, 'x [KunjunganId: kunj_1796874166681]'),
      _order(2, '[KunjunganId: kunj_1796874166681] y'),
      _order(3, '[KunjunganId: kunj_1796000000000]', lokasi: 'Gereja A', kota: 'KOTA BANDUNG'),
      _order(4, 'tanpa kunjungan'),
    ];
    final out = rebuildKunjunganFromOrders([], orders, {});
    expect(out.length, 2);
    expect(out.first['id'], 'kunj_1796874166681'); // terbaru di atas
    expect(out.first['orderIds'], [1, 2]);
    expect(out.first['alamat'], 'bek');
    expect(out.first['kota'], 'KABUPATEN BEKASI');
    expect(out.first['tanggal'], isNotEmpty);
  });

  test('tidak menambah yang sudah ada atau yang dihapus pengguna', () {
    final orders = [_order(1, '[KunjunganId: kunj_1]'), _order(2, '[KunjunganId: kunj_2]')];
    final out = rebuildKunjunganFromOrders([{'id': 'kunj_1'}], orders, {'kunj_2'});
    expect(out, isEmpty);
  });

  test('gabung dengan server: tambah dari server, unggah yang belum ada, hormati hapus', () {
    final local = [
      {'id': 'kunj_3000000000000', 'alamat': 'baru'},
      {'id': 'kunj_1000000000000', 'alamat': 'dihapus di HP lain'},
    ];
    final server = [
      {'id': 'kunj_2000000000000', 'tanggal': '1 Desember 2026', 'kota': 'KOTA BOGOR', 'alamat': 'dari server', 'deleted': false},
      {'id': 'kunj_1000000000000', 'deleted': true},
      {'id': 'kunj_4000000000000', 'alamat': 'dihapus di HP ini', 'deleted': false},
    ];
    final r = mergeKunjunganWithServer(local, {'kunj_4000000000000'}, server);
    expect(r.history.map((h) => h['id']), ['kunj_3000000000000', 'kunj_2000000000000']);
    expect(r.toUpload.map((h) => h['id']), ['kunj_3000000000000']);
    expect(r.toDelete, ['kunj_4000000000000']);
    expect(r.deletedIds, containsAll(['kunj_1000000000000', 'kunj_4000000000000']));
  });
}
