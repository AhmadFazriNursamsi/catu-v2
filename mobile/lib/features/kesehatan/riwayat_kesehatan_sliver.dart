import 'package:flutter/material.dart';
import 'kesehatan_api.dart';
import 'foto_dokter.dart';
import 'kesehatan_ui.dart';
import 'konsultasi_screen.dart';
import 'kunjungan_detail_screen.dart';

/// Data tab "Kesehatan" di Riwayat: kunjungan & konsultasi milik Romo, atau yang ditangani dokter relawan (termasuk yang sudah selesai).
class RiwayatKesehatanData {
  List<Kunjungan> items = [];
  List<Konsultasi> konsultasi = [];
  bool loaded = false;

  bool get ada => items.isNotEmpty || konsultasi.isNotEmpty;

  Future<void> muat() async {
    final hasil = await Future.wait([KesehatanApi.daftar(), KesehatanApi.daftarKonsultasi()]);
    final r = hasil[0] as KesehatanResult<List<Kunjungan>>;
    final c = hasil[1] as KesehatanResult<List<Konsultasi>>;
    if (r.ok) items = (r.data ?? []).where((k) => k.sebagai == 'ROMO' || k.sebagai == 'DOKTER_PENERIMA').toList();
    if (c.ok) konsultasi = (c.data ?? []).where((k) => k.sebagai == 'ROMO' || k.sebagai == 'DOKTER').toList();
    loaded = r.ok || c.ok;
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
    if (data.konsultasi.isNotEmpty)
      SliverPadding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
        sliver: SliverList(
          delegate: SliverChildListDelegate([
            const _JudulBagian('Konsultasi'),
            for (final k in data.konsultasi) _KartuKonsultasi(k: k, data: data, onChanged: onChanged),
            if (items.isNotEmpty) const _JudulBagian('Kunjungan Dokter'),
          ]),
        ),
      ),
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
                  if (ctx.mounted) onChanged();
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

class _JudulBagian extends StatelessWidget {
  final String teks;
  const _JudulBagian(this.teks);
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 4, 4, 8),
        child: Text(teks.toUpperCase(), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: KesUi.abu, letterSpacing: 0.6)),
      );
}

class _KartuKonsultasi extends StatelessWidget {
  final Konsultasi k;
  final RiwayatKesehatanData data;
  final VoidCallback onChanged;
  const _KartuKonsultasi({required this.k, required this.data, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final judul = k.lawan ?? (k.sebagai == 'ROMO' ? 'Dokter' : 'Romo');
    final sub = k.sebagai == 'ROMO' ? (k.dokterKeahlian ?? 'Dokter relawan') : (k.romoTempat ?? 'Romo');
    final w = k.pesanTerakhirPada;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () async {
          await Navigator.push(context, MaterialPageRoute(builder: (_) => KonsultasiChatScreen(konsultasiId: k.id)));
          await data.muat();
          if (context.mounted) onChanged();
        },
        child: KesUi.kartu(
          child: Row(children: [
            if (k.sebagai == 'ROMO')
              FotoDokter(dokterId: k.dokterId, ukuran: 44)
            else
              Container(
                width: 44, height: 44,
                decoration: BoxDecoration(color: KesUi.warnaStatus(k.status).bg, borderRadius: BorderRadius.circular(14)),
                child: Icon(Icons.chat_rounded, color: KesUi.warnaStatus(k.status).fg),
              ),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(judul, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, color: KesUi.teks)),
              const SizedBox(height: 2),
              Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5, color: KesUi.abu)),
              if (k.pesanTerakhir != null) ...[
                const SizedBox(height: 2),
                Text(k.pesanTerakhir!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, color: k.belumDibaca > 0 ? KesUi.teks : KesUi.abu, fontWeight: k.belumDibaca > 0 ? FontWeight.w700 : FontWeight.w400)),
              ],
              if (w != null) ...[
                const SizedBox(height: 2),
                Text(KesUi.tanggalPanjang(KesUi.ymd(w), '${w.hour.toString().padLeft(2, '0')}:${w.minute.toString().padLeft(2, '0')}'), style: const TextStyle(fontSize: 12, color: KesUi.abu)),
              ],
            ])),
            const SizedBox(width: 8),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              KesUi.chipStatus(k.status, k.statusLabel),
              if (k.belumDibaca > 0) ...[
                const SizedBox(height: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(color: const Color(0xFFDC2626), borderRadius: BorderRadius.circular(10)),
                  child: Text('${k.belumDibaca}', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w800)),
                ),
              ],
            ]),
          ]),
        ),
      ),
    );
  }
}
