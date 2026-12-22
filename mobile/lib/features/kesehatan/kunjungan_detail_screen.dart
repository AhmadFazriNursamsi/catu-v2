import 'package:flutter/material.dart';
import '../../core/constants/app_constants.dart';
import 'kesehatan_api.dart';
import 'kesehatan_ui.dart';
import 'kunjungan_chat_screen.dart';

/// Detail permintaan kunjungan. Yang tampil mengikuti peran (server yang menyaring):
/// keluhan & kontak hanya untuk Romo dan dokter penerima; pengurus hanya jadwal & status.
class KunjunganDetailScreen extends StatefulWidget {
  final int id;
  const KunjunganDetailScreen({super.key, required this.id});

  @override
  State<KunjunganDetailScreen> createState() => _KunjunganDetailScreenState();
}

class _KunjunganDetailScreenState extends State<KunjunganDetailScreen> {
  bool _loading = true;
  bool _busy = false;
  String? _error;
  Kunjungan? _k;

  @override
  void initState() {
    super.initState();
    _muat();
  }

  Future<void> _muat() async {
    setState(() { _loading = _k == null; _error = null; });
    final r = await KesehatanApi.detail(widget.id);
    if (!mounted) return;
    setState(() { _loading = false; if (r.ok) { _k = r.data; } else { _error = r.message; } });
  }

  Future<void> _aksi(String aksi, {String? tanya, String? isiTanya}) async {
    if (tanya != null) {
      final ya = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text(tanya),
          content: isiTanya != null ? Text(isiTanya) : null,
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Batal')),
            TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Ya')),
          ],
        ),
      );
      if (ya != true) return;
    }
    setState(() => _busy = true);
    final r = await KesehatanApi.aksi(widget.id, aksi);
    if (!mounted) return;
    setState(() => _busy = false);
    KesUi.pesan(context, r.message, gagal: !r.ok);
    _muat();
  }

  Future<void> _bukaChat(Kunjungan k) async {
    final lawan = k.sebagai == 'ROMO' ? k.dokterNama : k.romoNama;
    await Navigator.push(context, MaterialPageRoute(builder: (_) => KunjunganChatScreen(visitId: k.id, judul: lawan)));
    _muat();
  }

  @override
  Widget build(BuildContext context) {
    final k = _k;
    final bawah = k == null ? null : _tombol(k);
    return Scaffold(
      backgroundColor: const Color(0xFFF1F5F9),
      appBar: KesUi.appBar('Detail Kunjungan Dokter'),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : k == null
              ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Column(mainAxisSize: MainAxisSize.min, children: [Text(_error ?? 'Data tidak ditemukan.', textAlign: TextAlign.center), const SizedBox(height: 12), ElevatedButton(onPressed: _muat, child: const Text('Coba lagi'))])))
              : RefreshIndicator(onRefresh: _muat, child: ListView(padding: EdgeInsets.fromLTRB(16, 16, 16, bawah == null ? 24 : 16), children: _isi(k))),
      bottomNavigationBar: bawah,
    );
  }

  static const _ink = Color(0xFF0F172A);
  static const _muted = Color(0xFF94A3B8);

  IconData _ikonStatus(String s) {
    switch (s) {
      case 'PENDING':
        return Icons.hourglass_top_rounded;
      case 'CONFIRMED':
      case 'IN_PROGRESS':
        return Icons.event_available_rounded;
      case 'DONE':
      case 'AUTO_CLOSED':
        return Icons.check_circle_rounded;
      default:
        return Icons.cancel_rounded;
    }
  }

  List<Widget> _isi(Kunjungan k) {
    final romoMelihat = k.sebagai == 'ROMO';
    final warna = KesUi.warnaStatus(k.status).fg;
    final tanggal = KesUi.tanggalPanjang(k.tanggal, k.jam).split(' · ').first;
    return [
      // ── Ringkasan (gaya sama dengan kartu ringkasan Detail Pelayanan) ──
      Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: KesUi.hijau.withValues(alpha: 0.15)),
          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.05), blurRadius: 18, offset: const Offset(0, 4))],
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(color: KesUi.hijau.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12)),
              child: const Icon(Icons.medical_services_rounded, color: KesUi.hijau, size: 22),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(romoMelihat ? k.keahlian : (k.romoNama ?? 'Romo'), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: _ink, letterSpacing: -0.3)),
                if (!romoMelihat) Text('Membutuhkan ${k.keahlian}', style: const TextStyle(fontSize: 12.5, color: KesUi.abu)),
              ]),
            ),
          ]),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(color: warna.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(10)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(_ikonStatus(k.status), size: 15, color: warna),
              const SizedBox(width: 6),
              Flexible(child: Text(k.statusLabel, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: warna))),
            ]),
          ),
          const SizedBox(height: 14),
          const Divider(height: 1, color: Color(0xFFF1F5F9)),
          const SizedBox(height: 12),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            _fakta(Icons.calendar_month_rounded, 'Tanggal', tanggal),
            _fakta(Icons.access_time_rounded, 'Jam', '${k.jam.replaceAll(':', '.')} WIB'),
          ]),
        ]),
      ),
      const SizedBox(height: 12),
      if (k.status == 'PENDING' && romoMelihat) ...[_info(Icons.notifications_active_rounded, 'Permintaan sudah dikirim ke dokter relawan. Romo akan diberi tahu saat ada dokter yang menerima.'), const SizedBox(height: 12)],
      // ── Dokter yang bertugas ──
      if (k.dokterNama != null) ...[
        _kartuInfo(icon: Icons.person_pin_rounded, iconBg: KesUi.hijau, judul: 'Dokter yang Bertugas', isi: [
          _tile(Icons.verified_user_rounded, 'Dokter', k.dokterNama!, warna: KesUi.hijau, akhir: k.dokterKeahlian == null && k.dokterLokasi == null),
          if (k.dokterKeahlian != null) _tile(Icons.medical_information_rounded, 'Keahlian', k.dokterKeahlian!, akhir: k.dokterLokasi == null),
          if (k.dokterLokasi != null) _tile(Icons.local_hospital_rounded, 'Tempat Praktik', k.dokterLokasi!, akhir: true),
        ]),
        const SizedBox(height: 12),
      ],
      // ── Lokasi ──
      _kartuInfo(icon: Icons.event_rounded, iconBg: const Color(0xFF1D4ED8), judul: 'Lokasi Kunjungan', isi: [
        if (!romoMelihat && k.romoTempat != null) _tile(Icons.church_rounded, 'Paroki / Komunitas', k.romoTempat!),
        _tile(Icons.place_rounded, 'Alamat Kunjungan', k.alamat ?? '-', akhir: true),
      ]),
      const SizedBox(height: 12),
      // ── Keluhan ──
      if (k.keluhan != null) ...[
        _kartuInfo(icon: Icons.lock_rounded, iconBg: const Color(0xFFD97706), judul: 'Keluhan (Rahasia)', isi: [
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Text(k.keluhan!, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, height: 1.45, color: _ink)),
          ),
        ]),
        const SizedBox(height: 12),
      ] else if (k.sebagai == 'DOKTER_CALON') ...[
        _info(Icons.lock_rounded, 'Keluhan Romo terlihat setelah Anda menerima permintaan ini.'),
        const SizedBox(height: 12),
      ] else if (k.sebagai == 'PENGURUS') ...[
        _info(Icons.visibility_off_rounded, 'Sebagai pengurus, Anda melihat jadwal dan status saja. Keluhan Romo bersifat rahasia.'),
        const SizedBox(height: 12),
      ],
      KesUi.catatanDarurat(),
    ];
  }

  Widget _fakta(IconData ikon, String label, String nilai) => Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(ikon, size: 13, color: _muted),
            const SizedBox(width: 4),
            Text(label, style: const TextStyle(fontSize: 11, color: _muted, fontWeight: FontWeight.w600)),
          ]),
          const SizedBox(height: 3),
          Text(nilai, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: _ink, height: 1.25)),
        ]),
      );

  /// Sama dengan _buildInfoCard di Detail Pelayanan.
  Widget _kartuInfo({required IconData icon, required Color iconBg, required String judul, required List<Widget> isi}) => Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.05), blurRadius: 16, offset: const Offset(0, 4))],
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
            child: Row(children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(color: iconBg, borderRadius: BorderRadius.circular(10)),
                child: Icon(icon, size: 18, color: Colors.white),
              ),
              const SizedBox(width: 10),
              Expanded(child: Text(judul, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: _ink, letterSpacing: -0.2))),
            ]),
          ),
          const Divider(height: 1, color: Color(0xFFF1F5F9)),
          Padding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 8), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: isi)),
        ]),
      );

  /// Sama dengan _buildInfoTile di Detail Pelayanan.
  Widget _tile(IconData ikon, String label, String nilai, {Color? warna, bool akhir = false}) => Column(children: [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Row(children: [
            Icon(ikon, size: 17, color: _muted),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: const TextStyle(fontSize: 11.5, color: _muted, fontWeight: FontWeight.w600, letterSpacing: 0.2)),
                const SizedBox(height: 2),
                Text(nilai.isNotEmpty ? nilai : '-', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: warna ?? _ink, height: 1.3)),
              ]),
            ),
          ]),
        ),
        if (!akhir) const Divider(height: 1, thickness: 1, color: Color(0xFFF8FAFC)),
      ]);

  Widget _info(IconData ikon, String teks) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: const Color(0xFFF0F9FF), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFBAE6FD))),
        child: Row(children: [Icon(ikon, size: 18, color: const Color(0xFF0284C7)), const SizedBox(width: 10), Expanded(child: Text(teks, style: const TextStyle(fontSize: 12.5, height: 1.4, color: Color(0xFF0369A1), fontWeight: FontWeight.w600)))]),
      );

  /// Tombol bawah mengikuti Detail Pelayanan: Chat (biru) + aksi utama berdampingan.
  Widget? _tombol(Kunjungan k) {
    final chat = k.chatAda ? _tombolBawah(k.chatBisaKirim ? 'Chat' : 'Riwayat Chat', Icons.chat_bubble_outline_rounded, AppConstants.primaryBlue, () => _bukaChat(k)) : null;
    Widget? aksi;
    String? catatan;
    if (k.bisaTerima) {
      aksi = _tombolBawah('Terima & Datang', Icons.check_circle_outline_rounded, KesUi.hijau, () => _aksi('terima', tanya: 'Terima permintaan ini?', isiTanya: 'Anda akan datang ke ${k.alamat ?? 'pastoran'} pada ${KesUi.tanggalPanjang(k.tanggal, k.jam)}.'));
    } else if (k.bisaSelesaikan) {
      aksi = _tombolBawah('Selesaikan', Icons.task_alt_rounded, KesUi.hijau, () => _aksi('selesai', tanya: 'Tandai kunjungan selesai?'));
    } else if (k.sebagai == 'DOKTER_PENERIMA' && (k.status == 'CONFIRMED' || k.status == 'IN_PROGRESS')) {
      catatan = 'Tombol Selesaikan muncul pada hari kunjungan.';
    } else if (k.bisaBatalkan) {
      aksi = _tombolBawah('Batalkan', Icons.close_rounded, const Color(0xFFDC2626), () => _aksi('batal', tanya: 'Batalkan permintaan kunjungan?', isiTanya: k.dokterNama != null ? '${k.dokterNama} akan diberi tahu.' : null), garis: true);
    }
    if (chat == null && aksi == null && catatan == null) return null;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (catatan != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(catatan, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: KesUi.abu))),
          Row(children: [
            if (chat != null) Expanded(child: chat),
            if (chat != null && aksi != null) const SizedBox(width: 8),
            if (aksi != null) Expanded(child: aksi),
          ]),
        ]),
      ),
    );
  }

  Widget _tombolBawah(String label, IconData ikon, Color warna, VoidCallback onTap, {bool garis = false}) => Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          boxShadow: garis ? null : [BoxShadow(color: warna.withValues(alpha: 0.25), blurRadius: 14, offset: const Offset(0, 4))],
        ),
        child: Material(
          color: garis ? Colors.white : warna,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: garis ? BorderSide(color: warna, width: 1.2) : BorderSide.none),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: _busy ? null : onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 14),
              child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                Icon(ikon, color: garis ? warna : Colors.white, size: 18),
                const SizedBox(width: 6),
                Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: Text(_busy ? 'Menyimpan…' : label, style: TextStyle(color: garis ? warna : Colors.white, fontSize: 14, fontWeight: FontWeight.bold)))),
              ]),
            ),
          ),
        ),
      );
}
