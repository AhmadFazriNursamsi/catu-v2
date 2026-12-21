import 'package:flutter_test/flutter_test.dart';
import 'package:catu_mobile/features/kesehatan/kesehatan_api.dart';
import 'package:catu_mobile/features/kesehatan/kesehatan_ui.dart';

void main() {
  test('Kunjungan dari server: peran, aksi, dan kontak terbaca', () {
    final k = Kunjungan.fromJson({
      'id': 7, 'status': 'CONFIRMED', 'statusLabel': 'Kehadiran Dikonfirmasi', 'sebagai': 'ROMO', 'keahlian': 'Dokter Umum',
      'tanggal': '2026-12-23', 'jam': '09:00', 'alamat': 'Pastoran', 'keluhan': 'Demam',
      'romo': {'nama': 'Rm. Yohanes', 'paroki': 'St. Yosef', 'telepon': null},
      'dokter': {'nama': 'dr. Maria', 'keahlian': 'Dokter Umum', 'lokasiDinas': 'RS Carolus', 'telepon': '6281234567890'},
      'aksi': {'terima': false, 'selesaikan': false, 'batalkan': true},
    });
    expect(k.id, 7);
    expect(k.terbuka, isTrue);
    expect(k.dokterTelepon, '6281234567890');
    expect(k.romoTelepon, isNull);
    expect(k.bisaBatalkan, isTrue);
    expect(k.bisaTerima, isFalse);
  });

  test('pengurus: tanpa keluhan, alamat, dan dokter', () {
    final k = Kunjungan.fromJson({'id': 1, 'status': 'PENDING', 'sebagai': 'PENGURUS', 'keahlian': 'Dokter Gigi', 'tanggal': '2026-12-23', 'jam': '10:00', 'alamat': null, 'keluhan': null, 'romo': {'nama': 'Rm. A'}, 'dokter': null, 'aksi': {}});
    expect([k.keluhan, k.alamat, k.dokterNama], [null, null, null]);
  });

  test('tanggal panjang tanpa data lokal', () {
    expect(KesUi.tanggalPanjang('2026-12-23', '09:00'), 'Rabu, 23 Desember 2026 · 09.00');
    expect(KesUi.ymd(DateTime(2027, 1, 5)), '2027-01-05');
  });
}
