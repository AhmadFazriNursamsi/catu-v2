import 'package:flutter/material.dart';
import 'foto_dokter.dart';

/// Gaya bersama layar Layanan Kesehatan Romo (biru CATU, aksen hijau kesehatan).
class KesUi {
  static const biru = Color(0xFF1E5399);
  static const hijau = Color(0xFF059669);
  static const teks = Color(0xFF0F172A);
  static const abu = Color(0xFF64748B);
  static const latar = Color(0xFFF8FAFC);
  static const redup = Color(0xFF94A3B8);

  static PreferredSizeWidget appBar(String judul) => AppBar(
        backgroundColor: Colors.white,
        foregroundColor: teks,
        elevation: 0,
        title: Text(judul, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
      );

  static Widget kartu({required Widget child, EdgeInsets padding = const EdgeInsets.all(16)}) => Container(
        width: double.infinity,
        padding: padding,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: child,
      );

  static ({Color bg, Color fg}) warnaStatus(String status) {
    switch (status) {
      case 'PENDING':
        return (bg: const Color(0xFFFFF7ED), fg: const Color(0xFFC2410C));
      case 'CONFIRMED':
      case 'IN_PROGRESS':
      case 'OPEN':
        return (bg: const Color(0xFFEFF6FF), fg: biru);
      case 'DONE':
      case 'CLOSED':
      case 'AUTO_CLOSED':
        return (bg: const Color(0xFFECFDF5), fg: hijau);
      default:
        return (bg: const Color(0xFFF1F5F9), fg: abu);
    }
  }

  static Widget chipStatus(String status, String label) {
    final w = warnaStatus(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: w.bg, borderRadius: BorderRadius.circular(20)),
      child: Text(label, style: TextStyle(color: w.fg, fontSize: 12, fontWeight: FontWeight.w700)),
    );
  }

  /// Kartu ber-ikon, sama dengan _buildInfoCard di Detail Pelayanan.
  static Widget kartuInfo({required IconData icon, required Color iconBg, required String judul, required List<Widget> isi}) => Container(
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
              Expanded(child: Text(judul, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: teks, letterSpacing: -0.2))),
            ]),
          ),
          const Divider(height: 1, color: Color(0xFFF1F5F9)),
          Padding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 8), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: isi)),
        ]),
      );

  /// Baris label + nilai, sama dengan _buildInfoTile di Detail Pelayanan.
  static Widget tile(IconData ikon, String label, String nilai, {Color? warna, bool akhir = false}) => Column(children: [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Row(children: [
            Icon(ikon, size: 17, color: redup),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: const TextStyle(fontSize: 11.5, color: redup, fontWeight: FontWeight.w600, letterSpacing: 0.2)),
                const SizedBox(height: 2),
                Text(nilai.isNotEmpty ? nilai : '-', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: warna ?? teks, height: 1.3)),
              ]),
            ),
          ]),
        ),
        if (!akhir) const Divider(height: 1, thickness: 1, color: Color(0xFFF8FAFC)),
      ]);

  static Widget info(IconData ikon, String teks) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: const Color(0xFFF0F9FF), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFBAE6FD))),
        child: Row(children: [Icon(ikon, size: 18, color: const Color(0xFF0284C7)), const SizedBox(width: 10), Expanded(child: Text(teks, style: const TextStyle(fontSize: 12.5, height: 1.4, color: Color(0xFF0369A1), fontWeight: FontWeight.w600)))]),
      );

  /// Baris pertama kartu Dokter: foto profil (atau gambar bawaan) + nama.
  static Widget barisDokter(int? dokterId, String nama, {bool akhir = false}) => Column(children: [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Row(children: [
            FotoDokter(dokterId: dokterId, ukuran: 44),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Dokter', style: TextStyle(fontSize: 11.5, color: redup, fontWeight: FontWeight.w600, letterSpacing: 0.2)),
                const SizedBox(height: 2),
                Text(nama.isNotEmpty ? nama : '-', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: hijau, height: 1.3)),
              ]),
            ),
          ]),
        ),
        if (!akhir) const Divider(height: 1, thickness: 1, color: Color(0xFFF8FAFC)),
      ]);

  /// BR-14: layanan ini bukan gawat darurat.
  static Widget catatanDarurat() => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: const Color(0xFFFEF2F2), borderRadius: BorderRadius.circular(14)),
        child: const Row(children: [
          Icon(Icons.emergency_rounded, color: Color(0xFFDC2626), size: 20),
          SizedBox(width: 10),
          Expanded(child: Text('Bukan layanan gawat darurat. Bila darurat, hubungi 119 atau IGD terdekat.', style: TextStyle(fontSize: 12.5, color: Color(0xFF991B1B), fontWeight: FontWeight.w600))),
        ]),
      );

  static const _hari = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  static const _bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  /// "Rabu, 23 Desember 2026 · 09.00" (tanpa data lokal intl).
  static String tanggalPanjang(String ymd, String hhmm) {
    final d = DateTime.tryParse(ymd);
    if (d == null) return '$ymd $hhmm';
    return '${_hari[d.weekday - 1]}, ${d.day} ${_bulan[d.month - 1]} ${d.year} · ${hhmm.replaceAll(':', '.')}';
  }

  static String ymd(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  static void pesan(BuildContext context, String teks, {bool gagal = false}) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(teks),
      backgroundColor: gagal ? const Color(0xFFDC2626) : hijau,
      behavior: SnackBarBehavior.floating,
    ));
  }
}
