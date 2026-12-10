import '../../core/models/models.dart';

enum ChatTimeFilter { threeDays, sevenDays, thirtyDays, all }

enum ChatCategoryFilter { all, kedukaan, perminyakan }

extension ChatTimeFilterX on ChatTimeFilter {
  /// Batas umur pesan terakhir (hari); null = semua waktu.
  int? get maxDays => const {ChatTimeFilter.threeDays: 3, ChatTimeFilter.sevenDays: 7, ChatTimeFilter.thirtyDays: 30}[this];

  String get chipLabel => maxDays == null ? 'Semua' : '$maxDays Hari';

  String get modalLabel {
    if (maxDays == null) return 'Semua Waktu';
    return this == ChatTimeFilter.sevenDays ? '7 Hari Terakhir (Default)' : '$maxDays Hari Terakhir';
  }
}

/// Saring berdasarkan waktu pesan terakhir (chat yang belum punya pesan tetap tampil).
bool chatPassesTime(ChatGroupItem g, DateTime now, ChatTimeFilter time) {
  final maxDays = time.maxDays;
  if (maxDays == null) return true;
  final dt = g.lastMessageDateTime;
  if (dt == null) return true;
  return now.difference(dt) <= Duration(days: maxDays);
}
