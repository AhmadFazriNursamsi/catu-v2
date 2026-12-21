import 'package:flutter/material.dart';
import 'dokter_relawan_screen.dart';
import 'kunjungan_detail_screen.dart';

/// Ketukan pemberitahuan Layanan Kesehatan Romo. Mengembalikan true bila sudah ditangani di sini.
Future<bool> bukaPemberitahuanKesehatan(NavigatorState nav, String type, Object? healthVisitId, Map<String, dynamic> user) async {
  final t = type.toUpperCase();
  if (t.startsWith('HEALTH_')) {
    final id = int.tryParse('${healthVisitId ?? ''}');
    if (id == null || id <= 0) return false;
    await nav.push(MaterialPageRoute(builder: (_) => KunjunganDetailScreen(id: id)));
    return true;
  }
  if (t == 'DOCTOR_APPROVED' || t == 'DOCTOR_REJECTED') {
    await nav.push(MaterialPageRoute(builder: (_) => DokterRelawanScreen(user: user)));
    return true;
  }
  return false;
}
