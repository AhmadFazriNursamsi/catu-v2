import 'package:flutter/material.dart';
import 'kesehatan_api.dart';
import 'kesehatan_ui.dart';
import 'kunjungan_detail_screen.dart';

/// Data tab "Kesehatan" di Riwayat: kunjungan milik Romo, atau yang ditangani dokter relawan (termasuk yang sudah selesai).
class RiwayatKesehatanData {
  List<Kunjungan> items = [];
  bool loaded = false;

  bool get ada => items.isNotEmpty;

  Future<void> muat() async {
    final r = await KesehatanApi.daftar();
    if (!r.ok) return;
    items = (r.data ?? []).where((k) => k.sebagai == 'ROMO' || k.sebagai == 'DOKTER_PENERIMA').toList();
    loaded = true;
  }
}

class PilihanJenisRiwayat extends StatelessWidget {
  final bool kesehatan;
  final ValueChanged<bool> onChanged;
  const PilihanJenisRiwayat({super.key, required this.kesehatan, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    Widget tombol(String label, bool nilai) => Expanded(
          child: GestureDetector(
            onTap: () => onChanged(nilai),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              padding: const EdgeInsets.symmetric(vertical: 10),
              decoration: BoxDecoration(color: kesehatan == nilai ? KesUi.biru : Colors.transparent, borderRadius: BorderRadius.circular(12)),
              child: Text(label, textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.w800, color: kesehatan == nilai ? Colors.white : KesUi.abu)),
            ),
          ),
        );
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFE2E8F0))),
      child: Row(children: [tombol('Pelayanan', false), tombol('Kesehatan', true)]),
    );
  }
}

List<Widget> riwayatKesehatanSlivers(BuildContext context, RiwayatKesehatanData data, VoidCallback onChanged) {
  final items = data.items;
  return [
    SliverPadding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 100),
      sliver: SliverList(
        delegate: SliverChildBuilderDelegate(
          (ctx, i) {
            final k = items[i];
            final judul = k.sebagai == 'ROMO' ? k.keahlian : (k.romoNama ?? 'Romo');
            final sub = k.sebagai == 'ROMO' ? (k.dokterNama != null ? 'Dokter: ${k.dokterNama}' : 'Belum ada dokter') : '${k.keahlian}${k.romoTempat != null ? ' · ${k.romoTempat}' : ''}';
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: InkWell(
                borderRadius: BorderRadius.circular(18),
                onTap: () async {
                  await Navigator.push(ctx, MaterialPageRoute(builder: (_) => KunjunganDetailScreen(id: k.id)));
                  await data.muat();
                  onChanged();
                },
                child: KesUi.kartu(
                  child: Row(children: [
                    Container(
                      width: 44, height: 44,
                      decoration: BoxDecoration(color: KesUi.warnaStatus(k.status).bg, borderRadius: BorderRadius.circular(14)),
                      child: Icon(Icons.medical_services_rounded, color: KesUi.warnaStatus(k.status).fg),
                    ),
                    const SizedBox(width: 12),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(judul, style: const TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
                      const SizedBox(height: 2),
                      Text(sub, style: const TextStyle(fontSize: 12.5, color: KesUi.abu)),
                      const SizedBox(height: 2),
                      Text(KesUi.tanggalPanjang(k.tanggal, k.jam), style: const TextStyle(fontSize: 12, color: KesUi.abu)),
                    ])),
                    const SizedBox(width: 8),
                    KesUi.chipStatus(k.status, k.statusLabel),
                  ]),
                ),
              ),
            );
          },
          childCount: items.length,
        ),
      ),
    ),
  ];
}
