import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'kesehatan_api.dart';
import 'kesehatan_ui.dart';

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

  Future<void> _hubungi(String telepon, {bool wa = false}) async {
    final nomor = telepon.replaceAll(RegExp(r'\D'), '').replaceFirst(RegExp(r'^0'), '62');
    final uri = wa ? Uri.parse('https://wa.me/$nomor') : Uri(scheme: 'tel', path: '+$nomor');
    if (!await launchUrl(uri, mode: LaunchMode.externalApplication) && mounted) {
      KesUi.pesan(context, 'Tidak dapat membuka ${wa ? 'WhatsApp' : 'telepon'}.', gagal: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: KesUi.latar,
      appBar: KesUi.appBar('Kunjungan Dokter'),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _k == null
              ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Column(mainAxisSize: MainAxisSize.min, children: [Text(_error ?? 'Data tidak ditemukan.', textAlign: TextAlign.center), const SizedBox(height: 12), ElevatedButton(onPressed: _muat, child: const Text('Coba lagi'))])))
              : RefreshIndicator(onRefresh: _muat, child: ListView(padding: const EdgeInsets.all(16), children: _isi(_k!))),
      bottomNavigationBar: _k == null ? null : _tombol(_k!),
    );
  }

  List<Widget> _isi(Kunjungan k) {
    final romoMelihat = k.sebagai == 'ROMO';
    return [
      KesUi.kartu(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(romoMelihat ? k.keahlian : (k.romoNama ?? 'Romo'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18, color: KesUi.teks))),
            KesUi.chipStatus(k.status, k.statusLabel),
          ]),
          const SizedBox(height: 6),
          if (!romoMelihat) Text('Membutuhkan ${k.keahlian}${k.romoTempat != null ? ' · ${k.romoTempat}' : ''}', style: const TextStyle(color: KesUi.abu)),
          const SizedBox(height: 12),
          _baris(Icons.event_rounded, 'Jadwal', KesUi.tanggalPanjang(k.tanggal, k.jam)),
          if (k.alamat != null) _baris(Icons.place_rounded, 'Alamat', k.alamat!),
        ]),
      ),
      const SizedBox(height: 12),
      if (k.keluhan != null)
        KesUi.kartu(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Row(children: [
              Icon(Icons.lock_rounded, size: 16, color: KesUi.abu),
              SizedBox(width: 6),
              Text('Keluhan (rahasia)', style: TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
            ]),
            const SizedBox(height: 8),
            Text(k.keluhan!, style: const TextStyle(fontSize: 14.5, height: 1.45, color: KesUi.teks)),
          ]),
        )
      else if (k.sebagai == 'DOKTER_CALON')
        _info(Icons.lock_rounded, 'Keluhan Romo terlihat setelah Anda menerima permintaan ini.')
      else if (k.sebagai == 'PENGURUS')
        _info(Icons.visibility_off_rounded, 'Sebagai pengurus, Anda melihat jadwal dan status saja. Keluhan Romo bersifat rahasia.'),
      const SizedBox(height: 12),
      if (k.dokterNama != null)
        KesUi.kartu(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Dokter yang bertugas', style: TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
            const SizedBox(height: 8),
            Text(k.dokterNama!, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: KesUi.teks)),
            if (k.dokterKeahlian != null) Text(k.dokterKeahlian!, style: const TextStyle(color: KesUi.abu)),
            if (k.dokterLokasi != null) Text(k.dokterLokasi!, style: const TextStyle(color: KesUi.abu)),
            if (k.dokterTelepon != null) ...[const SizedBox(height: 10), _kontak(k.dokterTelepon!)],
          ]),
        ),
      if (k.romoTelepon != null) ...[
        const SizedBox(height: 12),
        KesUi.kartu(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Hubungi ${k.romoNama ?? 'Romo'}', style: const TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
            const SizedBox(height: 4),
            const Text('Pastikan jam kedatangan bersama Romo.', style: TextStyle(fontSize: 12.5, color: KesUi.abu)),
            const SizedBox(height: 10),
            _kontak(k.romoTelepon!),
          ]),
        ),
      ],
      if (k.status == 'PENDING' && romoMelihat) ...[const SizedBox(height: 12), _info(Icons.notifications_active_rounded, 'Permintaan sudah dikirim ke dokter relawan. Romo akan diberi tahu saat ada dokter yang menerima.')],
      const SizedBox(height: 12),
      KesUi.catatanDarurat(),
      const SizedBox(height: 24),
    ];
  }

  Widget _baris(IconData ikon, String label, String isi) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(ikon, size: 18, color: KesUi.biru),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: const TextStyle(fontSize: 12, color: KesUi.abu)),
            Text(isi, style: const TextStyle(fontWeight: FontWeight.w600, color: KesUi.teks)),
          ])),
        ]),
      );

  Widget _info(IconData ikon, String teks) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: const Color(0xFFEFF6FF), borderRadius: BorderRadius.circular(14)),
        child: Row(children: [Icon(ikon, size: 18, color: KesUi.biru), const SizedBox(width: 10), Expanded(child: Text(teks, style: const TextStyle(fontSize: 13, color: KesUi.teks)))]),
      );

  Widget _kontak(String telepon) => Row(children: [
        Expanded(child: OutlinedButton.icon(onPressed: () => _hubungi(telepon), icon: const Icon(Icons.call_rounded, size: 18), label: const Text('Telepon'))),
        const SizedBox(width: 8),
        Expanded(child: ElevatedButton.icon(
          onPressed: () => _hubungi(telepon, wa: true),
          icon: const Icon(Icons.chat_rounded, size: 18),
          label: const Text('WhatsApp'),
          style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF16A34A), foregroundColor: Colors.white),
        )),
      ]);

  Widget? _tombol(Kunjungan k) {
    Widget? btn;
    if (k.bisaTerima) {
      btn = _besar('Terima & Datang', KesUi.hijau, () => _aksi('terima', tanya: 'Terima permintaan ini?', isiTanya: 'Anda akan datang ke ${k.alamat ?? 'pastoran'} pada ${KesUi.tanggalPanjang(k.tanggal, k.jam)}.'));
    } else if (k.bisaSelesaikan) {
      btn = _besar('Selesaikan Kunjungan', KesUi.biru, () => _aksi('selesai', tanya: 'Tandai kunjungan selesai?'));
    } else if (k.sebagai == 'DOKTER_PENERIMA' && (k.status == 'CONFIRMED' || k.status == 'IN_PROGRESS')) {
      return const SafeArea(child: Padding(padding: EdgeInsets.all(16), child: Text('Tombol Selesaikan muncul pada hari kunjungan.', textAlign: TextAlign.center, style: TextStyle(color: KesUi.abu))));
    } else if (k.bisaBatalkan) {
      btn = OutlinedButton(
        onPressed: _busy ? null : () => _aksi('batal', tanya: 'Batalkan permintaan kunjungan?', isiTanya: k.dokterNama != null ? '${k.dokterNama} akan diberi tahu.' : null),
        style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFDC2626), padding: const EdgeInsets.symmetric(vertical: 14)),
        child: const Text('Batalkan Permintaan', style: TextStyle(fontWeight: FontWeight.w700)),
      );
    }
    if (btn == null) return null;
    return SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 12), child: SizedBox(width: double.infinity, child: btn)));
  }

  Widget _besar(String label, Color warna, VoidCallback onTap) => ElevatedButton(
        onPressed: _busy ? null : onTap,
        style: ElevatedButton.styleFrom(backgroundColor: warna, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 15), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
        child: Text(_busy ? 'Menyimpan…' : label, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
      );
}
