import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'foto_dokter.dart';
import 'kesehatan_api.dart';
import 'kesehatan_ui.dart';

/// Sumber data sebuah chat kesehatan privat (kunjungan atau konsultasi).
abstract class SumberChatKesehatan {
  /// Teks banner tersemat di atas chat.
  String get banner;

  /// Teks saat chat sudah ditutup (hanya dibaca).
  String get teksTerkunci;

  Future<KesehatanResult<ChatKunjungan>> muat(int setelah);
  Future<KesehatanResult<void>> kirim(String teks, String? foto);

  /// Bila tidak null: menu "Akhiri" di AppBar selama chat masih terbuka.
  String? get labelAkhiri => null;
  Future<KesehatanResult<void>> akhiri() async => const KesehatanResult(false, 'Tidak tersedia.');
}

class SumberChatKunjungan extends SumberChatKesehatan {
  final int visitId;
  SumberChatKunjungan(this.visitId);
  @override
  String get banner => 'Chat Kunjungan Dokter · hanya Romo & dokter yang bisa membaca';
  @override
  String get teksTerkunci => 'Kunjungan sudah selesai. Chat hanya bisa dibaca.';
  @override
  Future<KesehatanResult<ChatKunjungan>> muat(int setelah) => KesehatanApi.pesan(visitId, setelah: setelah);
  @override
  Future<KesehatanResult<void>> kirim(String teks, String? foto) => KesehatanApi.kirimPesan(visitId, teks, foto: foto);
}

/// Chat privat Romo <-> dokter penerima untuk satu kunjungan.
class KunjunganChatScreen extends StatelessWidget {
  final int visitId;
  final String? judul;
  final int? fotoDokterId;
  const KunjunganChatScreen({super.key, required this.visitId, this.judul, this.fotoDokterId});

  @override
  Widget build(BuildContext context) => ChatKesehatanScreen(sumber: SumberChatKunjungan(visitId), judul: judul, fotoDokterId: fotoDokterId);
}

/// Chat privat kesehatan. Tampilan mengikuti chat pelayanan CATU (ChatScreen): gelembung biru #1E5399, kotak ketik bergaris biru, foto galeri/kamera.
/// Pesan baru diambil tiap 3 detik selama layar terbuka.
class ChatKesehatanScreen extends StatefulWidget {
  final SumberChatKesehatan sumber;
  final String? judul;

  /// Bila diisi (Romo melihat dokter): foto profil dokter di AppBar.
  final int? fotoDokterId;
  const ChatKesehatanScreen({super.key, required this.sumber, this.judul, this.fotoDokterId});

  @override
  State<ChatKesehatanScreen> createState() => _ChatKesehatanScreenState();
}

const _biru = Color(0xFF1E5399);
const _gelap = Color(0xFF0F172A);
const _abu = Color(0xFF64748B);

class _ChatKesehatanScreenState extends State<ChatKesehatanScreen> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  final _picker = ImagePicker();
  final List<PesanKunjungan> _pesan = [];
  final Map<String, Uint8List> _cacheFoto = {};
  Timer? _timer;
  bool _loading = true;
  bool _sending = false;
  bool _bisaKirim = false;
  String? _lawan;
  int? _fotoDokterId;
  String? _error;

  @override
  void initState() {
    super.initState();
    _lawan = widget.judul;
    _fotoDokterId = widget.fotoDokterId;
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
    final r = await widget.sumber.muat(setelah);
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
      if (r.data!.sayaRomo && r.data!.dokterId != null) _fotoDokterId = r.data!.dokterId;
      final baru = r.data!.pesan.where((p) => _pesan.every((x) => x.id != p.id)).toList();
      _pesan.addAll(baru);
      if (baru.isNotEmpty) WidgetsBinding.instance.addPostFrameCallback((_) => _keBawah());
    });
  }

  void _keBawah() {
    if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
  }

  Future<void> _kirim({String? foto}) async {
    final teks = _input.text.trim();
    if ((teks.isEmpty && foto == null) || _sending) return;
    HapticFeedback.lightImpact();
    setState(() => _sending = true);
    final r = await widget.sumber.kirim(foto != null ? '' : teks, foto);
    if (!mounted) return;
    setState(() => _sending = false);
    if (!r.ok) return KesUi.pesan(context, r.message, gagal: true);
    if (foto == null) _input.clear();
    _muat(diam: true);
  }

  Future<void> _akhiri() async {
    final ya = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('${widget.sumber.labelAkhiri}?'),
        content: const Text('Setelah diakhiri, chat hanya bisa dibaca. Romo bisa memulai konsultasi baru kapan saja.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Batal')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Ya, Akhiri')),
        ],
      ),
    );
    if (ya != true) return;
    final r = await widget.sumber.akhiri();
    if (!mounted) return;
    KesUi.pesan(context, r.message, gagal: !r.ok);
    _muat();
  }

  Future<void> _kirimFoto(ImageSource sumber) async {
    if (!_bisaKirim) return;
    try {
      final f = await _picker.pickImage(source: sumber, maxWidth: 800, maxHeight: 800, imageQuality: 65);
      if (f == null) return;
      final bytes = await f.readAsBytes();
      await _kirim(foto: 'data:image/jpeg;base64,${base64Encode(bytes)}');
    } catch (_) {
      if (mounted) KesUi.pesan(context, 'Foto gagal dikirim.', gagal: true);
    }
  }

  Uint8List? _bytes(String dataUrl) {
    return _cacheFoto.putIfAbsent(dataUrl, () {
      try {
        return base64Decode(dataUrl.substring(dataUrl.indexOf(',') + 1));
      } catch (_) {
        return Uint8List(0);
      }
    });
  }

  void _lihatFoto(Uint8List b) {
    Navigator.push(context, MaterialPageRoute(builder: (_) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(backgroundColor: Colors.black, foregroundColor: Colors.white, elevation: 0),
          body: Center(child: InteractiveViewer(child: Image.memory(b))),
        )));
  }

  String _jam(DateTime t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0.5,
        leading: IconButton(icon: const Icon(Icons.arrow_back_rounded, color: _gelap, size: 22), onPressed: () => Navigator.pop(context)),
        titleSpacing: 0,
        title: Row(children: [
          _fotoDokterId != null
              ? FotoDokter(dokterId: _fotoDokterId, ukuran: 36)
              : const CircleAvatar(radius: 18, backgroundColor: Color(0xFFDCFCE7), child: Icon(Icons.medical_services_rounded, color: Color(0xFF15803D), size: 18)),
          const SizedBox(width: 10),
          Expanded(child: Text(_lawan ?? 'Chat Kunjungan', style: const TextStyle(fontSize: 16.5, fontWeight: FontWeight.w700, color: _gelap), overflow: TextOverflow.ellipsis)),
        ]),
        actions: [
          IconButton(icon: const Icon(Icons.refresh_rounded, color: _biru), onPressed: () => _muat()),
          if (widget.sumber.labelAkhiri != null && _bisaKirim)
            PopupMenuButton<String>(
              icon: const Icon(Icons.more_vert_rounded, color: _gelap),
              onSelected: (_) => _akhiri(),
              itemBuilder: (_) => [PopupMenuItem(value: 'akhiri', child: Text(widget.sumber.labelAkhiri!))],
            ),
        ],
      ),
      body: Column(children: [
        // Banner tersemat (seperti chat pelayanan): kembali ke detail kunjungan
        InkWell(
          onTap: () => Navigator.pop(context),
          child: Container(
            width: double.infinity,
            margin: const EdgeInsets.fromLTRB(16, 10, 16, 6),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: const Color(0xFFEDF4FE), borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFD0E1FD))),
            child: Row(children: [
              const Icon(Icons.lock_outline_rounded, size: 18, color: _biru),
              const SizedBox(width: 8),
              Expanded(child: Text(widget.sumber.banner, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF1E293B)))),
              const Icon(Icons.chevron_right_rounded, size: 18, color: _biru),
            ]),
          ),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _error != null && _pesan.isEmpty
                  ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)))
                  : _pesan.isEmpty
                      ? Center(
                          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                            Icon(Icons.chat_bubble_outline_rounded, size: 48, color: Colors.grey.shade300),
                            const SizedBox(height: 12),
                            const Text('Belum ada pesan obrolan.\nKetik pesan di bawah untuk memulai diskusi.', textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: _abu)),
                          ]),
                        )
                      : ListView.builder(
                          controller: _scroll,
                          physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                          itemCount: _pesan.length,
                          itemBuilder: (_, i) => _gelembung(_pesan[i]),
                        ),
        ),
        _bisaKirim ? _kotakKirim() : _terkunci(),
      ]),
    );
  }

  Widget _gelembung(PesanKunjungan m) {
    final isMe = m.milikSaya;
    final foto = m.foto != null ? _bytes(m.foto!) : null;
    return RepaintBoundary(
      child: Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Align(
          alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
          child: Column(crossAxisAlignment: isMe ? CrossAxisAlignment.end : CrossAxisAlignment.start, children: [
            Container(
              constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(
                color: isMe ? _biru : Colors.white,
                borderRadius: BorderRadius.only(
                  topLeft: const Radius.circular(16), topRight: const Radius.circular(16),
                  bottomLeft: Radius.circular(isMe ? 16 : 4), bottomRight: Radius.circular(isMe ? 4 : 16),
                ),
                border: isMe ? null : Border.all(color: _biru, width: 1.5),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (!isMe && m.pengirim.isNotEmpty) ...[
                  Text(m.pengirim, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: _biru)),
                  const SizedBox(height: 4),
                ],
                if (foto != null && foto.isNotEmpty) ...[
                  GestureDetector(
                    onTap: () => _lihatFoto(foto),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: ConstrainedBox(constraints: const BoxConstraints(maxHeight: 220, minWidth: 160), child: Image.memory(foto, fit: BoxFit.cover, gaplessPlayback: true)),
                    ),
                  ),
                  if (m.pesan.isNotEmpty && m.pesan != 'Foto') const SizedBox(height: 6),
                ],
                if (m.pesan.isNotEmpty && !(foto != null && m.pesan == 'Foto'))
                  Text(m.pesan, style: TextStyle(fontSize: 14, height: 1.3, color: isMe ? Colors.white : _gelap)),
              ]),
            ),
            const SizedBox(height: 4),
            Row(mainAxisSize: MainAxisSize.min, children: [
              Text(_jam(m.waktu), style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
              if (isMe) ...[
                const SizedBox(width: 4),
                Icon(m.dibaca ? Icons.done_all_rounded : Icons.done_rounded, size: 14, color: m.dibaca ? const Color(0xFF3B82F6) : const Color(0xFF94A3B8)),
              ],
            ]),
          ]),
        ),
      ),
    );
  }

  Widget _kotakKirim() => Container(
        padding: EdgeInsets.fromLTRB(16, 10, 16, MediaQuery.of(context).padding.bottom + 10),
        decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: Color(0xFFF1F5F9)))),
        child: Row(children: [
          Expanded(
            child: Container(
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: _biru, width: 1.5)),
              child: Row(children: [
                Expanded(
                  child: TextField(
                    controller: _input,
                    maxLength: 2000,
                    minLines: 1,
                    maxLines: 4,
                    textCapitalization: TextCapitalization.sentences,
                    style: const TextStyle(fontSize: 14, color: _gelap),
                    decoration: const InputDecoration(
                      hintText: 'Ketik disini', counterText: '',
                      hintStyle: TextStyle(fontSize: 14, color: Color(0xFF94A3B8)),
                      border: InputBorder.none,
                      contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                    ),
                  ),
                ),
                IconButton(icon: const Icon(Icons.photo_library_outlined, color: _biru, size: 22), tooltip: 'Pilih dari Galeri', onPressed: _sending ? null : () => _kirimFoto(ImageSource.gallery)),
                IconButton(icon: const Icon(Icons.camera_alt_outlined, color: _biru, size: 22), tooltip: 'Ambil Foto Kamera', onPressed: _sending ? null : () => _kirimFoto(ImageSource.camera)),
              ]),
            ),
          ),
          const SizedBox(width: 8),
          GestureDetector(
            onTap: _sending ? null : () => _kirim(),
            child: Container(
              width: 44, height: 44,
              decoration: const BoxDecoration(color: _biru, shape: BoxShape.circle),
              child: _sending
                  ? const Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.send_rounded, color: Colors.white, size: 20),
            ),
          ),
        ]),
      );

  Widget _terkunci() => Container(
        padding: EdgeInsets.fromLTRB(16, 14, 16, MediaQuery.of(context).padding.bottom + 14),
        decoration: const BoxDecoration(color: Color(0xFFF8FAFC), border: Border(top: BorderSide(color: Color(0xFFE2E8F0)))),
        child: Row(children: [
          const Icon(Icons.lock_outline_rounded, color: _abu, size: 20),
          const SizedBox(width: 10),
          Expanded(child: Text(widget.sumber.teksTerkunci, style: TextStyle(fontSize: 13, color: Colors.grey.shade600, fontWeight: FontWeight.w500))),
        ]),
      );
}
