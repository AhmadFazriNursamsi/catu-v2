import 'package:flutter/material.dart';
import 'bagian_dokter_relawan.dart';
import 'konsultasi_screen.dart';
import 'kunjungan_chat_screen.dart';
import 'kunjungan_detail_screen.dart';

/// Ketukan pemberitahuan Layanan Kesehatan Romo. Mengembalikan true bila sudah ditangani di sini.
Future<bool> bukaPemberitahuanKesehatan(NavigatorState nav, String type, Object? healthVisitId, Map<String, dynamic> user, {Object? healthConsultationId}) async {
  final t = type.toUpperCase();
  if (t.startsWith('HEALTH_CONSULT')) {
    final id = int.tryParse('${healthConsultationId ?? ''}');
    if (id == null || id <= 0) return false;
    // Pengurus hanya melihat status; Romo & dokter langsung ke chat.
    if (t == 'HEALTH_CONSULT_MONITOR') {
      await nav.push(MaterialPageRoute(builder: (_) => KonsultasiStatusScreen(id: id)));
    } else {
      await nav.push(MaterialPageRoute(builder: (_) => KonsultasiChatScreen(konsultasiId: id)));
    }
    return true;
  }
  if (t.startsWith('HEALTH_')) {
    final id = int.tryParse('${healthVisitId ?? ''}');
    if (id == null || id <= 0) return false;
    if (t == 'HEALTH_CHAT_MESSAGE') {
      await nav.push(MaterialPageRoute(builder: (_) => KunjunganChatScreen(visitId: id)));
      return true;
    }
    await nav.push(MaterialPageRoute(builder: (_) => KunjunganDetailScreen(id: id)));
    return true;
  }
  if (t == 'DOCTOR_APPROVED' || t == 'DOCTOR_REJECTED') {
    await nav.push(ruteProfilDokter(user));
    return true;
  }
  return false;
}
