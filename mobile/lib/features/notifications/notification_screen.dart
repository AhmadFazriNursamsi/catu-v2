import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/models/models.dart';
import '../../core/services/api_service.dart';
import '../../core/services/notification_service.dart';
import '../orders/order_detail_screen.dart';
import '../admin/approval_history_screen.dart';
import '../chat/chat_screen.dart';
import '../chat/chat_list_screen.dart';
import '../kesehatan/kesehatan_routes.dart';

class NotificationScreen extends StatefulWidget {
  final String role; // 'UMAT', 'ROMO_ORDO', 'ROMO_PAROKI', 'PENGURUS'
  final List<Order> orders;
  final Map<String, dynamic> user;
  final bool isRomo;
  final int? romoId;

  const NotificationScreen({
    super.key,
    required this.role,
    required this.orders,
    required this.user,
    this.isRomo = false,
    this.romoId,
  });

  @override
  State<NotificationScreen> createState() => _NotificationScreenState();
}

enum _TimeFilter { all, oneDay, oneWeek, oneMonth }

class _NotificationScreenState extends State<NotificationScreen> {
  List<NotificationItem> _allItems = [];
  _TimeFilter _filter = _TimeFilter.all;
  bool _isLoading = true;
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';
  Timer? _pollTimer;
  bool _isSilentRefreshing = false;

  int? get _userId {
    if (widget.romoId != null) return widget.romoId;
    final raw = widget.user['id'] ?? widget.user['userId'] ?? widget.user['user_id'];
    return raw != null ? int.tryParse(raw.toString()) : null;
  }

  int? get _parokiId {
    final raw = widget.user['parokiId'] ?? widget.user['paroki_id'];
    return raw != null ? int.tryParse(raw.toString()) : null;
  }

  int? get _kabupatenKotaId {
    final raw = widget.user['kabupatenKotaId'] ?? widget.user['kabupaten_kota_id'];
    return raw != null ? int.tryParse(raw.toString()) : null;
  }

  @override
  void initState() {
    super.initState();
    _loadNotifications();
    _startPolling();
  }

  void _startPolling() {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(const Duration(seconds: 12), (_) {
      _silentRefreshNotifications();
    });
  }

  Future<void> _silentRefreshNotifications() async {
    if (!mounted || _isSilentRefreshing || _isLoading) return;
    _isSilentRefreshing = true;
    try {
      final items = await NotificationService.getForRole(widget.role, userId: _userId, parokiId: _parokiId, kabupatenKotaId: _kabupatenKotaId);
      if (mounted) {
        bool hasChanges = items.length != _allItems.length;
        if (!hasChanges && items.isNotEmpty && _allItems.isNotEmpty) {
          if (items.first.id != _allItems.first.id || items.first.isRead != _allItems.first.isRead) hasChanges = true;
        }
        if (hasChanges) {
          setState(() { _allItems = items; });
          NotificationService.updateBadgeCount(items.where((n) => !n.isRead).length);
        }
      }
    } catch (_) {}
    _isSilentRefreshing = false;
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadNotifications() async {
    if (_allItems.isEmpty) setState(() => _isLoading = true);
    try {
      final items = await NotificationService.getForRole(widget.role, userId: _userId, parokiId: _parokiId, kabupatenKotaId: _kabupatenKotaId);
      if (mounted) {
        setState(() {
          if (items.isNotEmpty || _allItems.isEmpty) _allItems = items;
          _isLoading = false;
        });
        NotificationService.updateBadgeCount(items.where((n) => !n.isRead).length);
      }
    } catch (_) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  List<NotificationItem> get _filteredItems {
    final now = DateTime.now();
    var items = _allItems.where((n) {
      final diff = now.difference(n.createdAt);
      switch (_filter) {
        case _TimeFilter.oneDay:
          return diff.inHours <= 24;
        case _TimeFilter.oneWeek:
          return diff.inDays <= 7;
        case _TimeFilter.oneMonth:
          return diff.inDays <= 30;
        case _TimeFilter.all:
          return true;
      }
    }).toList();

    if (_searchQuery.isNotEmpty) {
      final q = _searchQuery.toLowerCase();
      items = items.where((n) {
        return n.title.toLowerCase().contains(q) || n.body.toLowerCase().contains(q);
      }).toList();
    }

    return items;
  }

  Future<void> _deleteItem(NotificationItem item) async {
    HapticFeedback.mediumImpact();
    setState(() {
      _allItems.removeWhere((n) => n.id == item.id);
    });
    await NotificationService.delete(item.id);
    NotificationService.updateBadgeCount(_allItems.where((n) => !n.isRead).length);
  }

  Future<void> _deleteAll() async {
    HapticFeedback.heavyImpact();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: const Text(
          'Hapus Semua Notifikasi?',
          style: TextStyle(
            fontWeight: FontWeight.w700,
            fontSize: 17,
            color: Color(0xFF0F172A),
          ),
        ),
        content: const Text(
          'Semua notifikasi akan dihapus secara permanen.',
          style: TextStyle(fontSize: 14, color: Color(0xFF64748B)),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Batal', style: TextStyle(color: Color(0xFF64748B))),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: TextButton.styleFrom(foregroundColor: const Color(0xFFDC2626)),
            child: const Text('Hapus Semua', style: TextStyle(fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await NotificationService.deleteAll(
        widget.role,
        userId: _userId,
        parokiId: _parokiId,
        kabupatenKotaId: _kabupatenKotaId,
      );
      if (mounted) {
        setState(() => _allItems.clear());
      }
      await NotificationService.updateBadgeCount(0);
    }
  }

  Future<void> _markAllRead() async {
    HapticFeedback.mediumImpact();
    await NotificationService.markAllRead(
      widget.role,
      userId: _userId,
      parokiId: _parokiId,
      kabupatenKotaId: _kabupatenKotaId,
    );
    if (mounted) {
      setState(() {
        for (var n in _allItems) {
          n.isRead = true;
        }
      });
      await NotificationService.updateBadgeCount(0);
    }
  }

  String get _filterLabel {
    switch (_filter) {
      case _TimeFilter.oneDay:
        return '1 Hari';
      case _TimeFilter.oneWeek:
        return '1 Minggu';
      case _TimeFilter.oneMonth:
        return '1 Bulan';
      case _TimeFilter.all:
        return 'Semua';
    }
  }

  Color _typeAccentColor(String type) {
    switch (type) {
      case 'NEW_REQUEST':
      case 'NEW_ORDER_MONITOR':
      case 'NEW_ORDER_KOORDINATOR':
      case 'NEW_ORDER_ROMO':
        return const Color(0xFF1E3A8A);
      case 'ROMO_ACCEPTED':
      case 'RESCHEDULE_ACCEPTED':
      case 'ORDER_CONFIRMED':
      case 'ORDER_DONE':
      case 'ACCOUNT_APPROVED':
        return const Color(0xFF059669);
      case 'ROMO_DECLINED':
      case 'RESCHEDULE_REJECTED':
      case 'ACCOUNT_REJECTED':
        return const Color(0xFFDC2626);
      case 'STATUS_UPDATE':
      case 'RESCHEDULE_PROPOSED':
      case 'ORDER_STATUS_CHANGED':
        return const Color(0xFFD97706);
      case 'ROMO_HANDOVER':
        return const Color(0xFF0284C7);
      case 'CHAT_MESSAGE':
        return const Color(0xFF25D366);
      case 'HEALTH_CHAT_MESSAGE':
      case 'HEALTH_CONSULT_MESSAGE':
      case 'HEALTH_CONSULT_NEW':
        return const Color(0xFF25D366);
      case 'HEALTH_VISIT_REQUEST':
      case 'HEALTH_VISIT_ACCEPTED':
      case 'HEALTH_VISIT_DONE':
      case 'HEALTH_CONSULT_MONITOR':
      case 'HEALTH_CONSULT_CLOSED':
      case 'DOCTOR_APPROVED':
        return const Color(0xFF059669);
      case 'HEALTH_VISIT_FAILED':
      case 'HEALTH_VISIT_CANCELLED':
      case 'DOCTOR_REJECTED':
        return const Color(0xFFDC2626);
      default:
        return const Color(0xFF1E3A8A);
    }
  }

  IconData _typeIcon(String type, String? category) {
    if (type == 'CHAT_MESSAGE') return Icons.chat_rounded;
    if (type == 'HEALTH_CHAT_MESSAGE' || type == 'HEALTH_CONSULT_MESSAGE' || type == 'HEALTH_CONSULT_NEW') return Icons.chat_rounded;
    if (type.startsWith('HEALTH_CONSULT')) return Icons.health_and_safety_rounded;
    if (type.startsWith('HEALTH_')) return Icons.medical_services_rounded;
    if (type.startsWith('DOCTOR_')) return Icons.health_and_safety_rounded;
    if (type == 'ACCOUNT_APPROVED') return Icons.verified_user_rounded;
    if (type == 'ACCOUNT_REJECTED') return Icons.gpp_bad_rounded;
    if (type == 'NEW_REQUEST' || type == 'NEW_ORDER_MONITOR' || type == 'NEW_ORDER_KOORDINATOR' || type == 'NEW_ORDER_ROMO') {
      final isKedukaan = (category ?? '').toLowerCase().contains('kedukaan');
      return isKedukaan ? Icons.church_rounded : Icons.water_drop_rounded;
    }
    if (type == 'ROMO_ACCEPTED' || type == 'RESCHEDULE_ACCEPTED' || type == 'ORDER_CONFIRMED' || type == 'ORDER_DONE') return Icons.check_circle_rounded;
    if (type == 'ROMO_DECLINED' || type == 'RESCHEDULE_REJECTED') return Icons.cancel_rounded;
    if (type == 'ROMO_HANDOVER') return Icons.swap_horiz_rounded;
    if (type == 'RESCHEDULE_PROPOSED') return Icons.access_time_filled_rounded;
    return Icons.notifications_rounded;
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _filteredItems;
    final unread = _allItems.where((n) => !n.isRead).length;

    return Scaffold(
      backgroundColor: const Color(0xFFF1F5F9),
      body: SafeArea(
        child: Column(
          children: [
            // ── Header ──
            _buildHeader(unread),
            // ── Search Bar ──
            _buildSearchBar(),
            // ── Filter Row ──
            _buildFilterRow(),
            // ── List ──
            Expanded(
              child: _isLoading
                  ? const Center(
                      child: CircularProgressIndicator(
                        color: Color(0xFF1E3A8A),
                      ),
                    )
                  : filtered.isEmpty
                      ? _buildEmptyState()
                      : RefreshIndicator(
                          onRefresh: _loadNotifications,
                          color: const Color(0xFF1E3A8A),
                          child: ListView.builder(
                            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                            itemCount: filtered.length,
                            itemBuilder: (context, index) {
                              return _buildNotificationCard(filtered[index]);
                            },
                          ),
                        ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeader(int unread) {
    return Container(
      padding: const EdgeInsets.fromLTRB(6, 12, 16, 12),
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(
          bottom: BorderSide(color: Color(0xFFE2E8F0), width: 1),
        ),
      ),
      child: Row(
        children: [
          // Back
          IconButton(
            icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 20),
            color: const Color(0xFF1E3A8A),
            onPressed: () => Navigator.pop(context),
          ),
          // Title
          Expanded(
            child: Row(
              children: [
                const Flexible(
                  child: Text(
                    'Pemberitahuan',
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF0F172A),
                      letterSpacing: -0.5,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                if (unread > 0) ...[
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: const Color(0xFF1E3A8A),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      '$unread baru',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: Colors.white,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          // Mark All Read
          if (unread > 0)
            IconButton(
              icon: const Icon(Icons.done_all_rounded, size: 22),
              color: const Color(0xFF1E3A8A),
              tooltip: 'Tandai semua dibaca',
              onPressed: _markAllRead,
            ),
          // Delete All
          if (_allItems.isNotEmpty)
            IconButton(
              icon: const Icon(Icons.delete_sweep_rounded, size: 22),
              color: const Color(0xFFDC2626),
              tooltip: 'Hapus semua',
              onPressed: _deleteAll,
            ),
        ],
      ),
    );
  }

  Widget _buildSearchBar() {
    return Container(
      color: Colors.white,
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: TextField(
        controller: _searchController,
        onChanged: (v) => setState(() => _searchQuery = v),
        style: const TextStyle(fontSize: 14, color: Color(0xFF0F172A)),
        decoration: InputDecoration(
          hintText: 'Cari notifikasi...',
          hintStyle: TextStyle(color: Colors.grey.shade400, fontSize: 14),
          prefixIcon: const Icon(Icons.search_rounded, color: Color(0xFF94A3B8), size: 20),
          suffixIcon: _searchQuery.isNotEmpty
              ? IconButton(
                  icon: const Icon(Icons.close_rounded, size: 18, color: Color(0xFF94A3B8)),
                  onPressed: () {
                    _searchController.clear();
                    setState(() => _searchQuery = '');
                  },
                )
              : null,
          filled: true,
          fillColor: const Color(0xFFF8FAFC),
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: const BorderSide(color: Color(0xFF1E3A8A), width: 1.5),
          ),
        ),
      ),
    );
  }

  Widget _buildFilterRow() {
    return Container(
      color: Colors.white,
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
      child: Row(
        children: [
          // Filter Dropdown
          GestureDetector(
            onTap: _showFilterSheet,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              decoration: BoxDecoration(
                border: Border.all(color: const Color(0xFF1E3A8A), width: 1.5),
                borderRadius: BorderRadius.circular(10),
                color: const Color(0xFFF0F4FF),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.tune_rounded, size: 14, color: Color(0xFF1E3A8A)),
                  const SizedBox(width: 6),
                  Text(
                    _filterLabel,
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFF1E3A8A),
                    ),
                  ),
                  const SizedBox(width: 4),
                  const Icon(Icons.keyboard_arrow_down_rounded, size: 16, color: Color(0xFF1E3A8A)),
                ],
              ),
            ),
          ),
          const Spacer(),
          // Count label
          Text(
            '${_filteredItems.length} notifikasi',
            style: const TextStyle(
              fontSize: 12,
              color: Color(0xFF94A3B8),
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }

  void _showFilterSheet() {
    HapticFeedback.selectionClick();
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 40,
                height: 4,
                margin: const EdgeInsets.only(bottom: 20, left: 0),
                decoration: BoxDecoration(
                  color: Colors.grey.shade300,
                  borderRadius: BorderRadius.circular(2),
                ),
                child: const SizedBox(),
              ),
              const Text(
                'Filter Waktu',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
              ),
              const SizedBox(height: 16),
              ...[
                (_TimeFilter.all, 'Semua Waktu', Icons.all_inclusive_rounded),
                (_TimeFilter.oneDay, '1 Hari Terakhir', Icons.today_rounded),
                (_TimeFilter.oneWeek, '1 Minggu Terakhir', Icons.date_range_rounded),
                (_TimeFilter.oneMonth, '1 Bulan Terakhir', Icons.calendar_month_rounded),
              ].map(
                (e) => ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      color: _filter == e.$1
                          ? const Color(0xFF1E3A8A).withValues(alpha: 0.1)
                          : const Color(0xFFF1F5F9),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(e.$3,
                        size: 18,
                        color: _filter == e.$1 ? const Color(0xFF1E3A8A) : const Color(0xFF94A3B8)),
                  ),
                  title: Text(
                    e.$2,
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: _filter == e.$1 ? FontWeight.w700 : FontWeight.w500,
                      color: _filter == e.$1 ? const Color(0xFF1E3A8A) : const Color(0xFF0F172A),
                    ),
                  ),
                  trailing: _filter == e.$1
                      ? const Icon(Icons.check_circle_rounded, color: Color(0xFF1E3A8A), size: 20)
                      : null,
                  onTap: () {
                    setState(() => _filter = e.$1);
                    Navigator.pop(ctx);
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildNotificationCard(NotificationItem item) {
    final accent = _typeAccentColor(item.type);
    final icon = _typeIcon(item.type, item.categoryName);

    return Dismissible(
      key: ValueKey(item.id),
      direction: DismissDirection.endToStart,
      background: Container(
        margin: const EdgeInsets.only(bottom: 10),
        decoration: BoxDecoration(
          color: const Color(0xFFDC2626),
          borderRadius: BorderRadius.circular(16),
        ),
        alignment: Alignment.centerRight,
        padding: const EdgeInsets.only(right: 20),
        child: const Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.delete_rounded, color: Colors.white, size: 24),
            SizedBox(height: 2),
            Text(
              'Hapus',
              style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700),
            ),
          ],
        ),
      ),
      onDismissed: (_) => _deleteItem(item),
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        decoration: BoxDecoration(
          color: item.isRead ? Colors.white : const Color(0xFFEEF2FF),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: item.isRead ? const Color(0xFFE2E8F0) : const Color(0xFFBFCBF4),
            width: 1,
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.04),
              blurRadius: 8,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: () async {
              HapticFeedback.selectionClick();
              await NotificationService.markRead(item.id);
              if (!mounted) return;
              setState(() => item.isRead = true);
              final remaining = _allItems.where((n) => !n.isRead).length;
              NotificationService.updateBadgeCount(remaining);
              if (await bukaPemberitahuanKesehatan(Navigator.of(context), item.type, item.healthVisitId, widget.user, healthConsultationId: item.healthConsultationId)) return;
              if (!mounted) return;
              // 0. Check if chat message notification
              if (item.type == 'CHAT_MESSAGE') {
                int? orderId;
                if (item.orderId != null && item.orderId!.trim().isNotEmpty) {
                  orderId = int.tryParse(item.orderId!.trim());
                }
                final uName = widget.user['fullName'] ?? widget.user['full_name'] ?? 'User';
                final isRomo = widget.role.toUpperCase().contains('ROMO');
                if (orderId != null && orderId > 0) {
                  try {
                    final gId = item.groupId ?? await ApiService.getChatGroupIdForOrder(orderId);
                    if (mounted) {
                      await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => ChatScreen(
                            groupId: gId,
                            orderNumber: item.orderNumber ?? 'ORD-$orderId',
                            userName: uName,
                            userId: _userId,
                            isRomo: isRomo,
                          ),
                        ),
                      );
                    }
                  } catch (_) {
                    if (mounted) {
                      await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => ChatListScreen(
                            user: widget.user,
                            orders: widget.orders,
                          ),
                        ),
                      );
                    }
                  }
                } else {
                  if (mounted) {
                    await Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => ChatListScreen(
                          user: widget.user,
                          orders: widget.orders,
                        ),
                      ),
                    );
                  }
                }
                return;
              }
              // 0. Account Approval / Rejection Result Notification -> ONLY show Alert Dialog, DO NOT redirect!
              final isAccountResult = const {'ACCOUNT_APPROVED', 'ACCOUNT_REJECTED', 'REGION_TRANSFER_APPROVED', 'REGION_TRANSFER_REJECTED'}.contains(item.type);

              if (isAccountResult) {
                final isApproved = item.type.endsWith('_APPROVED');
                await showDialog(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                    title: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: isApproved ? const Color(0xFFDCFCE7) : const Color(0xFFFEE2E2),
                            shape: BoxShape.circle,
                          ),
                          child: Icon(
                            isApproved ? Icons.verified_user_rounded : Icons.gpp_bad_rounded,
                            color: isApproved ? const Color(0xFF059669) : const Color(0xFFDC2626),
                            size: 24,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Text(
                            item.type.startsWith('REGION_TRANSFER') ? 'Pindah Lingkungan' : (isApproved ? 'Akun Telah Disetujui' : 'Status Pendaftaran Akun'),
                            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                          ),
                        ),
                      ],
                    ),
                    content: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.title,
                          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          item.body,
                          style: const TextStyle(fontSize: 13, color: Color(0xFF475569), height: 1.4),
                        ),
                      ],
                    ),
                    actions: [
                      TextButton(
                        onPressed: () => Navigator.pop(ctx),
                        child: const Text('Tutup', style: TextStyle(fontWeight: FontWeight.bold)),
                      ),
                    ],
                  ),
                );
                return;
              }

              // 1. Incoming Registration waiting for approver review (Ketua Romo / Pengurus)
              final isApprovalNotification = const {'USER_APPROVAL', 'REGISTRATION_RESUBMITTED', 'REGION_TRANSFER_REQUEST'}.contains(item.type) ||
                  (item.orderId == null &&
                      item.title.toLowerCase().contains('pendaftaran') &&
                      item.title.toLowerCase().contains('baru'));

              if (isApprovalNotification) {
                await Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => ApprovalHistoryScreen(user: widget.user, startOnPending: true),
                  ),
                );
                return;
              }

              // 2. Order service notification routing
              int? orderId;
              if (item.orderId != null && item.orderId!.trim().isNotEmpty) {
                orderId = int.tryParse(item.orderId!.trim());
              }

              // Fallback: search widget.orders if orderId is missing or unparsed
              if (orderId == null) {
                for (final o in widget.orders) {
                  if (item.itemTitle != null && item.itemTitle!.isNotEmpty) {
                    if (o.items.any((i) => i.itemName.toLowerCase() == item.itemTitle!.toLowerCase())) {
                      orderId = o.id;
                      break;
                    }
                  }
                  if (item.categoryName != null && o.categoryName.toLowerCase() == item.categoryName!.toLowerCase()) {
                    orderId = o.id;
                    break;
                  }
                }
                // If still null and there are orders, pick the first available order
                if (orderId == null && widget.orders.isNotEmpty) {
                  orderId = widget.orders.first.id;
                }
              }

              if (orderId == null) {
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: const Text('Detail pelayanan tidak ditemukan.'),
                      backgroundColor: Colors.amber.shade800,
                      behavior: SnackBarBehavior.floating,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      margin: const EdgeInsets.all(16),
                    ),
                  );
                }
                return;
              }

              // Show loading dialog while fetching fresh order data
              showDialog(
                context: context,
                barrierDismissible: false,
                builder: (_) => const Center(
                  child: CircularProgressIndicator(color: Color(0xFF1E3A8A)),
                ),
              );

              Order? order;
              try {
                order = await ApiService.getOrderById(orderId);
              } catch (_) {}

              // Dismiss loading dialog safely
              if (mounted) Navigator.of(context).pop();

              // Fallback to local widget.orders list if backend lookup returned null
              if (order == null) {
                for (final o in widget.orders) {
                  if (o.id == orderId) {
                    order = o;
                    break;
                  }
                }
              }

              if (order == null) {
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: const Text('Detail pelayanan tidak ditemukan di server.'),
                      backgroundColor: Colors.red.shade700,
                      behavior: SnackBarBehavior.floating,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      margin: const EdgeInsets.all(16),
                    ),
                  );
                }
                return;
              }

              if (mounted) {
                final userName = widget.user['fullName'] ?? widget.user['full_name'] ?? (widget.isRomo ? 'Romo' : 'Pengguna');
                await Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => OrderDetailScreen(
                      order: order!,
                      userName: userName,
                      userId: _userId,
                      selectedItemTitle: item.itemTitle, selectedItemId: item.itemId,
                      isRomo: widget.isRomo,
                      romoId: widget.romoId,
                    ),
                  ),
                );
              }
            },
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Icon Avatar
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: accent.withValues(alpha: 0.1),
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: accent.withValues(alpha: 0.2),
                        width: 1.5,
                      ),
                    ),
                    child: Icon(icon, color: accent, size: 20),
                  ),
                  const SizedBox(width: 10),

                  // Content
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Title row
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                item.title,
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: item.isRead ? FontWeight.w600 : FontWeight.w800,
                                  color: const Color(0xFF0F172A),
                                  letterSpacing: -0.1,
                                ),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            if (!item.isRead) ...[
                              const SizedBox(width: 6),
                              Container(
                                width: 7,
                                height: 7,
                                decoration: BoxDecoration(
                                  color: accent,
                                  shape: BoxShape.circle,
                                ),
                              ),
                            ],
                          ],
                        ),
                        const SizedBox(height: 4),

                        // Body
                        Text(
                          item.body,
                          style: const TextStyle(
                            fontSize: 12.5,
                            color: Color(0xFF475569),
                            height: 1.35,
                            fontWeight: FontWeight.w400,
                          ),
                          softWrap: true,
                        ),
                        const SizedBox(height: 8),

                        // Footer: category chip + time
                        Row(
                          children: [
                            if (item.categoryName != null) ...[
                              Flexible(
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: accent.withValues(alpha: 0.08),
                                    borderRadius: BorderRadius.circular(5),
                                  ),
                                  child: Text(
                                    item.categoryName!.toLowerCase().contains('kedukaan')
                                        ? '✝ ${item.itemTitle ?? 'Misa Kedukaan'}'
                                        : '🕯️ Sakramen Perminyakan',
                                    style: TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w700,
                                      color: accent,
                                    ),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 6),
                            ],
                            Text(
                              item.timeAgo,
                              style: TextStyle(
                                fontSize: 10.5,
                                color: accent,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),

                  // Right-side Checkbox (Matching Reference Design)
                  Container(
                    width: 20,
                    height: 20,
                    margin: const EdgeInsets.only(left: 8, top: 2),
                    decoration: BoxDecoration(
                      color: item.isRead ? Colors.transparent : Colors.white,
                      borderRadius: BorderRadius.circular(4),
                      border: Border.all(
                        color: item.isRead ? const Color(0xFFCBD5E1) : const Color(0xFF1E3A8A),
                        width: 1.5,
                      ),
                    ),
                    child: item.isRead
                        ? const Icon(Icons.check_rounded, size: 14, color: Color(0xFF64748B))
                        : null,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(40),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 80,
              height: 80,
              decoration: BoxDecoration(
                color: const Color(0xFFEEF2FF),
                shape: BoxShape.circle,
                border: Border.all(color: const Color(0xFFBFCBF4), width: 1.5),
              ),
              child: const Icon(
                Icons.notifications_off_rounded,
                size: 36,
                color: Color(0xFF93A5D1),
              ),
            ),
            const SizedBox(height: 20),
            const Text(
              'Belum ada notifikasi',
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w700,
                color: Color(0xFF0F172A),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              _filter != _TimeFilter.all
                  ? 'Tidak ada notifikasi dalam periode $_filterLabel.\nCoba ubah filter waktu.'
                  : 'Semua aktivitas pelayanan\nakan muncul di sini.',
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 13,
                color: Color(0xFF94A3B8),
                height: 1.5,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
