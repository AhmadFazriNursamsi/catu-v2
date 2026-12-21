import 'package:flutter/material.dart';

/// Gaya bersama layar Layanan Kesehatan Romo (biru CATU, aksen hijau kesehatan).
class KesUi {
  static const biru = Color(0xFF1E5399);
  static const hijau = Color(0xFF059669);
  static const teks = Color(0xFF0F172A);
  static const abu = Color(0xFF64748B);
  static const latar = Color(0xFFF8FAFC);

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
        return (bg: const Color(0xFFEFF6FF), fg: biru);
      case 'DONE':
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
