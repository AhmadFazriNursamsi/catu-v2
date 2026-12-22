import 'dart:convert';
import '../../core/services/api_service.dart';
import '../../core/services/auth_http.dart' as http;

/// Hasil panggilan API: [ok] + pesan dari server (sudah dalam bahasa Indonesia) atau data.
class KesehatanResult<T> {
  final bool ok;
  final String message;
  final T? data;
  const KesehatanResult(this.ok, this.message, [this.data]);
}

class Keahlian {
  final int id;
  final String nama;
  final String jenis;
  final int jumlahDokter;
  const Keahlian({required this.id, required this.nama, required this.jenis, this.jumlahDokter = 0});
  factory Keahlian.fromJson(Map<String, dynamic> j) => Keahlian(
        id: int.tryParse('${j['id']}') ?? 0,
        nama: '${j['nama'] ?? ''}',
        jenis: '${j['jenis'] ?? ''}',
        jumlahDokter: int.tryParse('${j['jumlahDokter'] ?? 0}') ?? 0,
      );
}

class ProfilDokter {
  final int keahlianId;
  final String keahlianNama;
  final String strNumber;
  final String lokasiDinas;
  final String status; // PENDING / APPROVED / REJECTED
  final String? alasanDitolak;
  const ProfilDokter({required this.keahlianId, required this.keahlianNama, required this.strNumber, required this.lokasiDinas, required this.status, this.alasanDitolak});
  factory ProfilDokter.fromJson(Map<String, dynamic> j) => ProfilDokter(
        keahlianId: int.tryParse('${j['keahlianId']}') ?? 0,
        keahlianNama: '${j['keahlianNama'] ?? ''}',
        strNumber: '${j['strNumber'] ?? ''}',
        lokasiDinas: '${j['lokasiDinas'] ?? ''}',
        status: '${j['status'] ?? 'PENDING'}',
        alasanDitolak: j['alasanDitolak']?.toString(),
      );
}

class Kunjungan {
  final int id;
  final String status;
  final String statusLabel;
  final String sebagai; // ROMO / DOKTER_PENERIMA / DOKTER_CALON / PENGURUS
  final String keahlian;
  final String tanggal; // YYYY-MM-DD
  final String jam; // HH:MM
  final String? alamat;
  final String? keluhan;
  final String? romoNama;
  final String? romoTempat;
  final int? dokterId;
  final String? dokterNama;
  final String? dokterKeahlian;
  final String? dokterLokasi;
  final bool bisaTerima;
  final bool bisaSelesaikan;
  final bool bisaBatalkan;
  final bool chatAda; // Romo / dokter penerima, setelah dokter menerima
  final bool chatBisaKirim; // false setelah kunjungan selesai (riwayat chat tetap terbaca)

  const Kunjungan({
    required this.id, required this.status, required this.statusLabel, required this.sebagai, required this.keahlian,
    required this.tanggal, required this.jam, this.alamat, this.keluhan, this.romoNama, this.romoTempat,
    this.dokterId, this.dokterNama, this.dokterKeahlian, this.dokterLokasi,
    this.bisaTerima = false, this.bisaSelesaikan = false, this.bisaBatalkan = false, this.chatAda = false, this.chatBisaKirim = false,
  });

  bool get terbuka => status == 'PENDING' || status == 'CONFIRMED' || status == 'IN_PROGRESS';

  factory Kunjungan.fromJson(Map<String, dynamic> j) {
    final romo = (j['romo'] as Map?)?.cast<String, dynamic>() ?? {};
    final dokter = (j['dokter'] as Map?)?.cast<String, dynamic>();
    final aksi = (j['aksi'] as Map?)?.cast<String, dynamic>() ?? {};
    final chat = (j['chat'] as Map?)?.cast<String, dynamic>() ?? {};
    String? s(dynamic v) => v == null || '$v'.isEmpty ? null : '$v';
    return Kunjungan(
      id: int.tryParse('${j['id']}') ?? 0,
      status: '${j['status'] ?? ''}',
      statusLabel: '${j['statusLabel'] ?? ''}',
      sebagai: '${j['sebagai'] ?? ''}',
      keahlian: '${j['keahlian'] ?? ''}',
      tanggal: '${j['tanggal'] ?? ''}',
      jam: '${j['jam'] ?? ''}',
      alamat: s(j['alamat']),
      keluhan: s(j['keluhan']),
      romoNama: s(romo['nama']),
      romoTempat: s(romo['paroki']) ?? s(romo['kota']),
      dokterId: int.tryParse('${dokter?['id'] ?? ''}'),
      dokterNama: s(dokter?['nama']),
      dokterKeahlian: s(dokter?['keahlian']),
      dokterLokasi: s(dokter?['lokasiDinas']),
      bisaTerima: aksi['terima'] == true,
      bisaSelesaikan: aksi['selesaikan'] == true,
      bisaBatalkan: aksi['batalkan'] == true,
      chatAda: chat['ada'] == true,
      chatBisaKirim: chat['bisaKirim'] == true,
    );
  }
}

class PesanKunjungan {
  final int id;
  final bool milikSaya;
  final String pengirim;
  final String pesan;
  final String? foto; // data URL gambar, seperti lampiran chat pelayanan
  final DateTime waktu;
  final bool dibaca;
  const PesanKunjungan({required this.id, required this.milikSaya, required this.pengirim, required this.pesan, this.foto, required this.waktu, required this.dibaca});
  factory PesanKunjungan.fromJson(Map<String, dynamic> j) => PesanKunjungan(
        id: int.tryParse('${j['id']}') ?? 0,
        milikSaya: j['milikSaya'] == true,
        pengirim: '${j['pengirim'] ?? ''}',
        pesan: '${j['pesan'] ?? ''}',
        foto: (j['foto'] ?? '').toString().isEmpty ? null : j['foto'].toString(),
        waktu: DateTime.tryParse('${j['waktu']}')?.toLocal() ?? DateTime.now(),
        dibaca: j['dibaca'] != null,
      );
}

class ChatKunjungan {
  final bool bisaKirim;
  final String? lawan;
  final List<PesanKunjungan> pesan;
  final bool sayaRomo; // true: lawan bicara = dokter (tampilkan fotonya)
  final int? dokterId;
  const ChatKunjungan(this.bisaKirim, this.lawan, this.pesan, {this.sayaRomo = false, this.dokterId});
  factory ChatKunjungan.fromJson(dynamic b) => ChatKunjungan(
        b['bisaKirim'] == true,
        b['lawan']?.toString(),
        (b['data'] as List).map((e) => PesanKunjungan.fromJson(Map<String, dynamic>.from(e))).toList(),
        sayaRomo: b['pihak'] == 'ROMO',
        dokterId: int.tryParse('${b['dokterId'] ?? ''}'),
      );
}

/// Dokter relawan terverifikasi yang bisa dipilih Romo untuk konsultasi.
class DokterKonsultasi {
  final int id;
  final String nama;
  final int keahlianId;
  final String keahlian;
  final String? lokasi;
  final String? paroki;
  final String? kota;
  final bool dekat; // satu paroki (Romo Paroki) / satu kota (Romo Ordo)
  final bool adaFoto;
  final int? konsultasiId; // konsultasi yang masih terbuka dengan dokter ini
  const DokterKonsultasi({required this.id, required this.nama, required this.keahlianId, required this.keahlian, this.lokasi, this.paroki, this.kota, this.dekat = false, this.adaFoto = false, this.konsultasiId});
  factory DokterKonsultasi.fromJson(Map<String, dynamic> j) {
    String? s(dynamic v) => v == null || '$v'.isEmpty ? null : '$v';
    return DokterKonsultasi(
      id: int.tryParse('${j['id']}') ?? 0,
      nama: '${j['nama'] ?? ''}',
      keahlianId: int.tryParse('${j['keahlianId']}') ?? 0,
      keahlian: '${j['keahlian'] ?? ''}',
      lokasi: s(j['lokasi']),
      paroki: s(j['paroki']),
      kota: s(j['kota']),
      dekat: j['dekat'] == true,
      adaFoto: j['adaFoto'] == true,
      konsultasiId: int.tryParse('${j['konsultasiId'] ?? ''}'),
    );
  }
}

class Konsultasi {
  final int id;
  final String sebagai; // ROMO / DOKTER / PENGURUS
  final String status; // OPEN / CLOSED / AUTO_CLOSED
  final String statusLabel;
  final String? romoNama;
  final String? romoTempat;
  final int? dokterId;
  final String? dokterNama;
  final String? dokterKeahlian;
  final String? dokterLokasi;
  final DateTime? dimulai;
  final DateTime? pesanTerakhirPada;
  final DateTime? selesaiPada;
  final String? pesanTerakhir; // null untuk pengurus
  final int belumDibaca;
  final bool bisaKirim;
  const Konsultasi({
    required this.id, required this.sebagai, required this.status, required this.statusLabel,
    this.romoNama, this.romoTempat, this.dokterId, this.dokterNama, this.dokterKeahlian, this.dokterLokasi,
    this.dimulai, this.pesanTerakhirPada, this.selesaiPada, this.pesanTerakhir, this.belumDibaca = 0, this.bisaKirim = false,
  });
  bool get terbuka => status == 'OPEN';
  String? get lawan => sebagai == 'ROMO' ? dokterNama : romoNama;
  factory Konsultasi.fromJson(Map<String, dynamic> j) {
    final romo = (j['romo'] as Map?)?.cast<String, dynamic>() ?? {};
    final dokter = (j['dokter'] as Map?)?.cast<String, dynamic>() ?? {};
    String? s(dynamic v) => v == null || '$v'.isEmpty ? null : '$v';
    DateTime? t(dynamic v) => v == null ? null : DateTime.tryParse('$v')?.toLocal();
    return Konsultasi(
      id: int.tryParse('${j['id']}') ?? 0,
      sebagai: '${j['sebagai'] ?? ''}',
      status: '${j['status'] ?? ''}',
      statusLabel: '${j['statusLabel'] ?? ''}',
      romoNama: s(romo['nama']),
      romoTempat: s(romo['tempat']),
      dokterId: int.tryParse('${dokter['id'] ?? ''}'),
      dokterNama: s(dokter['nama']),
      dokterKeahlian: s(dokter['keahlian']),
      dokterLokasi: s(dokter['lokasi']),
      dimulai: t(j['dimulai']),
      pesanTerakhirPada: t(j['pesanTerakhirPada']),
      selesaiPada: t(j['selesaiPada']),
      pesanTerakhir: s(j['pesanTerakhir']),
      belumDibaca: int.tryParse('${j['belumDibaca'] ?? 0}') ?? 0,
      bisaKirim: j['bisaKirim'] == true,
    );
  }
}

/// Panggilan /kesehatan. Token & penanganan sesi berakhir (401) diurus auth_http.
class KesehatanApi {
  static Uri _u(String path) => Uri.parse('${ApiService.baseUrl}/kesehatan$path');
  static const _json = {'Content-Type': 'application/json'};
  static const _timeout = Duration(seconds: 20);

  static String _pesan(String body, String fallback) {
    try {
      final m = jsonDecode(body)['message'];
      if (m is List) return m.join(', ');
      if (m != null && '$m'.isNotEmpty) return '$m';
    } catch (_) {}
    return fallback;
  }

  static Future<KesehatanResult<T>> _call<T>(Future<http.Response> Function() req, T Function(dynamic) parse, String gagal) async {
    try {
      final res = await req().timeout(_timeout);
      if (res.statusCode >= 200 && res.statusCode < 300) {
        final body = res.body.isEmpty ? null : jsonDecode(res.body);
        return KesehatanResult(true, _pesan(res.body, 'Berhasil.'), parse(body));
      }
      return KesehatanResult(false, _pesan(res.body, gagal));
    } catch (_) {
      return KesehatanResult(false, 'Tidak dapat terhubung ke server. Periksa internet Anda lalu coba lagi.');
    }
  }

  static Future<KesehatanResult<List<Keahlian>>> keahlian() => _call(
      () => http.get(_u('/keahlian')), (b) => (b as List).map((e) => Keahlian.fromJson(Map<String, dynamic>.from(e))).toList(), 'Gagal memuat jenis dokter.');

  static Future<KesehatanResult<ProfilDokter?>> profilSaya() => _call(
      () => http.get(_u('/dokter/saya')), (b) => b?['data'] == null ? null : ProfilDokter.fromJson(Map<String, dynamic>.from(b['data'])), 'Gagal memuat data dokter.');

  static Future<KesehatanResult<void>> simpanProfil({required int keahlianId, required String str, required String lokasi}) => _call(
      () => http.put(_u('/dokter/saya'), headers: _json, body: jsonEncode({'keahlianId': keahlianId, 'strNumber': str, 'lokasiDinas': lokasi})), (_) {}, 'Gagal menyimpan.');

  static Future<KesehatanResult<void>> hapusProfil() => _call(() => http.delete(_u('/dokter/saya')), (_) {}, 'Gagal menyimpan.');

  static Future<KesehatanResult<List<Keahlian>>> keahlianTersedia() => _call(() => http.get(_u('/kunjungan/keahlian-tersedia')),
      (b) => (b['data'] as List).map((e) => Keahlian.fromJson(Map<String, dynamic>.from(e))).toList(), 'Gagal memuat jenis dokter.');

  static Future<KesehatanResult<int>> buatKunjungan({required int keahlianId, required String keluhan, required String tanggal, required String jam, required String alamat}) => _call(
      () => http.post(_u('/kunjungan'), headers: _json, body: jsonEncode({'keahlianId': keahlianId, 'keluhan': keluhan, 'tanggal': tanggal, 'jam': jam, 'alamat': alamat})),
      (b) => int.tryParse('${b['id']}') ?? 0, 'Gagal mengirim permintaan.');

  static Future<KesehatanResult<List<Kunjungan>>> daftar() => _call(() => http.get(_u('/kunjungan')),
      (b) => (b['data'] as List).map((e) => Kunjungan.fromJson(Map<String, dynamic>.from(e))).toList(), 'Gagal memuat permintaan.');

  static Future<KesehatanResult<Kunjungan>> detail(int id) =>
      _call(() => http.get(_u('/kunjungan/$id')), (b) => Kunjungan.fromJson(Map<String, dynamic>.from(b['data'])), 'Gagal memuat detail.');

  static Future<KesehatanResult<ChatKunjungan>> pesan(int id, {int setelah = 0}) => _call(
      () => http.get(_u('/kunjungan/$id/pesan?setelah=$setelah')),
      (b) => ChatKunjungan.fromJson(b),
      'Gagal memuat pesan.');

  static Future<KesehatanResult<void>> kirimPesan(int id, String pesan, {String? foto}) => _call(
      () => http.post(_u('/kunjungan/$id/pesan'), headers: _json, body: jsonEncode({'pesan': pesan, if (foto != null) 'foto': foto})),
      (_) {},
      'Pesan gagal terkirim.');

  static Future<KesehatanResult<void>> aksi(int id, String aksi) =>
      _call(() => http.post(_u('/kunjungan/$id/$aksi'), headers: _json, body: '{}'), (_) {}, 'Gagal menyimpan.');

  // ── Konsultasi Kesehatan ──
  static Future<KesehatanResult<List<DokterKonsultasi>>> dokterKonsultasi({String cari = '', int? keahlianId}) => _call(
      () => http.get(_u('/konsultasi/dokter?cari=${Uri.encodeQueryComponent(cari)}${keahlianId != null ? '&keahlianId=$keahlianId' : ''}')),
      (b) => (b['data'] as List).map((e) => DokterKonsultasi.fromJson(Map<String, dynamic>.from(e))).toList(),
      'Gagal memuat daftar dokter.');

  /// Foto profil dokter (data URL / URL), null bila belum dipasang.
  static Future<KesehatanResult<String?>> fotoDokter(int id) =>
      _call(() => http.get(_u('/dokter/$id/foto')), (b) => (b?['foto'] ?? '').toString().isEmpty ? null : b['foto'].toString(), 'Gagal memuat foto.');

  static Future<KesehatanResult<List<Konsultasi>>> daftarKonsultasi() => _call(() => http.get(_u('/konsultasi')),
      (b) => (b['data'] as List).map((e) => Konsultasi.fromJson(Map<String, dynamic>.from(e))).toList(), 'Gagal memuat konsultasi.');

  static Future<KesehatanResult<Konsultasi>> detailKonsultasi(int id) =>
      _call(() => http.get(_u('/konsultasi/$id')), (b) => Konsultasi.fromJson(Map<String, dynamic>.from(b['data'])), 'Gagal memuat konsultasi.');

  /// Pesan pertama Romo; mengembalikan id konsultasi (yang baru, atau yang masih terbuka dengan dokter itu).
  static Future<KesehatanResult<int>> mulaiKonsultasi(int dokterId, String pesan, {String? foto}) => _call(
      () => http.post(_u('/konsultasi'), headers: _json, body: jsonEncode({'dokterId': dokterId, 'pesan': pesan, if (foto != null) 'foto': foto})),
      (b) => int.tryParse('${b['konsultasiId']}') ?? 0,
      'Pesan gagal terkirim.');

  static Future<KesehatanResult<ChatKunjungan>> pesanKonsultasi(int id, {int setelah = 0}) => _call(
      () => http.get(_u('/konsultasi/$id/pesan?setelah=$setelah')),
      (b) => ChatKunjungan.fromJson(b),
      'Gagal memuat pesan.');

  static Future<KesehatanResult<void>> kirimPesanKonsultasi(int id, String pesan, {String? foto}) => _call(
      () => http.post(_u('/konsultasi/$id/pesan'), headers: _json, body: jsonEncode({'pesan': pesan, if (foto != null) 'foto': foto})),
      (_) {},
      'Pesan gagal terkirim.');

  static Future<KesehatanResult<void>> akhiriKonsultasi(int id) =>
      _call(() => http.post(_u('/konsultasi/$id/akhiri'), headers: _json, body: '{}'), (_) {}, 'Gagal mengakhiri konsultasi.');
}
