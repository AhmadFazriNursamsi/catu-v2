import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'kesehatan_api.dart';
import 'kesehatan_ui.dart';
import 'kunjungan_detail_screen.dart';

/// Romo meminta dokter relawan datang ke pastoran. Pilihan keahlian hanya yang punya dokter aktif di wilayahnya (BR-04).
class MintaKunjunganScreen extends StatefulWidget {
  final Map<String, dynamic> user;
  const MintaKunjunganScreen({super.key, required this.user});

  @override
  State<MintaKunjunganScreen> createState() => _MintaKunjunganScreenState();
}

class _MintaKunjunganScreenState extends State<MintaKunjunganScreen> {
  bool _loading = true;
  bool _sending = false;
  String? _error;
  List<Keahlian> _tersedia = [];
  int? _keahlianId;
  DateTime? _tanggal;
  TimeOfDay? _jam;
  final _keluhan = TextEditingController();
  final _alamat = TextEditingController();

  /// Pesan galat per kolom, tampil di bawah kolomnya. Diisi saat Kirim ditekan, diperbarui saat Romo mengubah isian.
  Map<String, String> _galat = {};

  /// Permintaan Romo yang belum selesai (bila ada): ditampilkan sebagai alasan tidak bisa meminta kunjungan baru.
  Kunjungan? _berjalan;
  bool _sudahCoba = false;

  bool get _ordo => '${widget.user['roleCode'] ?? widget.user['role_code'] ?? ''}'.toUpperCase() == 'ROMO_ORDO';

  @override
  void initState() {
    super.initState();
    _alamat.text = '${widget.user['address'] ?? ''}'.trim();
    _muat();
  }

  @override
  void dispose() {
    _keluhan.dispose();
    _alamat.dispose();
    super.dispose();
  }

  Future<void> _muat() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final r = await KesehatanApi.keahlianTersedia();
    if (!mounted) return;
    Kunjungan? berjalan;
    if (!r.ok && r.message.contains('sedang berjalan')) {
      final d = await KesehatanApi.daftar();
      if (!mounted) return;
      final aktif = (d.data ?? []).where((k) => k.sebagai == 'ROMO' && const ['PENDING', 'CONFIRMED', 'IN_PROGRESS'].contains(k.status)).toList();
      berjalan = aktif.isEmpty ? null : aktif.first;
    }
    setState(() {
      _loading = false;
      _berjalan = berjalan;
      if (!r.ok) {
        _error = r.message;
        return;
      }
      _tersedia = r.data ?? [];
      if (_tersedia.length == 1) _keahlianId = _tersedia.first.id;
    });
  }

  Future<void> _pilihTanggal() async {
    final now = DateTime.now();
    final t = await showDatePicker(
        context: context, initialDate: _tanggal ?? now, firstDate: DateTime(now.year, now.month, now.day), lastDate: now.add(const Duration(days: 60)), helpText: 'Tanggal kunjungan');
    if (t != null)
      setState(() {
        _tanggal = t;
        _cekUlang();
      });
  }

  Future<void> _pilihJam() async {
    final t = await showTimePicker(context: context, initialTime: _jam ?? const TimeOfDay(hour: 9, minute: 0), helpText: 'Jam kunjungan');
    if (t != null)
      setState(() {
        _jam = t;
        _cekUlang();
      });
  }

  Map<String, String> _validasi() {
    final g = <String, String>{};
    if (_keahlianId == null) g['keahlian'] = 'Pilih keahlian dokter yang dibutuhkan.';
    final keluhan = _keluhan.text.trim().length;
    if (keluhan < 5) g['keluhan'] = keluhan == 0 ? 'Keluhan wajib diisi.' : 'Keluhan terlalu singkat (minimal 5 huruf).';
    if (_tanggal == null && _jam == null) {
      g['waktu'] = 'Pilih tanggal dan jam kunjungan.';
    } else if (_tanggal == null) {
      g['waktu'] = 'Pilih tanggal kunjungan.';
    } else if (_jam == null) {
      g['waktu'] = 'Pilih jam kunjungan.';
    } else {
      final now = DateTime.now();
      final waktu = DateTime(_tanggal!.year, _tanggal!.month, _tanggal!.day, _jam!.hour, _jam!.minute);
      if (!waktu.isAfter(now)) g['waktu'] = 'Jam kunjungan hari ini sudah lewat. Pilih jam yang akan datang.';
    }
    final alamat = _alamat.text.trim().length;
    if (alamat < 5) g['alamat'] = alamat == 0 ? 'Alamat kunjungan wajib diisi.' : 'Alamat terlalu singkat (minimal 5 huruf).';
    return g;
  }

  void _cekUlang() {
    if (_sudahCoba) _galat = _validasi();
  }

  Future<void> _kirim() async {
    FocusScope.of(context).unfocus();
    final g = _validasi();
    setState(() {
      _sudahCoba = true;
      _galat = g;
    });
    if (g.isNotEmpty) return KesUi.pesan(context, 'Periksa lagi isian yang ditandai merah.', gagal: true);
    setState(() => _sending = true);
    final jam = '${_jam!.hour.toString().padLeft(2, '0')}:${_jam!.minute.toString().padLeft(2, '0')}';
    final r = await KesehatanApi.buatKunjungan(keahlianId: _keahlianId!, keluhan: _keluhan.text.trim(), tanggal: KesUi.ymd(_tanggal!), jam: jam, alamat: _alamat.text.trim());
    if (!mounted) return;
    setState(() => _sending = false);
    if (!r.ok) return KesUi.pesan(context, r.message, gagal: true);
    KesUi.pesan(context, 'Permintaan terkirim ke dokter relawan.');
    Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => KunjunganDetailScreen(id: r.data!)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: KesUi.latar,
      appBar: KesUi.appBar('Minta Kunjungan Dokter'),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? (_error!.contains('sedang berjalan')
                  ? _sedangBerjalan()
                  : Center(
                      child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [Text(_error!, textAlign: TextAlign.center), const SizedBox(height: 12), ElevatedButton(onPressed: _muat, child: const Text('Coba lagi'))]))))
              : ListView(padding: const EdgeInsets.all(16), children: [
                  KesUi.catatanDarurat(),
                  const SizedBox(height: 12),
                  if (_tersedia.isEmpty) _kosong() else ..._form(),
                ]),
    );
  }

  /// Layar saat Romo masih punya permintaan belum selesai: tunjukkan permintaan itu dan arahkan ke detailnya.
  Widget _sedangBerjalan() {
    final k = _berjalan;
    final menunggu = k?.status == 'PENDING';
    return ListView(padding: const EdgeInsets.all(16), children: [
      KesUi.kartu(
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.info_rounded, color: Color(0xFFC2410C)),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              menunggu
                  ? 'Romo masih punya permintaan yang menunggu dokter. Permintaan baru bisa dibuat setelah yang ini selesai atau dibatalkan.'
                  : 'Romo masih punya kunjungan dokter yang sedang berjalan. Permintaan baru bisa dibuat setelah kunjungan ini ditandai selesai.',
              style: const TextStyle(fontSize: 13.5, height: 1.4, color: KesUi.teks),
            ),
          ),
        ]),
      ),
      const SizedBox(height: 12),
      if (k != null)
        InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: _bukaBerjalan,
          child: KesUi.kartu(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                const Text('Permintaan yang sedang berjalan', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: KesUi.abu)),
                KesUi.chipStatus(k.status, k.statusLabel),
              ]),
              const SizedBox(height: 10),
              Text(k.keahlian, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: KesUi.teks)),
              const SizedBox(height: 6),
              Row(children: [
                const Icon(Icons.event_rounded, size: 16, color: KesUi.abu),
                const SizedBox(width: 6),
                Expanded(child: Text(KesUi.tanggalPanjang(k.tanggal, k.jam), style: const TextStyle(fontSize: 13, color: KesUi.teks))),
              ]),
              const SizedBox(height: 4),
              Row(children: [
                const Icon(Icons.person_rounded, size: 16, color: KesUi.abu),
                const SizedBox(width: 6),
                Expanded(child: Text(k.dokterNama != null ? 'Dokter: ${k.dokterNama}' : 'Belum ada dokter yang menerima', style: const TextStyle(fontSize: 13, color: KesUi.teks))),
              ]),
            ]),
          ),
        ),
      const SizedBox(height: 16),
      if (k != null)
        ElevatedButton.icon(
          onPressed: _bukaBerjalan,
          icon: const Icon(Icons.open_in_new_rounded, size: 18),
          label: Text(menunggu ? 'Lihat atau Batalkan Permintaan' : 'Lihat Kunjungan', style: const TextStyle(fontWeight: FontWeight.w800)),
          style: ElevatedButton.styleFrom(
              backgroundColor: KesUi.biru, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
        ),
      const SizedBox(height: 8),
      TextButton(onPressed: () => Navigator.pop(context), child: const Text('Kembali')),
    ]);
  }

  Future<void> _bukaBerjalan() async {
    final k = _berjalan;
    if (k == null) return;
    await Navigator.push(context, MaterialPageRoute(builder: (_) => KunjunganDetailScreen(id: k.id)));
    if (mounted) _muat(); // bila sudah dibatalkan/selesai, form langsung terbuka
  }

  Widget _teksGalat(String teks) => Padding(
        padding: const EdgeInsets.only(top: 6),
        child: Text(teks, style: const TextStyle(fontSize: 12.5, color: Color(0xFFDC2626), fontWeight: FontWeight.w600)),
      );

  Widget _kosong() => KesUi.kartu(
        child: Column(children: [
          const Icon(Icons.person_search_rounded, size: 40, color: KesUi.abu),
          const SizedBox(height: 8),
          Text('Belum ada dokter relawan terverifikasi di ${_ordo ? 'kota' : 'paroki'} Romo.', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700, color: KesUi.teks)),
          const SizedBox(height: 6),
          const Text('Ajak umat yang berprofesi dokter untuk mendaftar lewat Profil Saya → Pekerjaan di aplikasi CATU.', textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: KesUi.abu)),
        ]),
      );

  List<Widget> _form() => [
        KesUi.kartu(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Keahlian yang dibutuhkan', style: TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _tersedia.map((k) {
                final dipilih = k.id == _keahlianId;
                return ChoiceChip(
                  selected: dipilih,
                  selectedColor: KesUi.biru,
                  labelStyle: TextStyle(color: dipilih ? Colors.white : KesUi.teks, fontWeight: FontWeight.w600),
                  label: Text('${k.nama} · ${k.jumlahDokter}'),
                  onSelected: (_) => setState(() {
                    _keahlianId = k.id;
                    _cekUlang();
                  }),
                );
              }).toList(),
            ),
            const SizedBox(height: 6),
            if (_galat['keahlian'] != null) _teksGalat(_galat['keahlian']!),
            Text('Angka = jumlah dokter relawan di ${_ordo ? 'kota' : 'paroki'} Romo. Hanya mereka yang diberi tahu.', style: const TextStyle(fontSize: 12, color: KesUi.abu)),
          ]),
        ),
        const SizedBox(height: 12),
        KesUi.kartu(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Keluhan', style: TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
            const SizedBox(height: 8),
            TextField(
              controller: _keluhan,
              maxLines: 4,
              inputFormatters: [LengthLimitingTextInputFormatter(1000)],
              onChanged: (_) => setState(_cekUlang),
              decoration: InputDecoration(hintText: 'Mis. demam sejak 2 hari, badan lemas', errorText: _galat['keluhan'], border: OutlineInputBorder(borderRadius: BorderRadius.circular(12))),
            ),
            const SizedBox(height: 6),
            const Row(children: [
              Icon(Icons.lock_rounded, size: 14, color: KesUi.abu),
              SizedBox(width: 6),
              Expanded(child: Text('Hanya dibaca dokter yang menerima permintaan Romo.', style: TextStyle(fontSize: 12, color: KesUi.abu))),
            ]),
          ]),
        ),
        const SizedBox(height: 12),
        KesUi.kartu(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Waktu & tempat kunjungan', style: TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(
                  child: OutlinedButton.icon(
                      onPressed: _pilihTanggal,
                      icon: const Icon(Icons.event_rounded, size: 18),
                      label: Text(_tanggal == null ? 'Pilih tanggal' : '${_tanggal!.day}/${_tanggal!.month}/${_tanggal!.year}'))),
              const SizedBox(width: 8),
              Expanded(child: OutlinedButton.icon(onPressed: _pilihJam, icon: const Icon(Icons.schedule_rounded, size: 18), label: Text(_jam == null ? 'Pilih jam' : _jam!.format(context)))),
            ]),
            if (_galat['waktu'] != null) _teksGalat(_galat['waktu']!),
            const SizedBox(height: 10),
            TextField(
              controller: _alamat,
              onChanged: (_) => setState(_cekUlang),
              maxLines: 2,
              inputFormatters: [LengthLimitingTextInputFormatter(500)],
              decoration: InputDecoration(labelText: 'Alamat (pastoran)', errorText: _galat['alamat'], border: OutlineInputBorder(borderRadius: BorderRadius.circular(12))),
            ),
          ]),
        ),
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: ElevatedButton.icon(
            onPressed: _sending ? null : _kirim,
            icon: const Icon(Icons.send_rounded),
            label: Text(_sending ? 'Mengirim…' : 'Kirim Permintaan', style: const TextStyle(fontWeight: FontWeight.w800)),
            style: ElevatedButton.styleFrom(
                backgroundColor: KesUi.biru, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 15), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
          ),
        ),
        const SizedBox(height: 24),
      ];
}
