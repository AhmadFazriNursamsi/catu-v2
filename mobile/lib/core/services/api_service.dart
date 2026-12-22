import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'auth_http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../constants/app_constants.dart';
import '../models/models.dart';

class ApiService {
  static String? _customBaseUrl;
  static String _activeBaseUrl = _normalizeBaseUrl(AppConstants.apiBaseUrl);

  static String _normalizeBaseUrl(String url) {
    return url.trim().replaceAll(RegExp(r'/+$'), '');
  }

  static Future<void> loadCustomBaseUrl() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString('catu_custom_api_base_url');
      if (saved != null && saved.isNotEmpty) {
        final clean = _normalizeBaseUrl(saved);
        final ping = await http.get(Uri.parse('$clean/health')).timeout(const Duration(milliseconds: 1200)).catchError((_) => http.Response('', 500));
        if (ping.statusCode == 200) { _customBaseUrl = clean; _activeBaseUrl = clean; return; }
        await prefs.remove('catu_custom_api_base_url');
      }
    } catch (_) {}
    for (final host in _candidateBaseUrls) {
      final res = await http.get(Uri.parse('$host/health')).timeout(const Duration(milliseconds: 1000)).catchError((_) => http.Response('', 500));
      if (res.statusCode == 200) { _activeBaseUrl = host; break; }
    }
  }

  static Future<void> setCustomBaseUrl(String newUrl) async {
    String cleanUrl = _normalizeBaseUrl(newUrl);
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = 'http://$cleanUrl';
    }
    _customBaseUrl = cleanUrl;
    _activeBaseUrl = cleanUrl;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('catu_custom_api_base_url', cleanUrl);
    } catch (_) {}
  }

  static String get baseUrl {
    final configuredBaseUrl = _normalizeBaseUrl(_customBaseUrl ?? AppConstants.apiBaseUrl);
    if (configuredBaseUrl.isNotEmpty) {
      return configuredBaseUrl;
    }
    if (kIsWeb && Uri.base.origin.isNotEmpty && Uri.base.origin != 'null') {
      return Uri.base.origin;
    }
    return _activeBaseUrl;
  }

  static List<String> get _candidateBaseUrls {
    final List<String> candidates = [];
    final configuredBaseUrl = _normalizeBaseUrl(_customBaseUrl ?? AppConstants.apiBaseUrl);
    if (configuredBaseUrl.isNotEmpty) {
      candidates.add(configuredBaseUrl);
    }
    if (kIsWeb && Uri.base.origin.isNotEmpty && Uri.base.origin != 'null') {
      candidates.add(Uri.base.origin);
    }
    return candidates.toSet().toList();
  }

  // 1. Auth Login
  static Future<Map<String, dynamic>> login(String phoneNumber, String password) async {
    for (final hostUrl in _candidateBaseUrls) {
      try {
        final response = await http.post(
          Uri.parse('$hostUrl/auth/login'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'phoneNumber': phoneNumber,
            'password': password,
          }),
          // Jawaban login memuat profil (termasuk foto profil yang bisa ±0,5 MB): beri waktu cukup di jaringan lambat.
        ).timeout(const Duration(seconds: 15));
        if (response.statusCode == 200 || response.statusCode == 201) {
          _activeBaseUrl = hostUrl;
          return jsonDecode(response.body);
        } else {
          final errBody = jsonDecode(response.body);
          return {'statusCode': response.statusCode, 'message': errBody['message'] ?? 'Nomor HP atau Password salah'};
        }
      } catch (_) {
        // Try next candidate URL
      }
    }
    return {'statusCode': 500, 'message': 'Koneksi ke backend ($baseUrl) gagal. Pastikan HP dan komputer terhubung ke jaringan Wi-Fi yang sama.'};
  }

  // 1a. Forgot Password: Request OTP
  static Future<Map<String, dynamic>> requestForgotPasswordOtp(String phoneNumber) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/forgot-password/request-otp'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'phoneNumber': phoneNumber}),
      ).timeout(const Duration(seconds: 10));

      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal menghubungi server: $e'};
    }
  }

  // 1a-2. Forgot Password: Verify OTP
  static Future<Map<String, dynamic>> verifyForgotPasswordOtp(String phoneNumber, String otpCode) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/forgot-password/verify-otp'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'phoneNumber': phoneNumber,
          'otpCode': otpCode,
        }),
      ).timeout(const Duration(seconds: 10));

      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal menghubungi server: $e'};
    }
  }

  // 1a-3. Forgot Password: Reset Password
  static Future<Map<String, dynamic>> resetPassword({
    required String phoneNumber,
    required String otpCode,
    required String newPassword,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/forgot-password/reset'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'phoneNumber': phoneNumber,
          'otpCode': otpCode,
          'newPassword': newPassword,
        }),
      ).timeout(const Duration(seconds: 10));

      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal menghubungi server: $e'};
    }
  }

  // ── Pengurus Lingkungan Approval API Methods ──

  static Future<List<Map<String, dynamic>>> getPengurusPendingUmat({
    int? lingkunganId,
    int? keuskupanId,
    int? pengurusUserId,
  }) async {
    try {
      final queryParams = <String, String>{};
      if (lingkunganId != null) queryParams['lingkunganId'] = lingkunganId.toString();
      if (keuskupanId != null) queryParams['keuskupanId'] = keuskupanId.toString();
      if (pengurusUserId != null) queryParams['pengurusUserId'] = pengurusUserId.toString();

      final uri = Uri.parse('$baseUrl/auth/pengurus/pending-umat').replace(queryParameters: queryParams.isNotEmpty ? queryParams : null);
      final response = await http.get(uri).timeout(const Duration(seconds: 10));
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data is List) {
          return List<Map<String, dynamic>>.from(data);
        }
      }
    } catch (e) {
      debugPrint('Error getPengurusPendingUmat: $e');
    }
    return [];
  }

  static Future<Map<String, dynamic>> processPengurusApproval({
    required int targetUserId,
    required int approverUserId,
    required String action, // 'APPROVE' or 'REJECT'
    String? rejectionReason,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/pengurus/process-approval'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'targetUserId': targetUserId,
          'approverUserId': approverUserId,
          'action': action,
          'rejectionReason': rejectionReason,
        }),
      ).timeout(const Duration(seconds: 10));

      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal memproses persetujuan: $e'};
    }
  }

  // ── Admin Dashboard API Methods ──

  static Future<Map<String, dynamic>> getAdminAnalytics() async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/auth/admin/analytics')).timeout(const Duration(seconds: 10));
      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      }
    } catch (e) {
      debugPrint('Error getAdminAnalytics: $e');
    }
    return {'statusCode': 500, 'orders': {}, 'users': {}, 'categories': []};
  }

  static Future<List<Map<String, dynamic>>> getAdminUsers({String? role, String? status, String? search}) async {
    try {
      final queryParams = <String, String>{};
      if (role != null && role.isNotEmpty) queryParams['role'] = role;
      if (status != null && status.isNotEmpty) queryParams['status'] = status;
      if (search != null && search.isNotEmpty) queryParams['search'] = search;

      final uri = Uri.parse('$baseUrl/auth/admin/users').replace(queryParameters: queryParams.isNotEmpty ? queryParams : null);
      final response = await http.get(uri).timeout(const Duration(seconds: 10));
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data['users'] is List) {
          return List<Map<String, dynamic>>.from(data['users']);
        }
      }
    } catch (e) {
      debugPrint('Error getAdminUsers: $e');
    }
    return [];
  }

  static Future<Map<String, dynamic>> updateAdminUserStatus(int userId, String status, {bool? isJabatanActive}) async {
    try {
      final body = <String, dynamic>{'status': status};
      if (isJabatanActive != null) body['isJabatanActive'] = isJabatanActive;

      final response = await http.put(
        Uri.parse('$baseUrl/auth/admin/users/$userId/status'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 10));

      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal update status: $e'};
    }
  }

  static Future<Map<String, dynamic>> updateAdminUserRole(int userId, String roleCode) async {
    try {
      final response = await http.put(
        Uri.parse('$baseUrl/auth/admin/users/$userId/role'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'roleCode': roleCode}),
      ).timeout(const Duration(seconds: 10));

      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal update role: $e'};
    }
  }

  static Future<Map<String, dynamic>> approveRegistration({
    required int targetUserId,
    required String action,
    String? rejectionReason,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/approve-registration'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'targetUserId': targetUserId,
          'action': action,
          if (rejectionReason != null) 'rejectionReason': rejectionReason,
        }),
      ).timeout(const Duration(seconds: 10));

      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal memproses persetujuan: $e'};
    }
  }

  static Future<Map<String, dynamic>> updateAdminOrderStatus(int orderId, String status) async {
    try {
      final response = await http.put(
        Uri.parse('$baseUrl/auth/admin/orders/$orderId/status'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'status': status}),
      ).timeout(const Duration(seconds: 10));

      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal update status order: $e'};
    }
  }

  static Future<Map<String, dynamic>> runUnitTests() async {
    try {
      final response = await http.post(Uri.parse('$baseUrl/test-runner/run-unit-tests')).timeout(const Duration(seconds: 15));
      if (response.statusCode == 200 || response.statusCode == 201) {
        return jsonDecode(response.body);
      }
    } catch (e) {
      debugPrint('Error runUnitTests: $e');
    }
    return {'statusCode': 500, 'message': 'Gagal menjalankan unit tests'};
  }

  // 1b. Auth Register
  static Future<Map<String, dynamic>> register({
    required String fullName,
    required String phoneNumber,
    required String password,
    required String roleCode,
    String? email,
    String? birthDate, String? gender,
    String? address,
    int? keuskupanId,
    int? parokiId,
    int? wilayahId,
    int? lingkunganId,
    int? kabupatenKotaId,
    int? ordoId,
    String? pengurusPosition,
    String? romoPosition,
    int? jabatanStartYear,
    int? jabatanEndYear,
    String? jabatanStartDate,
    String? jabatanEndDate,
    bool? isJabatanActive,
  }) async {
    try {
      final Map<String, dynamic> payload = {
        'fullName': fullName,
        'phoneNumber': phoneNumber,
        'password': password,
        'roleCode': roleCode,
      };

      if (email != null && email.isNotEmpty) payload['email'] = email;
      if (birthDate != null && birthDate.isNotEmpty) payload['birthDate'] = birthDate;
      if (gender != null) payload['gender'] = gender;
      if (address != null && address.isNotEmpty) payload['address'] = address;
      if (keuskupanId != null) payload['keuskupanId'] = keuskupanId;
      if (parokiId != null) payload['parokiId'] = parokiId;
      if (wilayahId != null) payload['wilayahId'] = wilayahId;
      if (lingkunganId != null) payload['lingkunganId'] = lingkunganId;
      if (kabupatenKotaId != null) payload['kabupatenKotaId'] = kabupatenKotaId;
      if (ordoId != null) payload['ordoId'] = ordoId;

      if (pengurusPosition != null && pengurusPosition.isNotEmpty) {
        payload['pengurusPosition'] = pengurusPosition;
      }
      if (romoPosition != null && romoPosition.isNotEmpty) {
        payload['romoPosition'] = romoPosition;
      }
      if (jabatanStartYear != null) {
        payload['jabatanStartYear'] = jabatanStartYear;
      }
      if (jabatanEndYear != null) {
        payload['jabatanEndYear'] = jabatanEndYear;
      }
      if (jabatanStartDate != null && jabatanStartDate.isNotEmpty) {
        payload['jabatanStartDate'] = jabatanStartDate;
      }
      if (jabatanEndDate != null && jabatanEndDate.isNotEmpty) {
        payload['jabatanEndDate'] = jabatanEndDate;
      }
      if (isJabatanActive != null) {
        payload['isJabatanActive'] = isJabatanActive;
      }

      final response = await http.post(
        Uri.parse('$baseUrl/auth/register'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Koneksi ke backend NestJS gagal'};
    }
  }

  // 1c. Fetch Roles Dynamically from Backend DB
  static Future<List<Map<String, String>>> getRoles() async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/auth/roles'));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return data.map((item) => {
          'code': item['code'].toString(),
          'label': item['name'].toString(),
          'category': (item['category'] ?? 'Umat').toString(),
        }).toList();
      }
    } catch (e) {
      debugPrint('Error getRoles: $e');
    }
    return [];
  }

  // 1d. Dynamic DB Master Data methods
  static Future<List<Map<String, dynamic>>> getKeuskupan() => getKeuskupanList();
  static Future<List<Map<String, dynamic>>> getParoki({int? keuskupanId}) => getParokiList(keuskupanId: keuskupanId);
  static Future<List<Map<String, dynamic>>> getWilayah({int? parokiId}) => getWilayahList(parokiId: parokiId);
  static Future<List<Map<String, dynamic>>> getLingkungan({int? wilayahId}) => getLingkunganList(wilayahId: wilayahId);
  static Future<List<Map<String, dynamic>>> getOrdo() => getOrdoList();
  static Future<List<Map<String, dynamic>>> getProvinsi() => getProvinsiList();
  static Future<List<Map<String, dynamic>>> getKabupatenKota({int? provinsiId}) => getKabupatenKotaList(provinsiId: provinsiId);

  static List<Map<String, dynamic>> _sortByName(List<Map<String, dynamic>> list) {
    list.sort((a, b) {
      final nameA = (a['name'] ?? a['label'] ?? '').toString().toLowerCase();
      final nameB = (b['name'] ?? b['label'] ?? '').toString().toLowerCase();
      return nameA.compareTo(nameB);
    });
    return list;
  }

  static Future<List<Map<String, dynamic>>> getProvinsiList() async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/auth/provinsi'));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return _sortByName(List<Map<String, dynamic>>.from(data));
      }
    } catch (e) {
      debugPrint('Error getProvinsiList: $e');
    }
    return [];
  }

  static Future<List<Map<String, dynamic>>> getKabupatenKotaList({int? provinsiId}) async {
    try {
      final url = provinsiId != null ? '$baseUrl/auth/kabupaten-kota?provinsiId=$provinsiId' : '$baseUrl/auth/kabupaten-kota';
      final response = await http.get(Uri.parse(url));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return _sortByName(List<Map<String, dynamic>>.from(data));
      }
    } catch (e) {
      debugPrint('Error getKabupatenKotaList: $e');
    }
    return [];
  }

  static Future<List<Map<String, dynamic>>> getKeuskupanList() async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/auth/keuskupan'));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return _sortByName(List<Map<String, dynamic>>.from(data));
      }
    } catch (e) {
      debugPrint('Error getKeuskupanList: $e');
    }
    return [];
  }

  static Future<List<Map<String, dynamic>>> getServiceCategories() async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/master/service-categories'));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return _sortByName(List<Map<String, dynamic>>.from(data));
      }
    } catch (e) {
      debugPrint('Error getServiceCategories: $e');
    }
    return [];
  }

  static Future<List<Map<String, dynamic>>> getParokiList({int? keuskupanId}) async {
    try {
      final url = keuskupanId != null ? '$baseUrl/auth/paroki?keuskupanId=$keuskupanId' : '$baseUrl/auth/paroki';
      final response = await http.get(Uri.parse(url));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return _sortByName(List<Map<String, dynamic>>.from(data));
      }
    } catch (e) {
      debugPrint('Error getParokiList: $e');
    }
    return [];
  }

  static Future<List<Map<String, dynamic>>> getWilayahList({int? parokiId}) async {
    try {
      final url = parokiId != null ? '$baseUrl/auth/wilayah?parokiId=$parokiId' : '$baseUrl/auth/wilayah';
      final response = await http.get(Uri.parse(url));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return _sortByName(List<Map<String, dynamic>>.from(data));
      }
    } catch (e) {
      debugPrint('Error getWilayahList: $e');
    }
    return [];
  }

  static Future<List<Map<String, dynamic>>> getLingkunganList({int? wilayahId}) async {
    try {
      final url = wilayahId != null ? '$baseUrl/auth/lingkungan?wilayahId=$wilayahId' : '$baseUrl/auth/lingkungan';
      final response = await http.get(Uri.parse(url));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return _sortByName(List<Map<String, dynamic>>.from(data));
      }
    } catch (e) {
      debugPrint('Error getLingkunganList: $e');
    }
    return [];
  }

  static Future<List<Map<String, dynamic>>> getOrdoList() async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/auth/ordo'));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return _sortByName(List<Map<String, dynamic>>.from(data));
      }
    } catch (e) {
      debugPrint('Error getOrdoList: $e');
    }
    return [];
  }

  // 2. Fetch Orders - filtered by userId for Umat, parokiId/romoId/kabupatenKotaId for Romo, keuskupanId for Koordinator
  static Future<List<Order>> getOrders({
    int? userId,
    int? parokiId,
    int? romoId,
    int? kabupatenKotaId,
    int? keuskupanId,
    int? lingkunganId,
  }) async {
    try {
      String url = '$baseUrl/orders';
      final params = <String>[];
      if (userId != null) params.add('userId=$userId');
      if (parokiId != null) params.add('parokiId=$parokiId');
      if (romoId != null) params.add('romoId=$romoId');
      if (kabupatenKotaId != null) params.add('kabupatenKotaId=$kabupatenKotaId');
      if (keuskupanId != null) params.add('keuskupanId=$keuskupanId');
      if (lingkunganId != null) params.add('lingkunganId=$lingkunganId');
      if (params.isNotEmpty) url += '?${params.join('&')}';

      final response = await http.get(Uri.parse(url));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return data.map((json) => Order.fromJson(json)).toList();
      }
    } catch (e) {
      debugPrint('Error getOrders: $e');
    }
    return [];
  }

  // 2b. Fetch Single Order by ID
  static Future<Order?> getOrderById(int orderId) async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/orders/$orderId'));
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data is Map<String, dynamic> && data['id'] != null) {
          return Order.fromJson(data);
        }
      }
    } catch (e) {
      debugPrint('Error getOrderById: $e');
    }
    try {
      final orders = await getOrders();
      for (final o in orders) {
        if (o.id == orderId) return o;
      }
    } catch (_) {}
    return null;
  }

  // 3. Create Order Pelayanan / Misa Kedukaan
  static Future<Map<String, dynamic>> createOrder({
    required int serviceCategoryId,
    required int urgencyLevelId,
    required String scheduledDate,
    required String scheduledTime,
    required String locationName,
    required String addressDetail,
    String? notes,
    String? attachmentUrl,
    List<OrderItem>? items,
    int? userId,
    int? keuskupanId,
    int? parokiId,
    int? wilayahId,
    int? lingkunganId,
    int? kabupatenKotaId,
  }) async {
    try {
      final body = {
        'serviceCategoryId': serviceCategoryId,
        'urgencyLevelId': urgencyLevelId,
        'scheduledDate': scheduledDate,
        'scheduledTime': scheduledTime,
        'locationName': locationName,
        'addressDetail': addressDetail,
        'notes': notes ?? '',
        if (attachmentUrl != null && attachmentUrl.isNotEmpty) 'attachmentUrl': attachmentUrl,
        if (userId != null) 'userId': userId,
        if (keuskupanId != null) 'keuskupanId': keuskupanId,
        if (parokiId != null) 'parokiId': parokiId,
        if (wilayahId != null) 'wilayahId': wilayahId,
        if (lingkunganId != null) 'lingkunganId': lingkunganId,
        if (kabupatenKotaId != null) 'kabupatenKotaId': kabupatenKotaId,
        if (items != null && items.isNotEmpty)
          'items': items.map((i) => i.toJson()).toList(),
      };

      final response = await http.post(
        Uri.parse('$baseUrl/orders'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );

      return jsonDecode(response.body);
    } catch (e) {
      return {'message': 'Gagal terhubung ke server backend NestJS'};
    }
  }

  // 4. Romo Respond Assignment (ACCEPT / DECLINE)
  static Future<Map<String, dynamic>> respondAssignment(int orderId, String status, {int? romoId, int? itemId}) async {
    try {
      final body = <String, dynamic>{'status': status};
      if (romoId != null) body['romoId'] = romoId;
      if (itemId != null) body['itemId'] = itemId;
      final response = await http.post(
        Uri.parse('$baseUrl/assignments/$orderId/respond'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );
      return jsonDecode(response.body);
    } catch (e) {
      return {'message': 'Gagal update status penugasan Romo'};
    }
  }

  // 4.1. Romo Propose Reschedule
  static Future<Map<String, dynamic>> proposeReschedule(
    int orderId, {
    required int romoId,
    int? itemId,
    required String newTimeStart,
    String? newTimeEnd,
    required String reason,
  }) async {
    try {
      final body = <String, dynamic>{
        'romoId': romoId,
        'newTimeStart': newTimeStart,
        'reason': reason,
      };
      if (itemId != null) body['itemId'] = itemId;
      if (newTimeEnd != null && newTimeEnd.isNotEmpty) body['newTimeEnd'] = newTimeEnd;

      final response = await http.post(
        Uri.parse('$baseUrl/orders/$orderId/reschedule/propose'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );
      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal mengajukan perubahan jadwal: $e'};
    }
  }

  // 4.2. Umat Respond Reschedule (ACCEPT / REJECT)
  static Future<Map<String, dynamic>> respondReschedule(
    int orderId, {
    required int userId,
    int? itemId,
    required String action,
  }) async {
    try {
      final body = <String, dynamic>{
        'userId': userId,
        'action': action,
      };
      if (itemId != null) body['itemId'] = itemId;

      final response = await http.post(
        Uri.parse('$baseUrl/orders/$orderId/reschedule/respond'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );
      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal merespon perubahan jadwal: $e'};
    }
  }

  // 4c. Fetch Available Romo list for Handover
  static Future<List<Map<String, dynamic>>> getAvailableRomos({int? parokiId}) async {
    try {
      final url = parokiId != null
          ? '$baseUrl/orders/available-romos?parokiId=$parokiId'
          : '$baseUrl/orders/available-romos';
      final response = await http.get(Uri.parse(url));
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data is List) {
          return data.map((e) => Map<String, dynamic>.from(e as Map)).toList();
        }
      }
    } catch (e) {
      debugPrint('Error getAvailableRomos: $e');
    }
    return [];
  }

  // ── Riwayat Kunjungan Umat Pendatang (disimpan di server agar tidak hilang saat ganti HP / pasang ulang) ──
  /// null bila server tidak dapat dihubungi (aplikasi tetap memakai data di HP).
  static Future<List<Map<String, dynamic>>?> getKunjunganPendatang() async {
    try {
      final res = await http.get(Uri.parse('$baseUrl/pendatang/kunjungan')).timeout(const Duration(seconds: 6));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is List) return data.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
    } catch (e) {
      debugPrint('Error getKunjunganPendatang: $e');
    }
    return null;
  }

  static Future<bool> saveKunjunganPendatang(Map<String, dynamic> k) async {
    final id = (k['id'] ?? '').toString();
    if (id.isEmpty) return false;
    try {
      final res = await http.put(
        Uri.parse('$baseUrl/pendatang/kunjungan/${Uri.encodeComponent(id)}'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'tanggal': (k['tanggal'] ?? '').toString(),
          if (k['provinsi'] != null) 'provinsi': k['provinsi'].toString(),
          if (k['kota'] != null) 'kota': k['kota'].toString(),
          'alamat': (k['alamat'] ?? '').toString(),
        }),
      ).timeout(const Duration(seconds: 6));
      return res.statusCode >= 200 && res.statusCode < 300;
    } catch (e) {
      debugPrint('Error saveKunjunganPendatang: $e');
      return false;
    }
  }

  static Future<bool> deleteKunjunganPendatang(String id) async {
    if (id.isEmpty) return false;
    try {
      final res = await http.delete(Uri.parse('$baseUrl/pendatang/kunjungan/${Uri.encodeComponent(id)}')).timeout(const Duration(seconds: 6));
      return res.statusCode >= 200 && res.statusCode < 300;
    } catch (e) {
      debugPrint('Error deleteKunjunganPendatang: $e');
      return false;
    }
  }

  // 4d. Romo Handover / Ganti Romo
  static Future<Map<String, dynamic>> handoverServiceOrder(
    int orderId, {
    required int romoId,
    int? itemId,
    int? targetRomoId,
    String? externalRomoName,
    required String reason,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/orders/$orderId/handover'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'romoId': romoId,
          if (itemId != null) 'itemId': itemId,
          if (targetRomoId != null && targetRomoId > 0) 'targetRomoId': targetRomoId,
          if (externalRomoName != null && externalRomoName.trim().isNotEmpty) 'externalRomoName': externalRomoName.trim(),
          'reason': reason,
        }),
      );
      final data = jsonDecode(response.body);
      return data is Map<String, dynamic> ? data : {'statusCode': response.statusCode, 'message': 'Berhasil memproses pengalihan romo.'};
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal melakukan pengalihan romo: $e'};
    }
  }

  // 4e. Respond to Handover (Accept / Reject)
  static Future<Map<String, dynamic>> respondHandoverServiceOrder(
    int orderId, {
    required int romoId,
    int? itemId,
    required String action, // 'ACCEPT' | 'REJECT'
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/orders/$orderId/handover/respond'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'romoId': romoId,
          if (itemId != null) 'itemId': itemId,
          'action': action,
        }),
      );
      final data = jsonDecode(response.body);
      if (data is Map<String, dynamic>) {
        return data;
      }
      return {'statusCode': response.statusCode, 'message': 'Berhasil merespon pengalihan tugas.'};
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal merespon pengalihan tugas: $e'};
    }
  }

  // 4f. Notifications from Backend PostgreSQL
  static Future<List<Map<String, dynamic>>> getNotifications({int? userId, String? role}) async {
    try {
      final queryParams = <String, String>{};
      if (userId != null) queryParams['userId'] = userId.toString();
      if (role != null) queryParams['role'] = role;
      final uri = Uri.parse('$baseUrl/notifications').replace(queryParameters: queryParams);
      final response = await http.get(uri).timeout(const Duration(seconds: 4));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return data.map((e) => e as Map<String, dynamic>).toList();
      }
    } catch (e) {
      debugPrint('Error getNotifications: $e');
    }
    return [];
  }

  static Future<void> markNotificationRead(int id) async {
    try {
      await http.post(Uri.parse('$baseUrl/notifications/$id/read'));
    } catch (_) {}
  }

  static Future<void> markAllNotificationsRead(int userId) async {
    try {
      await http.post(Uri.parse('$baseUrl/notifications/read-all'), headers: {'Content-Type': 'application/json'}, body: jsonEncode({'userId': userId}));
    } catch (_) {}
  }

  static Future<void> deleteNotification(int id) async {
    try { await http.delete(Uri.parse('$baseUrl/notifications/$id')).timeout(const Duration(seconds: 4)); } catch (_) {}
  }

  static Future<void> deleteAllNotifications(int userId) async {
    try { await http.delete(Uri.parse('$baseUrl/notifications/user/$userId')).timeout(const Duration(seconds: 4)); } catch (_) {}
  }

  // 5. Fetch WhatsApp Group Messages
  static Future<List<ChatMessage>> getGroupMessages(int groupId, {int? userId}) async {
    try {
      final url = userId != null
          ? '$baseUrl/chat/groups/$groupId/messages?userId=$userId'
          : '$baseUrl/chat/groups/$groupId/messages';
      final response = await http.get(Uri.parse(url));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return data.map((json) => ChatMessage.fromJson(json)).toList();
      }
    } catch (e) {
      debugPrint('Error getGroupMessages: $e');
    }
    return [];
  }

  // Mark all messages in a group as read for a user
  static Future<void> markGroupAsRead(int groupId, int userId) async {
    try {
      await http.post(
        Uri.parse('$baseUrl/chat/groups/$groupId/read'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'userId': userId}),
      );
    } catch (_) {}
  }

  // 6. Send WhatsApp Group Message
  static Future<Map<String, dynamic>> sendChatMessage(int groupId, String messageType, String message, {int? senderId, String? attachmentUrl}) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/chat/groups/$groupId/messages'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'senderId': senderId ?? 1,
          'messageType': messageType,
          'message': message,
          'attachmentUrl': attachmentUrl,
        }),
      );
      return jsonDecode(response.body);
    } catch (e) {
      return {'message': 'Gagal mengirim pesan chat'};
    }
  }

  // 7. Fetch User Chat Groups
  static Future<List<ChatGroupItem>> getChatGroups(int userId) async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/chat/user/$userId/groups'));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        if (data.isNotEmpty) {
          return data.map((json) => ChatGroupItem.fromJson(json)).toList();
        }
      }
    } catch (e) {
      debugPrint('Error getChatGroups: $e');
    }
    return [];
  }

  // 7b. Fetch Chat Group ID for Order
  static Future<int> getChatGroupIdForOrder(int orderId, {int? itemId}) async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/chat/order/$orderId${itemId != null ? '?itemId=$itemId' : ''}'));
      if (response.statusCode == 200) {
        final Map<String, dynamic> data = jsonDecode(response.body);
        final raw = data['groupId'];
        return raw is int ? raw : int.tryParse(raw?.toString() ?? '') ?? orderId;
      }
    } catch (e) {
      debugPrint('Error getChatGroupIdForOrder: $e');
    }
    return orderId;
  }

  // 7c. Fetch Chat Group Detail by Group ID
  static Future<ChatGroupItem?> getChatGroupDetails(int groupId, {int? userId}) async {
    final query = userId != null && userId > 0 ? '?userId=$userId' : '';
    for (final hostUrl in _candidateBaseUrls) {
      try {
        final response = await http
            .get(Uri.parse('$hostUrl/chat/groups/$groupId$query'))
            .timeout(const Duration(seconds: 5));
        if (response.statusCode == 200) {
          final Map<String, dynamic> data = jsonDecode(response.body);
          return ChatGroupItem.fromJson(data);
        }
      } catch (_) {}
    }
    return null;
  }

  // 8. Fetch Chat Group Members
  static Future<List<Map<String, dynamic>>> getGroupMembers(int groupId) async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/chat/groups/$groupId/members'));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return data.cast<Map<String, dynamic>>();
      }
    } catch (e) {
      debugPrint('Error getGroupMembers: $e');
    }
    return [];
  }

  // ── Romo Approval System (Ketua Romo Paroki & Ketua Romo Ordo) ──
  static Future<List<Map<String, dynamic>>> getPendingRomoList({
    int? romoUserId,
    int? parokiId,
    int? ordoId,
  }) async {
    try {
      final queryParams = <String>[];
      if (romoUserId != null) queryParams.add('romoUserId=$romoUserId');
      if (parokiId != null) queryParams.add('parokiId=$parokiId');
      if (ordoId != null) queryParams.add('ordoId=$ordoId');

      final queryString = queryParams.isNotEmpty ? '?${queryParams.join('&')}' : '';
      final response = await http.get(Uri.parse('$baseUrl/auth/romo/pending-romo$queryString'));
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        return List<Map<String, dynamic>>.from(data);
      }
    } catch (e) {
      debugPrint('Error getPendingRomoList: $e');
    }
    return [];
  }

  static Future<Map<String, dynamic>> processRomoApproval({
    required int targetUserId,
    required int approverUserId,
    required String action,
    String? rejectionReason,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/romo/process-approval'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'targetUserId': targetUserId,
          'approverUserId': approverUserId,
          'action': action,
          if (rejectionReason != null) 'rejectionReason': rejectionReason,
        }),
      );
      return jsonDecode(response.body);
    } catch (e) {
      return {'statusCode': 500, 'message': 'Gagal memproses persetujuan romo: $e'};
    }
  }

  // ── Catholic News API ──
  static Future<Map<String, dynamic>> getNews({
    String? categorySlug,
    String? search,
    int page = 1,
    int limit = 10,
    String? sourceCode,
  }) async {
    final queryParams = <String>['page=$page', 'limit=$limit'];
    if (categorySlug != null && categorySlug.isNotEmpty && categorySlug != 'semua') {
      queryParams.add('categorySlug=${Uri.encodeComponent(categorySlug)}');
    }
    if (search != null && search.trim().isNotEmpty) {
      queryParams.add('search=${Uri.encodeComponent(search.trim())}');
    }
    if (sourceCode != null && sourceCode.isNotEmpty) {
      queryParams.add('sourceCode=${Uri.encodeComponent(sourceCode)}');
    }

    final query = queryParams.join('&');
    for (final host in {baseUrl, ..._candidateBaseUrls}) {
      try {
        final res = await http.get(Uri.parse('$host/news?$query')).timeout(const Duration(seconds: 4));
        if (res.statusCode == 200) { _activeBaseUrl = host; return jsonDecode(res.body); }
      } catch (_) {}
    }
    return {'articles': [], 'featuredArticles': [], 'total': 0, 'totalPages': 0, 'offline': true};
  }

  static Future<List<dynamic>> getNewsCategories() async {
    for (final host in {baseUrl, ..._candidateBaseUrls}) {
      try {
        final res = await http.get(Uri.parse('$host/news/categories')).timeout(const Duration(seconds: 3));
        if (res.statusCode == 200) { _activeBaseUrl = host; return jsonDecode(res.body); }
      } catch (_) {}
    }
    return [];
  }

  static Future<Map<String, dynamic>?> getNewsDetail(String idOrSlug) async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/news/$idOrSlug')).timeout(const Duration(seconds: 8));
      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      }
    } catch (e) {
      debugPrint('Error getNewsDetail: $e');
    }
    return null;
  }

  static Future<Map<String, dynamic>> searchLiveNews(String query) async {
    try {
      final response = await http.get(Uri.parse('$baseUrl/news/search-live?q=${Uri.encodeComponent(query)}')).timeout(const Duration(seconds: 8));
      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      }
    } catch (e) {
      debugPrint('Error searchLiveNews: $e');
    }
    return {'results': []};
  }

  // ── Push Notification & FCM Device Registration ──
  static Future<Map<String, dynamic>> registerDeviceToken({
    required int userId,
    required String fcmToken,
    String deviceType = 'ANDROID',
    String? deviceModel,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/notifications/register-device'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'userId': userId,
          'fcmToken': fcmToken,
          'deviceType': deviceType,
          if (deviceModel != null) 'deviceModel': deviceModel,
        }),
      ).timeout(const Duration(seconds: 8));

      return jsonDecode(response.body);
    } catch (e) {
      debugPrint('Error registerDeviceToken: $e');
      return {'success': false, 'message': e.toString()};
    }
  }

  static Future<Map<String, dynamic>> unregisterDeviceToken({
    required int userId,
    required String fcmToken,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/notifications/unregister-device'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'userId': userId,
          'fcmToken': fcmToken,
        }),
      ).timeout(const Duration(seconds: 8));

      return jsonDecode(response.body);
    } catch (e) {
      debugPrint('Error unregisterDeviceToken: $e');
      return {'success': false, 'message': e.toString()};
    }
  }

  static Future<Map<String, dynamic>> sendTestPush({
    required int userId,
    String? title,
    String? message,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/notifications/test-push'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'userId': userId,
          'title': title,
          'message': message,
        }),
      ).timeout(const Duration(seconds: 8));

      return jsonDecode(response.body);
    } catch (e) {
      return {'success': false, 'message': e.toString()};
    }
  }
}
