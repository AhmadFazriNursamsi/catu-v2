import '../../core/models/models.dart';

const _bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
final _kunjIdPattern = RegExp(r'\[KunjunganId: ([^\]]+)\]');

String _tanggalIndo(DateTime d) => '${d.day} ${_bulan[d.month - 1]} ${d.year}';

/// Tanggal kunjungan: dari ID `kunj_<milidetik>` bila ada, selain itu tanggal pelayanan paling awal.
String _tanggalKunjungan(String kunjId, List<Order> orders) {
  final ms = int.tryParse(kunjId.replaceFirst('kunj_', ''));
  if (ms != null && ms > 1000000000000) return _tanggalIndo(DateTime.fromMillisecondsSinceEpoch(ms));
  final dates = orders.map((o) => DateTime.tryParse(o.scheduledDate)).whereType<DateTime>().toList()..sort();
  return dates.isEmpty ? '' : _tanggalIndo(dates.first);
}

/// Riwayat kunjungan Umat Pendatang disimpan di HP; bila hilang (pasang ulang, ganti HP, pindah paket Play Store),
/// kunjungan yang sudah punya pelayanan disusun ulang dari catatan `[KunjunganId: ...]` pada pesanan di server.
/// Mengembalikan entri baru saja (tidak termasuk yang sudah ada di [history] atau yang pernah dihapus pengguna).
List<Map<String, dynamic>> rebuildKunjunganFromOrders(List<Map<String, dynamic>> history, List<Order> orders, Set<String> deletedIds) {
  final known = history.map((h) => h['id']?.toString() ?? '').toSet();
  final groups = <String, List<Order>>{};
  for (final o in orders) {
    final m = _kunjIdPattern.firstMatch(o.notes);
    final id = m?.group(1)?.trim() ?? '';
    if (id.isEmpty || known.contains(id) || deletedIds.contains(id)) continue;
    groups.putIfAbsent(id, () => []).add(o);
  }
  final rebuilt = groups.entries.map((e) {
    final first = e.value.first;
    return <String, dynamic>{
      'id': e.key,
      'tanggal': _tanggalKunjungan(e.key, e.value),
      'kota': first.kabupatenKotaName,
      'alamat': first.locationName,
      'orderIds': e.value.map((o) => o.id).toList(),
    };
  }).toList();
  int ts(Map<String, dynamic> h) => int.tryParse((h['id'] ?? '').toString().replaceFirst('kunj_', '')) ?? 0;
  rebuilt.sort((a, b) => ts(b).compareTo(ts(a)));
  return rebuilt;
}

int _ts(Map<String, dynamic> h) => int.tryParse((h['id'] ?? '').toString().replaceFirst('kunj_', '')) ?? 0;

/// Hasil penggabungan riwayat di HP dengan salinan di server.
class KunjunganSync {
  final List<Map<String, dynamic>> history; // yang ditampilkan
  final Set<String> deletedIds; // gabungan tanda hapus HP + server
  final List<Map<String, dynamic>> toUpload; // ada di HP, belum ada di server
  final List<String> toDelete; // dihapus di HP, di server masih aktif
  const KunjunganSync(this.history, this.deletedIds, this.toUpload, this.toDelete);
}

/// Gabungkan riwayat HP dengan server: kunjungan dari server yang belum ada di HP ditambahkan, yang dihapus di salah
/// satu sisi tidak ditampilkan, dan yang belum tersimpan di server dikembalikan untuk diunggah.
KunjunganSync mergeKunjunganWithServer(List<Map<String, dynamic>> local, Set<String> localDeleted, List<Map<String, dynamic>> server) {
  final serverDeleted = server.where((s) => s['deleted'] == true).map((s) => s['id'].toString()).toSet();
  final serverActive = {for (final s in server.where((s) => s['deleted'] != true)) s['id'].toString(): s};
  final deleted = {...localDeleted, ...serverDeleted};
  final history = <Map<String, dynamic>>[];
  final seen = <String>{};
  for (final h in local) {
    final id = (h['id'] ?? '').toString();
    if (deleted.contains(id) || !seen.add(id)) continue;
    history.add(h);
  }
  for (final s in serverActive.values) {
    final id = s['id'].toString();
    if (deleted.contains(id) || !seen.add(id)) continue;
    history.add({'id': id, 'tanggal': s['tanggal'] ?? '', 'provinsi': s['provinsi'], 'kota': s['kota'], 'alamat': s['alamat'] ?? '', 'orderIds': <int>[]});
  }
  final indexed = history.asMap().entries.toList()
    ..sort((a, b) {
      final c = _ts(b.value).compareTo(_ts(a.value));
      return c != 0 ? c : a.key.compareTo(b.key);
    });
  final sorted = indexed.map((e) => e.value).toList();
  final toUpload = sorted.where((h) => !serverActive.containsKey(h['id'].toString())).toList();
  final toDelete = localDeleted.where(serverActive.containsKey).toList();
  return KunjunganSync(sorted, deleted, toUpload, toDelete);
}
