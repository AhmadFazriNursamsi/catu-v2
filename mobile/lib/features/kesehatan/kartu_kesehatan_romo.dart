import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'kesehatan_ui.dart';
import 'konsultasi_screen.dart';
import 'minta_kunjungan_screen.dart';

/// Kartu di Beranda Romo: pintu masuk Layanan Kesehatan Romo (minta kunjungan dokter & konsultasi; riwayatnya di tab Riwayat → Kesehatan).
class KartuKesehatanRomo extends StatelessWidget {
  final Map<String, dynamic> user;
  const KartuKesehatanRomo({super.key, required this.user});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xFFD1FAE5)),
          boxShadow: [
            BoxShadow(
                color: Colors.black.withValues(alpha: 0.04),
                blurRadius: 12,
                offset: const Offset(0, 3))
          ],
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Row(children: [
            Icon(Icons.health_and_safety_rounded, color: KesUi.hijau, size: 26),
            SizedBox(width: 10),
            Expanded(
                child: Text('Layanan Kesehatan Romo',
                    style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: KesUi.teks))),
          ]),
          const SizedBox(height: 4),
          const Text('Dokter relawan dari umat siap datang ke pastoran atau menjawab lewat chat.',
              style: TextStyle(fontSize: 12.5, color: KesUi.abu)),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              onPressed: () {
                HapticFeedback.selectionClick();
                Navigator.push(
                    context,
                    MaterialPageRoute(
                        builder: (_) => MintaKunjunganScreen(user: user)));
              },
              icon: const Icon(Icons.medical_services_rounded, size: 18),
              label: const Text('Minta Kunjungan',
                  style: TextStyle(fontWeight: FontWeight.w700)),
              style: ElevatedButton.styleFrom(
                  backgroundColor: KesUi.hijau,
                  foregroundColor: Colors.white,
                  elevation: 0,
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14))),
            ),
          ),
          const SizedBox(height: 8),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: () {
                HapticFeedback.selectionClick();
                Navigator.push(
                    context,
                    MaterialPageRoute(
                        builder: (_) => const PilihDokterKonsultasiScreen()));
              },
              icon: const Icon(Icons.chat_bubble_outline_rounded, size: 18),
              label: const Text('Konsultasi Kesehatan',
                  style: TextStyle(fontWeight: FontWeight.w700)),
              style: OutlinedButton.styleFrom(
                  foregroundColor: KesUi.hijau,
                  side: const BorderSide(color: KesUi.hijau, width: 1.3),
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14))),
            ),
          ),
        ]),
      ),
    );
  }
}
