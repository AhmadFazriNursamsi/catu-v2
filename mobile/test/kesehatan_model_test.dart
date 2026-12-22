import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/painting.dart';
import 'package:catu_mobile/features/kesehatan/foto_dokter.dart';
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
      'chat': {'ada': true, 'bisaKirim': true},
    });
    expect(k.id, 7);
    expect(k.terbuka, isTrue);
    expect(k.chatAda, isTrue);
    expect(k.chatBisaKirim, isTrue);
    expect(k.bisaBatalkan, isTrue);
    expect(k.bisaTerima, isFalse);
  });

  test('pengurus: tanpa keluhan, alamat, dan dokter', () {
    final k = Kunjungan.fromJson({'id': 1, 'status': 'PENDING', 'sebagai': 'PENGURUS', 'keahlian': 'Dokter Gigi', 'tanggal': '2026-12-23', 'jam': '10:00', 'alamat': null, 'keluhan': null, 'romo': {'nama': 'Rm. A'}, 'dokter': null, 'aksi': {}});
    expect([k.keluhan, k.alamat, k.dokterNama], [null, null, null]);
  });

  test('pesan chat: milik sendiri & tanda dibaca', () {
    final p = PesanKunjungan.fromJson({'id': 3, 'milikSaya': true, 'pengirim': 'Rm. A', 'pesan': 'Halo dok', 'waktu': '2026-12-21T02:00:00Z', 'dibaca': '2026-12-21T02:01:00Z'});
    expect([p.id, p.milikSaya, p.pesan, p.dibaca], [3, true, 'Halo dok', true]);
    expect(PesanKunjungan.fromJson({'id': 4, 'milikSaya': false, 'pesan': 'x', 'waktu': null, 'dibaca': null}).dibaca, isFalse);
  });

  test('tanggal panjang tanpa data lokal', () {
    expect(KesUi.tanggalPanjang('2026-12-23', '09:00'), 'Rabu, 23 Desember 2026 · 09.00');
    expect(KesUi.ymd(DateTime(2027, 1, 5)), '2027-01-05');
  });

  test('konsultasi: lawan bicara sesuai peran; pengurus tanpa isi chat', () {
    final romo = Konsultasi.fromJson({'id': 7, 'sebagai': 'ROMO', 'status': 'OPEN', 'statusLabel': 'Sedang Berlangsung', 'romo': {'nama': 'Rm. A', 'tempat': 'St. Petrus'}, 'dokter': {'nama': 'dr. Maria', 'keahlian': 'Dokter Umum'}, 'pesanTerakhir': 'Halo', 'belumDibaca': 2, 'bisaKirim': true, 'dimulai': '2026-12-22T02:00:00Z'});
    expect([romo.lawan, romo.terbuka, romo.belumDibaca, romo.bisaKirim], ['dr. Maria', true, 2, true]);
    final dokter = Konsultasi.fromJson({'id': 7, 'sebagai': 'DOKTER', 'status': 'CLOSED', 'romo': {'nama': 'Rm. A'}, 'dokter': {'nama': 'dr. Maria'}});
    expect([dokter.lawan, dokter.terbuka], ['Rm. A', false]);
    final pengurus = Konsultasi.fromJson({'id': 7, 'sebagai': 'PENGURUS', 'status': 'AUTO_CLOSED', 'romo': {}, 'dokter': {}, 'pesanTerakhir': null});
    expect([pengurus.pesanTerakhir, pengurus.bisaKirim], [null, false]);
  });

  test('dokter konsultasi: tanda dekat & konsultasi terbuka', () {
    final d = DokterKonsultasi.fromJson({'id': 5, 'nama': 'dr. Maria', 'keahlianId': 3, 'keahlian': 'Sp. Penyakit Dalam', 'dekat': true, 'konsultasiId': 9, 'paroki': 'St. Petrus', 'kota': null});
    expect([d.id, d.dekat, d.konsultasiId, d.paroki, d.kota], [5, true, 9, 'St. Petrus', null]);
    expect(DokterKonsultasi.fromJson({'id': 6, 'nama': 'x', 'keahlianId': 1, 'keahlian': 'y', 'konsultasiId': null}).konsultasiId, isNull);
  });

  test('foto dokter: kosong / tidak valid = gambar bawaan (null)', () {
    expect(FotoDokter.gambarDari(null), isNull);
    expect(FotoDokter.gambarDari(''), isNull);
    expect(FotoDokter.gambarDari('/data/foto.jpg'), isNull);
    expect(FotoDokter.gambarDari('data:image/png;base64,iVBORw0KGgo='), isA<MemoryImage>());
    expect(FotoDokter.gambarDari('https://contoh.id/a.jpg'), isA<NetworkImage>());
    expect(ChatKunjungan.fromJson({'bisaKirim': true, 'lawan': 'dr. A', 'pihak': 'ROMO', 'dokterId': 4, 'data': []}).dokterId, 4);
  });
}
