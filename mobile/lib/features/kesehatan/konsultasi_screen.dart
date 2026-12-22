import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'kesehatan_api.dart';
import 'kesehatan_ui.dart';
import 'kunjungan_chat_screen.dart';

/// Chat konsultasi. Bila [id] masih null (Romo baru memilih dokter), pesan pertama membuka konsultasi.
class SumberChatKonsultasi extends SumberChatKesehatan {
  int? id;
  final int? dokterId;
  SumberChatKonsultasi({this.id, this.dokterId});

  @override
  String get banner => 'Konsultasi Kesehatan · hanya Romo & dokter yang bisa membaca';
  @override
  String get teksTerkunci => 'Konsultasi sudah selesai. Chat hanya bisa dibaca.';
  @override
  String? get labelAkhiri => id == null ? null : 'Akhiri Konsultasi';

  @override
  Future<KesehatanResult<ChatKunjungan>> muat(int setelah) async {
    final k = id;
    if (k == null) return const KesehatanResult(true, '', ChatKunjungan(true, null, []));
    return KesehatanApi.pesanKonsultasi(k, setelah: setelah);
  }

  @override
  Future<KesehatanResult<void>> kirim(String teks, String? foto) async {
    final k = id;
    if (k != null) return KesehatanApi.kirimPesanKonsultasi(k, teks, foto: foto);
    final r = await KesehatanApi.mulaiKonsultasi(dokterId!, teks, foto: foto);
    if (r.ok && (r.data ?? 0) > 0) id = r.data;
    return KesehatanResult(r.ok, r.message);
  }

  @override
  Future<KesehatanResult<void>> akhiri() async {
    final k = id;
    if (k == null) return const KesehatanResult(false, 'Konsultasi belum dimulai.');
    return KesehatanApi.akhiriKonsultasi(k);
  }
}

/// Chat privat konsultasi Romo <-> dokter (gaya chat CATU).
class KonsultasiChatScreen extends StatefulWidget {
  final int? konsultasiId;
  final DokterKonsultasi? dokter;
  const KonsultasiChatScreen({super.key, this.konsultasiId, this.dokter}) : assert(konsultasiId != null || dokter != null);

  @override
  State<KonsultasiChatScreen> createState() => _KonsultasiChatScreenState();
}

class _KonsultasiChatScreenState extends State<KonsultasiChatScreen> {
  late final SumberChatKonsultasi _sumber = SumberChatKonsultasi(id: widget.konsultasiId ?? widget.dokter?.konsultasiId, dokterId: widget.dokter?.id);

  @override
  Widget build(BuildContext context) => ChatKesehatanScreen(sumber: _sumber, judul: widget.dokter?.nama);
}

/// Romo: pilih dokter relawan untuk konsultasi. Semua dokter terverifikasi; yang satu paroki / kota tampil di atas.
class PilihDokterKonsultasiScreen extends StatefulWidget {
  const PilihDokterKonsultasiScreen({super.key});

  @override
  State<PilihDokterKonsultasiScreen> createState() => _PilihDokterKonsultasiScreenState();
}

class _PilihDokterKonsultasiScreenState extends State<PilihDokterKonsultasiScreen> {
  final _cari = TextEditingController();
  Timer? _tunda;
  List<Keahlian> _keahlian = [];
  int? _keahlianId;
  List<DokterKonsultasi> _dokter = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    KesehatanApi.keahlian().then((r) {
      if (mounted && r.ok) setState(() => _keahlian = r.data ?? []);
    });
    _muat();
  }

  @override
  void dispose() {
    _tunda?.cancel();
    _cari.dispose();
    super.dispose();
  }

  Future<void> _muat() async {
    setState(() {
      _loading = _dokter.isEmpty;
      _error = null;
    });
    final r = await KesehatanApi.dokterKonsultasi(cari: _cari.text.trim(), keahlianId: _keahlianId);
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (r.ok) {
        _dokter = r.data ?? [];
      } else {
        _error = r.message;
      }
    });
  }

  Future<void> _buka(DokterKonsultasi d) async {
    HapticFeedback.selectionClick();
    await Navigator.push(context, MaterialPageRoute(builder: (_) => KonsultasiChatScreen(dokter: d)));
    _muat();
  }

  @override
  Widget build(BuildContext context) {
    final dekat = _dokter.where((d) => d.dekat).toList();
    final lain = _dokter.where((d) => !d.dekat).toList();
    return Scaffold(
      backgroundColor: const Color(0xFFF1F5F9),
      appBar: KesUi.appBar('Konsultasi Kesehatan'),
      body: RefreshIndicator(
        onRefresh: _muat,
        child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 24), children: [
          KesUi.catatanDarurat(),
          const SizedBox(height: 12),
          TextField(
            controller: _cari,
            textInputAction: TextInputAction.search,
            onChanged: (_) {
              _tunda?.cancel();
              _tunda = Timer(const Duration(milliseconds: 400), _muat);
            },
            decoration: InputDecoration(
              hintText: 'Cari nama dokter, keahlian, paroki…',
              prefixIcon: const Icon(Icons.search_rounded),
              filled: true,
              fillColor: Colors.white,
              contentPadding: const EdgeInsets.symmetric(vertical: 12),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
            ),
          ),
          if (_keahlian.isNotEmpty) ...[
            const SizedBox(height: 10),
            SizedBox(
              height: 38,
              child: ListView(scrollDirection: Axis.horizontal, children: [
                _chip('Semua', _keahlianId == null, () => _pilihKeahlian(null)),
                for (final k in _keahlian) _chip(k.nama, _keahlianId == k.id, () => _pilihKeahlian(k.id)),
              ]),
            ),
          ],
          const SizedBox(height: 12),
          if (_loading)
            const Padding(padding: EdgeInsets.only(top: 60), child: Center(child: CircularProgressIndicator()))
          else if (_error != null)
            Padding(padding: const EdgeInsets.only(top: 40), child: Text(_error!, textAlign: TextAlign.center))
          else if (_dokter.isEmpty)
            KesUi.kartu(
              child: const Column(children: [
                Icon(Icons.person_search_rounded, size: 40, color: KesUi.abu),
                SizedBox(height: 8),
                Text('Dokter tidak ditemukan', textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.w700, color: KesUi.teks)),
                SizedBox(height: 6),
                Text('Coba kata pencarian atau keahlian lain.', textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: KesUi.abu)),
              ]),
            )
          else ...[
            if (dekat.isNotEmpty) ...[
              _judulBagian('Dokter di wilayah Romo'),
              for (final d in dekat) _kartuDokter(d),
            ],
            if (lain.isNotEmpty) ...[
              _judulBagian(dekat.isEmpty ? 'Dokter relawan' : 'Dokter lainnya'),
              for (final d in lain) _kartuDokter(d),
            ],
          ],
        ]),
      ),
    );
  }

  void _pilihKeahlian(int? id) {
    setState(() => _keahlianId = id);
    _muat();
  }

  Widget _chip(String label, bool aktif, VoidCallback onTap) => Padding(
        padding: const EdgeInsets.only(right: 8),
        child: ChoiceChip(
          label: Text(label),
          selected: aktif,
          onSelected: (_) => onTap(),
          selectedColor: KesUi.biru,
          backgroundColor: Colors.white,
          labelStyle: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: aktif ? Colors.white : KesUi.teks),
          side: BorderSide(color: aktif ? KesUi.biru : const Color(0xFFE2E8F0)),
          showCheckmark: false,
        ),
      );

  Widget _judulBagian(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 6, 4, 8),
        child: Text(t.toUpperCase(), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: KesUi.abu, letterSpacing: 0.6)),
      );

  Widget _kartuDokter(DokterKonsultasi d) {
    final tempat = [d.paroki, d.kota].whereType<String>().join(' · ');
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: () => _buka(d),
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), border: Border.all(color: const Color(0xFFE2E8F0))),
            child: Row(children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(color: KesUi.hijau.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(14)),
                child: const Icon(Icons.medical_services_rounded, color: KesUi.hijau),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(d.nama, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
                  const SizedBox(height: 2),
                  Text(d.keahlian, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: KesUi.hijau)),
                  if (d.lokasi != null) Text(d.lokasi!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: KesUi.abu)),
                  if (tempat.isNotEmpty) Text(tempat, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: KesUi.abu)),
                ]),
              ),
              const SizedBox(width: 8),
              if (d.konsultasiId != null)
                KesUi.chipStatus('OPEN', 'Sedang konsultasi')
              else
                const Icon(Icons.chat_bubble_outline_rounded, color: KesUi.biru, size: 22),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Status konsultasi. Untuk pengurus: hanya status, tanpa isi chat. Romo & dokter bisa membuka chat dari sini.
class KonsultasiStatusScreen extends StatefulWidget {
  final int id;
  const KonsultasiStatusScreen({super.key, required this.id});

  @override
  State<KonsultasiStatusScreen> createState() => _KonsultasiStatusScreenState();
}

class _KonsultasiStatusScreenState extends State<KonsultasiStatusScreen> {
  Konsultasi? _k;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _muat();
  }

  Future<void> _muat() async {
    final r = await KesehatanApi.detailKonsultasi(widget.id);
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (r.ok) {
        _k = r.data;
      } else {
        _error = r.message;
      }
    });
  }

  String _waktu(DateTime? t) {
    if (t == null) return '-';
    return KesUi.tanggalPanjang(KesUi.ymd(t), '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}');
  }

  @override
  Widget build(BuildContext context) {
    final k = _k;
    return Scaffold(
      backgroundColor: const Color(0xFFF1F5F9),
      appBar: KesUi.appBar('Konsultasi Kesehatan'),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : k == null
              ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error ?? 'Data tidak ditemukan.', textAlign: TextAlign.center)))
              : RefreshIndicator(
                  onRefresh: _muat,
                  child: ListView(padding: const EdgeInsets.all(16), children: [
                    KesUi.kartuInfo(icon: Icons.health_and_safety_rounded, iconBg: KesUi.hijau, judul: 'Konsultasi ${k.romoNama ?? 'Romo'}', isi: [
                      Padding(padding: const EdgeInsets.only(top: 10), child: Align(alignment: Alignment.centerLeft, child: KesUi.chipStatus(k.status, k.statusLabel))),
                      if (k.romoTempat != null) KesUi.tile(Icons.church_rounded, 'Paroki / Kota', k.romoTempat!),
                      KesUi.tile(Icons.play_circle_outline_rounded, 'Dimulai', _waktu(k.dimulai)),
                      KesUi.tile(Icons.flag_outlined, 'Selesai', k.terbuka ? '-' : _waktu(k.selesaiPada), akhir: true),
                    ]),
                    const SizedBox(height: 12),
                    KesUi.kartuInfo(icon: Icons.person_pin_rounded, iconBg: const Color(0xFF1D4ED8), judul: 'Dokter Relawan', isi: [
                      KesUi.tile(Icons.verified_user_rounded, 'Dokter', k.dokterNama ?? '-', warna: KesUi.hijau, akhir: k.dokterKeahlian == null && k.dokterLokasi == null),
                      if (k.dokterKeahlian != null) KesUi.tile(Icons.medical_information_rounded, 'Keahlian', k.dokterKeahlian!, akhir: k.dokterLokasi == null),
                      if (k.dokterLokasi != null) KesUi.tile(Icons.local_hospital_rounded, 'Tempat Praktik', k.dokterLokasi!, akhir: true),
                    ]),
                    const SizedBox(height: 12),
                    if (k.sebagai == 'PENGURUS')
                      KesUi.info(Icons.lock_rounded, 'Isi konsultasi bersifat rahasia. Pengurus hanya melihat status.')
                    else
                      SizedBox(
                        width: double.infinity,
                        child: ElevatedButton.icon(
                          onPressed: () async {
                            await Navigator.push(context, MaterialPageRoute(builder: (_) => KonsultasiChatScreen(konsultasiId: k.id)));
                            _muat();
                          },
                          icon: const Icon(Icons.chat_bubble_outline_rounded, size: 18),
                          label: Text(k.bisaKirim ? 'Buka Chat' : 'Lihat Riwayat Chat', style: const TextStyle(fontWeight: FontWeight.w700)),
                          style: ElevatedButton.styleFrom(backgroundColor: KesUi.biru, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16))),
                        ),
                      ),
                  ]),
                ),
    );
  }
}
