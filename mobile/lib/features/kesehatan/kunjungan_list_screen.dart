import 'package:flutter/material.dart';
import 'kesehatan_api.dart';
import 'kesehatan_ui.dart';
import 'kunjungan_detail_screen.dart';
import 'minta_kunjungan_screen.dart';

/// Daftar permintaan kunjungan sesuai peran: Romo = riwayat kesehatannya; dokter = yang terbuka untuknya + yang ia tangani;
/// pengurus lingkungan = Romo di parokinya (status saja).
class KunjunganListScreen extends StatefulWidget {
  final Map<String, dynamic> user;
  const KunjunganListScreen({super.key, required this.user});

  @override
  State<KunjunganListScreen> createState() => _KunjunganListScreenState();
}

class _KunjunganListScreenState extends State<KunjunganListScreen> {
  bool _loading = true;
  String? _error;
  List<Kunjungan> _data = [];

  bool get _romo => '${widget.user['roleCode'] ?? widget.user['role_code'] ?? ''}'.toUpperCase().startsWith('ROMO');

  @override
  void initState() {
    super.initState();
    _muat();
  }

  Future<void> _muat() async {
    setState(() { _loading = _data.isEmpty; _error = null; });
    final r = await KesehatanApi.daftar();
    if (!mounted) return;
    setState(() { _loading = false; if (r.ok) { _data = r.data ?? []; } else { _error = r.message; } });
  }

  Future<void> _buka(Kunjungan k) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => KunjunganDetailScreen(id: k.id)));
    _muat();
  }

  @override
  Widget build(BuildContext context) {
    final terbukaUntukSaya = _data.where((k) => k.sebagai == 'DOKTER_CALON').toList();
    final lain = _data.where((k) => k.sebagai != 'DOKTER_CALON').toList();
    return Scaffold(
      backgroundColor: KesUi.latar,
      appBar: KesUi.appBar(_romo ? 'Riwayat Kesehatan' : 'Permintaan Kesehatan'),
      floatingActionButton: _romo
          ? FloatingActionButton.extended(
              backgroundColor: KesUi.biru,
              foregroundColor: Colors.white,
              onPressed: () async {
                await Navigator.push(context, MaterialPageRoute(builder: (_) => MintaKunjunganScreen(user: widget.user)));
                _muat();
              },
              icon: const Icon(Icons.add_rounded),
              label: const Text('Minta Kunjungan', style: TextStyle(fontWeight: FontWeight.w800)),
            )
          : null,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _muat,
              child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 96), children: [
                if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(_error!, style: const TextStyle(color: Color(0xFFDC2626)))),
                if (terbukaUntukSaya.isNotEmpty) ...[
                  const Text('Menunggu dokter', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: KesUi.teks)),
                  const SizedBox(height: 8),
                  ...terbukaUntukSaya.map(_item),
                  const SizedBox(height: 16),
                  const Text('Riwayat', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: KesUi.teks)),
                  const SizedBox(height: 8),
                ],
                ...lain.map(_item),
                if (_data.isEmpty && _error == null)
                  Padding(
                    padding: const EdgeInsets.only(top: 60),
                    child: Column(children: [
                      const Icon(Icons.health_and_safety_rounded, size: 48, color: KesUi.abu),
                      const SizedBox(height: 10),
                      Text(_romo ? 'Belum ada permintaan kunjungan.' : 'Belum ada permintaan kunjungan untuk Anda.', style: const TextStyle(color: KesUi.abu, fontWeight: FontWeight.w600)),
                    ]),
                  ),
              ]),
            ),
    );
  }

  Widget _item(Kunjungan k) {
    final judul = _romo ? k.keahlian : (k.romoNama ?? 'Romo');
    final sub = _romo ? (k.dokterNama != null ? 'Dokter: ${k.dokterNama}' : 'Belum ada dokter') : '${k.keahlian}${k.romoTempat != null ? ' · ${k.romoTempat}' : ''}';
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => _buka(k),
        child: KesUi.kartu(
          child: Row(children: [
            Container(
              width: 44, height: 44,
              decoration: BoxDecoration(color: KesUi.warnaStatus(k.status).bg, borderRadius: BorderRadius.circular(14)),
              child: Icon(Icons.medical_services_rounded, color: KesUi.warnaStatus(k.status).fg),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(judul, style: const TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
                const SizedBox(height: 2),
                Text(sub, style: const TextStyle(fontSize: 12.5, color: KesUi.abu)),
                const SizedBox(height: 2),
                Text(KesUi.tanggalPanjang(k.tanggal, k.jam), style: const TextStyle(fontSize: 12, color: KesUi.abu)),
              ]),
            ),
            const SizedBox(width: 8),
            KesUi.chipStatus(k.status, k.sebagai == 'DOKTER_CALON' ? 'Butuh dokter' : k.statusLabel),
          ]),
        ),
      ),
    );
  }
}
