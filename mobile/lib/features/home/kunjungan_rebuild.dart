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
