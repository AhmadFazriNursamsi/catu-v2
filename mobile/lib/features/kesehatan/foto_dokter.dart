import 'dart:convert';
import 'package:flutter/material.dart';
import 'kesehatan_api.dart';
import 'kesehatan_ui.dart';

/// Foto profil dokter relawan (bulat). Bila dokter belum memasang foto, tampil gambar bawaan (ikon dokter hijau).
/// Foto diambil sekali per dokter lalu disimpan di memori selama aplikasi berjalan.
class FotoDokter extends StatefulWidget {
  final int? dokterId;
  final double ukuran;

  /// false = server sudah memberi tahu dokter belum memasang foto (tanpa memanggil server lagi).
  final bool? adaFoto;
  const FotoDokter({super.key, required this.dokterId, this.ukuran = 44, this.adaFoto});

  static final Map<int, ImageProvider?> _cache = {};
  static final Map<int, Future<ImageProvider?>> _proses = {};

  static Future<ImageProvider?> _ambil(int id) {
    if (_cache.containsKey(id)) return Future.value(_cache[id]);
    return _proses.putIfAbsent(id, () async {
      final r = await KesehatanApi.fotoDokter(id);
      _proses.remove(id);
      if (!r.ok) return null; // gagal jaringan: jangan disimpan, coba lagi nanti
      final img = gambarDari(r.data);
      _cache[id] = img;
      return img;
    });
  }

  /// Data URL / URL foto -> ImageProvider; null bila kosong / tidak valid.
  static ImageProvider? gambarDari(String? foto) {
    final f = (foto ?? '').trim();
    if (f.isEmpty) return null;
    if (f.startsWith('data:image')) {
      try {
        return MemoryImage(base64Decode(f.substring(f.indexOf(',') + 1)));
      } catch (_) {
        return null;
      }
    }
    if (f.startsWith('http://') || f.startsWith('https://')) return NetworkImage(f);
    return null;
  }

  @override
  State<FotoDokter> createState() => _FotoDokterState();
}

class _FotoDokterState extends State<FotoDokter> {
  ImageProvider? _img;

  @override
  void initState() {
    super.initState();
    _muat();
  }

  @override
  void didUpdateWidget(FotoDokter old) {
    super.didUpdateWidget(old);
    if (old.dokterId != widget.dokterId) _muat();
  }

  void _muat() {
    final id = widget.dokterId;
    _img = id == null ? null : FotoDokter._cache[id];
    if (id == null || widget.adaFoto == false || FotoDokter._cache.containsKey(id)) return;
    FotoDokter._ambil(id).then((img) {
      if (mounted && widget.dokterId == id) setState(() => _img = img);
    });
  }

  @override
  Widget build(BuildContext context) {
    final u = widget.ukuran;
    final bawaan = Container(
      width: u,
      height: u,
      decoration: BoxDecoration(color: KesUi.hijau.withValues(alpha: 0.12), shape: BoxShape.circle),
      child: Icon(Icons.medical_services_rounded, color: KesUi.hijau, size: u * 0.5),
    );
    final img = _img;
    if (img == null) return bawaan;
    return ClipOval(
      child: Image(image: img, width: u, height: u, fit: BoxFit.cover, gaplessPlayback: true, errorBuilder: (_, __, ___) => bawaan),
    );
  }
}
