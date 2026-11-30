import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../features/news/public_news_screen.dart';
import 'auth_http.dart';
import 'notification_service.dart';

class AuthService {
  static const String _userKey = 'catu_current_user_profile';
  static const String _isLoggedInKey = 'catu_is_logged_in';
  static bool _expiring = false;

  /// Dipanggil saat server menolak token (401): bersihkan sesi lalu kembali ke layar publik.
  static Future<void> handleSessionExpired() async {
    if (_expiring || _currentUser == null) return;
    _expiring = true;
    final ctx = NotificationService.navigatorKey.currentContext;
    final messenger = ctx == null ? null : ScaffoldMessenger.maybeOf(ctx);
    try {
      await logout();
      NotificationService.navigatorKey.currentState?.pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const PublicNewsScreen()),
        (_) => false,
      );
      messenger?.showSnackBar(
        const SnackBar(content: Text('Sesi Anda telah berakhir. Silakan masuk kembali.')),
      );
    } finally {
      _expiring = false;
    }
  }

  static Map<String, dynamic>? _currentUser;
  static Map<String, dynamic>? get currentUser => _currentUser;
  static bool get isLoggedIn => _currentUser != null;

  /// Load session from SharedPreferences on app startup
  static Future<Map<String, dynamic>?> initSession() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_userKey);
      final loggedIn = prefs.getBool(_isLoggedInKey);
      if (raw != null && raw.isNotEmpty && loggedIn != false) {
        final decoded = jsonDecode(raw);
        if (decoded is Map<String, dynamic> &&
            (decoded.containsKey('id') ||
                decoded.containsKey('userId') ||
                decoded.containsKey('user_id') ||
                decoded.containsKey('fullName') ||
                decoded.containsKey('full_name'))) {
          _currentUser = decoded;
          await prefs.setBool(_isLoggedInKey, true);
          NotificationService.setCurrentUser(decoded);

          final uid = decoded['id'] ?? decoded['userId'] ?? decoded['user_id'];
          if (uid != null) {
            final int? intUid = int.tryParse(uid.toString());
            if (intUid != null) {
              NotificationService.registerUserDevice(intUid);
              NotificationService.startPolling(intUid);
            }
          }
          debugPrint('AuthService: Auto-login session restored for user: $uid');
          return decoded;
        }
      }
    } catch (e) {
      debugPrint('Error loading saved session: $e');
    }
    return null;
  }

  /// Save session after successful login
  static Future<void> saveSession(Map<String, dynamic> user) async {
    _currentUser = Map<String, dynamic>.from(user);
    await NotificationService.clearSystemNotifications(); // login baru: buang notifikasi akun sebelumnya di HP ini
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_userKey, jsonEncode(user));
      await prefs.setBool(_isLoggedInKey, true);
      NotificationService.setCurrentUser(user);
      final uid = user['id'] ?? user['userId'] ?? user['user_id'];
      if (uid != null) {
        final int? intUid = int.tryParse(uid.toString());
        if (intUid != null) {
          NotificationService.registerUserDevice(intUid);
          NotificationService.startPolling(intUid);
        }
      }
    } catch (e) {
      debugPrint('Error saving session: $e');
    }
  }

  /// Clear session when user explicitly logs out
  static Future<void> logout() async {
    try {
      if (_currentUser != null) {
        final uid = _currentUser!['id'] ?? _currentUser!['userId'] ?? _currentUser!['user_id'];
        if (uid != null) {
          final intUid = int.tryParse(uid.toString());
          if (intUid != null) {
            await NotificationService.unregisterUserDevice(intUid);
          }
        }
      }
    } catch (_) {}

    _currentUser = null;
    await AuthTokenStore.clear();
    NotificationService.stopPolling();
    NotificationService.currentUser = null;
    NotificationService.clearKnownNotifs();
    await NotificationService.clearAll();
    await NotificationService.clearSystemNotifications(); // notifikasi akun ini tidak tersisa di laci/angka merah

    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_userKey);
      await prefs.setBool(_isLoggedInKey, false);
    } catch (e) {
      debugPrint('Error clearing session: $e');
    }
  }
}
