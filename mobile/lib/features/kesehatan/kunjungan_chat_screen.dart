import 'dart:async';
import 'package:flutter/material.dart';
import 'kesehatan_api.dart';
import 'kesehatan_ui.dart';

/// Chat privat Romo <-> dokter penerima untuk satu kunjungan. Pesan baru diambil tiap 3 detik selama layar terbuka.
class KunjunganChatScreen extends StatefulWidget {
  final int visitId;
  final String? judul;
  const KunjunganChatScreen({super.key, required this.visitId, this.judul});

  @override
  State<KunjunganChatScreen> createState() => _KunjunganChatScreenState();
}

class _KunjunganChatScreenState extends State<KunjunganChatScreen> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  final List<PesanKunjungan> _pesan = [];
  Timer? _timer;
  bool _loading = true;
  bool _sending = false;
  bool _bisaKirim = false;
  String? _lawan;
  String? _error;

  @override
  void initState() {
    super.initState();
    _lawan = widget.judul;
    _muat();
    _timer = Timer.periodic(const Duration(seconds: 3), (_) => _muat(diam: true));
  }

  @override
  void dispose() {
    _timer?.cancel();
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _muat({bool diam = false}) async {
    final setelah = _pesan.isEmpty ? 0 : _pesan.last.id;
    final r = await KesehatanApi.pesan(widget.visitId, setelah: setelah);
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (!r.ok) {
        if (!diam) _error = r.message;
        return;
      }
      _error = null;
      _bisaKirim = r.data!.bisaKirim;
      _lawan = r.data!.lawan ?? _lawan;
      final baru = r.data!.pesan.where((p) => _pesan.every((x) => x.id != p.id)).toList();
      _pesan.addAll(baru);
      if (baru.isNotEmpty) WidgetsBinding.instance.addPostFrameCallback((_) => _keBawah());
    });
  }

  void _keBawah() {
    if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
  }

  Future<void> _kirim() async {
    final teks = _input.text.trim();
    if (teks.isEmpty || _sending) return;
    setState(() => _sending = true);
    final r = await KesehatanApi.kirimPesan(widget.visitId, teks);
    if (!mounted) return;
    setState(() => _sending = false);
    if (!r.ok) return KesUi.pesan(context, r.message, gagal: true);
    _input.clear();
    _muat(diam: true);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF1F5F9),
      appBar: AppBar(
        backgroundColor: Colors.white,
        foregroundColor: KesUi.teks,
        elevation: 0,
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(_lawan ?? 'Chat Kunjungan', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
          const Text('Chat kunjungan dokter · privat', style: TextStyle(fontSize: 12, color: KesUi.abu)),
        ]),
      ),
      body: Column(children: [
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _error != null && _pesan.isEmpty
                  ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)))
                  : _pesan.isEmpty
                      ? const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('Belum ada pesan. Mulai dengan memastikan jam kedatangan.', textAlign: TextAlign.center, style: TextStyle(color: KesUi.abu))))
                      : ListView.builder(controller: _scroll, padding: const EdgeInsets.fromLTRB(12, 12, 12, 12), itemCount: _pesan.length, itemBuilder: (_, i) => _gelembung(_pesan[i])),
        ),
        _bisaKirim ? _kotakKirim() : _tertutup(),
      ]),
    );
  }

  Widget _gelembung(PesanKunjungan p) {
    final jam = '${p.waktu.hour.toString().padLeft(2, '0')}.${p.waktu.minute.toString().padLeft(2, '0')}';
    return Align(
      alignment: p.milikSaya ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
        decoration: BoxDecoration(
          color: p.milikSaya ? KesUi.biru : Colors.white,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(16), topRight: const Radius.circular(16),
            bottomLeft: Radius.circular(p.milikSaya ? 16 : 4), bottomRight: Radius.circular(p.milikSaya ? 4 : 16),
          ),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Align(alignment: Alignment.centerLeft, child: Text(p.pesan, style: TextStyle(fontSize: 15, height: 1.35, color: p.milikSaya ? Colors.white : KesUi.teks))),
          const SizedBox(height: 2),
          Row(mainAxisSize: MainAxisSize.min, children: [
            Text(jam, style: TextStyle(fontSize: 11, color: p.milikSaya ? Colors.white70 : KesUi.abu)),
            if (p.milikSaya) ...[const SizedBox(width: 4), Icon(p.dibaca ? Icons.done_all_rounded : Icons.done_rounded, size: 14, color: p.dibaca ? const Color(0xFF7DD3FC) : Colors.white70)],
          ]),
        ]),
      ),
    );
  }

  Widget _kotakKirim() => SafeArea(
        top: false,
        child: Container(
          color: Colors.white,
          padding: const EdgeInsets.fromLTRB(12, 8, 8, 8),
          child: Row(children: [
            Expanded(
              child: TextField(
                controller: _input,
                minLines: 1,
                maxLines: 4,
                maxLength: 2000,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(
                  hintText: 'Tulis pesan…', counterText: '', filled: true, fillColor: const Color(0xFFF1F5F9),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(22), borderSide: BorderSide.none),
                ),
              ),
            ),
            const SizedBox(width: 6),
            IconButton.filled(
              onPressed: _sending ? null : _kirim,
              style: IconButton.styleFrom(backgroundColor: KesUi.biru),
              icon: _sending ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.send_rounded, color: Colors.white),
            ),
          ]),
        ),
      );

  Widget _tertutup() => const SafeArea(
        top: false,
        child: Padding(padding: EdgeInsets.all(14), child: Text('Kunjungan sudah selesai. Chat hanya bisa dibaca.', textAlign: TextAlign.center, style: TextStyle(color: KesUi.abu))),
      );
}
