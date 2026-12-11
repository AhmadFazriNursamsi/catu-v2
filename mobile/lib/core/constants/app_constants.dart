import 'package:flutter/material.dart';

class AppConstants {
  static const String appName = 'CATU Pelayanan';
  static const String appVersion = 'v2.9.100+243';
  
  // Canonical Environments: Only Publish (Server) and Local Development
  static const String publishApiUrl = 'https://catu.devoutsys.com/api';

  // URL backend dikirim lewat build (--dart-define=CATU_API_URL=...); tidak ada fallback ke IP internal.
  static const String apiBaseUrl = String.fromEnvironment(
    'CATU_API_URL',
    defaultValue: String.fromEnvironment('API_BASE_URL'),
  );

  // "Local" = URL backend yang dikonfigurasi saat build.
  static const String localApiUrl = apiBaseUrl;
  
  // Custom HSL Colors
  static const Color primaryBlue = Color(0xFF1E3A8A); // Deep Catholic Church Blue
  static const Color accentGold = Color(0xFFD97706);  // Sacred Gold Accent
  static const Color bgCanvas = Color(0xFFF8FAFC);   // Off-white Clean Canvas
  static const Color cardSurface = Colors.white;
  static const Color textDark = Color(0xFF0F172A);
  static const Color textMuted = Color(0xFF64748B);
}
