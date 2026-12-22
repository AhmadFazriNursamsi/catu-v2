import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'kesehatan_api.dart';
import 'kesehatan_ui.dart';
import '../profile/edit_profile_screen.dart';

/// Akun yang boleh menjadi Dokter Relawan: umat (termasuk pengurus & koordinator), bukan Romo/admin/umat pendatang.
bool bisaJadiDokterRelawan(Map<String, dynamic> user) {
  final role = '${user['roleCode'] ?? user['role_code'] ?? ''}'.toUpperCase();
  return const ['UMAT', 'PENGURUS_LINGKUNGAN', 'KOORDINATOR', 'KOORDINATOR_KEUSKUPAN'].contains(role);
}

/// Bagian "Dokter Relawan" di Profil Saya: nyalakan "Saya seorang Dokter", isi keahlian + STR + lokasi dinas,
/// lalu dikirim untuk diverifikasi Admin (terpisah dari tombol Simpan profil).
class BagianDokterRelawan extends StatefulWidget {
  final Map<String, dynamic> user;
  const BagianDokterRelawan({super.key, required this.user});

  @override
  State<BagianDokterRelawan> createState() => _BagianDokterRelawanState();
}

class _BagianDokterRelawanState extends State<BagianDokterRelawan> {
  bool _loading = true;
  bool _saving = false;
  String? _error;
  ProfilDokter? _profil;
  List<Keahlian> _keahlian = [];
  bool _dokter = false;
  int? _keahlianId;
  final _str = TextEditingController();
  final _lokasi = TextEditingController();

  @override
  void initState() {
    super.initState();
    _muat();
  }

  @override
  void dispose() {
    _str.dispose();
    _lokasi.dispose();
    super.dispose();
  }

  Future<void> _muat() async {
    setState(() { _loading = true; _error = null; });
    final res = await Future.wait([KesehatanApi.keahlian(), KesehatanApi.profilSaya()]);
    if (!mounted) return;
    final k = res[0] as KesehatanResult<List<Keahlian>>;
    final p = res[1] as KesehatanResult<ProfilDokter?>;
    setState(() {
      _loading = false;
      if (!k.ok || !p.ok) { _error = k.ok ? p.message : k.message; return; }
      _keahlian = k.data ?? [];
      _profil = p.data;
      _dokter = _profil != null;
      _keahlianId = _profil?.keahlianId;
      _str.text = _profil?.strNumber ?? '';
      _lokasi.text = _profil?.lokasiDinas ?? '';
    });
  }

  Future<void> _simpan() async {
    if (_keahlianId == null) return KesUi.pesan(context, 'Pilih jenis dokter Anda.', gagal: true);
    if (_str.text.trim().length < 6) return KesUi.pesan(context, 'Isi nomor STR sesuai yang tertulis di STR Anda.', gagal: true);
    if (_lokasi.text.trim().length < 3) return KesUi.pesan(context, 'Isi lokasi dinas, mis. nama rumah sakit atau klinik.', gagal: true);
    setState(() => _saving = true);
    final r = await KesehatanApi.simpanProfil(keahlianId: _keahlianId!, str: _str.text.trim(), lokasi: _lokasi.text.trim());
    if (!mounted) return;
    setState(() => _saving = false);
    KesUi.pesan(context, r.message, gagal: !r.ok);
    if (r.ok) _muat();
  }

  Future<void> _matikan() async {
    final ya = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Berhenti menjadi Dokter Relawan?'),
        content: const Text('Anda tidak akan menerima permintaan kunjungan dari Romo lagi. Anda bisa mendaftar lagi kapan saja.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Batal')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Ya, Berhenti', style: TextStyle(color: Color(0xFFDC2626)))),
        ],
      ),
    );
    if (ya != true) return;
    setState(() => _saving = true);
    final r = await KesehatanApi.hapusProfil();
    if (!mounted) return;
    setState(() => _saving = false);
    KesUi.pesan(context, r.message, gagal: !r.ok);
    if (r.ok) _muat();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Padding(padding: EdgeInsets.symmetric(vertical: 24), child: Center(child: CircularProgressIndicator()));
    if (_error != null) return _gagal();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: _isi());
  }

  Widget _gagal() => KesUi.kartu(
        child: Padding(
          padding: const EdgeInsets.all(8),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: KesUi.abu)),
            const SizedBox(height: 12),
            ElevatedButton(onPressed: _muat, child: const Text('Coba lagi')),
          ]),
        ),
      );

  /// Ringkas: satu kartu berisi sakelar + status singkat; form hanya muncul saat sakelar menyala.
  List<Widget> _isi() {
    final p = _profil;
    final (teksStatus, warna) = switch (p?.status) {
      'APPROVED' => ('Terverifikasi', KesUi.hijau),
      'REJECTED' => ('Ditolak: ${p?.alasanDitolak ?? '-'}', const Color(0xFFDC2626)),
      'PENDING' => ('Menunggu verifikasi Admin', const Color(0xFFC2410C)),
      _ => ('Diperiksa Admin sebelum aktif', KesUi.abu),
    };
    return [
      KesUi.kartu(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            activeThumbColor: KesUi.hijau,
            value: _dokter,
            title: const Text('Saya seorang Dokter', style: TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
            subtitle: Text(teksStatus, style: TextStyle(fontSize: 12.5, color: warna, fontWeight: p == null ? FontWeight.normal : FontWeight.w700)),
            onChanged: _saving
                ? null
                : (v) {
                    if (!v && _profil != null) { _matikan(); return; }
                    setState(() => _dokter = v);
                  },
          ),
          if (_dokter) ...[_form(), const SizedBox(height: 12)],
        ]),
      ),
    ];
  }

  Widget _form() {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SizedBox(height: 4),
      DropdownButtonFormField<int>(
        initialValue: _keahlian.any((k) => k.id == _keahlianId) ? _keahlianId : null,
        isExpanded: true,
        decoration: _dekor('Jenis Dokter'),
        items: _keahlian.map((k) => DropdownMenuItem(value: k.id, child: Text(k.nama))).toList(),
        onChanged: (v) => setState(() => _keahlianId = v),
      ),
      const SizedBox(height: 12),
      TextField(
        controller: _str,
        textCapitalization: TextCapitalization.characters,
        inputFormatters: [LengthLimitingTextInputFormatter(40)],
        decoration: _dekor('Nomor STR'),
      ),
      const SizedBox(height: 12),
      TextField(
        controller: _lokasi,
        inputFormatters: [LengthLimitingTextInputFormatter(255)],
        decoration: _dekor('Tempat praktik (RS / klinik)'),
      ),
      const SizedBox(height: 14),
      ElevatedButton(
        onPressed: _saving ? null : _simpan,
        style: ElevatedButton.styleFrom(backgroundColor: KesUi.biru, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
        child: Text(_saving ? 'Menyimpan…' : (_profil == null ? 'Kirim untuk Diverifikasi' : 'Simpan & Ajukan Ulang'), style: const TextStyle(fontWeight: FontWeight.w800)),
      ),
    ]);
  }

  InputDecoration _dekor(String label, {String? bantuan}) => InputDecoration(
        labelText: label,
        helperText: bantuan,
        helperMaxLines: 2,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
        filled: true,
        fillColor: Colors.white,
      );
}

/// Pemberitahuan DOCTOR_* membuka Profil Saya (tempat bagian Dokter Relawan).
Route<void> ruteProfilDokter(Map<String, dynamic> user) => MaterialPageRoute(builder: (_) => EditProfileScreen(user: user, onSaved: () {}));
