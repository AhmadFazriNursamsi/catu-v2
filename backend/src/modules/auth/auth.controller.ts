import {
  Controller,
  Post,
  Put,
  Body,
  Get,
  Param,
  ParseIntPipe,
  Ip,
  Headers,
  Query,
  HttpCode,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { AllowInactiveAccount } from '../../common/decorators/allow-inactive.decorator';
import { AllowPasswordChange } from '../../common/decorators/allow-password-change.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AccessService, AuthUser } from '../../common/access/access.service';
import { ADMIN_ROLES } from '../../common/access/role-groups';
import { signAccountToken } from '../../common/access/account-token';

// Batas ketat untuk endpoint rawan brute force (login, OTP, registrasi): 10 request/menit per IP.
const STRICT_LIMIT = { default: { limit: 10, ttl: 60000 } };
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import {
  RegisterUserDto,
  LoginDto,
  RegisterResponseDto,
  LoginResponseDto,
  RequestResetOtpDto,
  VerifyResetOtpDto,
  ResetPasswordDto,
  ChangePasswordDto,
} from '../../auth.dto';
import { UpdateProfileDto } from './update-profile.dto';
import { effectiveRole, registrationError, roleChangeError } from './registration-rules';
import { ApprovalPolicyService } from './approval-policy.service';
import { PasswordResetService } from '../otp/password-reset.service';
import { RegionTransferService } from '../region-transfer/region-transfer.service';
import { AdminOrderStatusDto } from './admin-order-status.dto';
import { OrderGuardsService } from '../order-rules/order-guards.service';
import { AuthService } from './auth.service';
import { AkunAdminService } from './akun-admin.service';
import { adminTargetError, stripAdminOnlyFields } from './profile-authority';
import { isKetuaRomoPosition } from './ketua-romo-guard';
import { PasswordService } from './password.service';
import { LOGIN_LINK_VIA } from '../login-link/login-link.service';

@ApiTags('Auth & Registration')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly passwordService: PasswordService,
    private readonly access: AccessService,
    private readonly jwtService: JwtService,
    private readonly orderGuards: OrderGuardsService,
    private readonly approvalPolicy: ApprovalPolicyService,
    private readonly passwordReset: PasswordResetService,
    private readonly regionTransfer: RegionTransferService,
    private readonly akunAdmin: AkunAdminService,
  ) {}

  /** Menolak ganti peran yang tidak diizinkan (lihat roleChangeError); tanpa roleCode tidak ada yang diperiksa. */
  private async assertRoleChange(userIdParam: string, roleCode?: string): Promise<void> {
    if (!roleCode) return;
    const current = await this.approvalPolicy.load(Number(userIdParam));
    const error = current ? roleChangeError(effectiveRole(current.roleCode, current.pengurusPosition), roleCode) : null;
    if (error) throw new BadRequestException(error);
  }

  /**
   * Status akun hanya boleh diubah Admin, dan keputusan persetujuan (PENDING/REJECTED -> APPROVED/REJECTED) tetap tunduk pada kebijakan wewenang,
   * sehingga form edit akun tidak menjadi jalan pintas (mis. Admin menyetujui Umat). Non-admin: field status dibuang diam-diam.
   */
  private async guardStatusChange(user: AuthUser, targetId: number, dto: any): Promise<void> {
    const status = dto?.accountStatus ?? dto?.account_status;
    if (!this.access.isAdmin(user)) {
      if (dto) { delete dto.accountStatus; delete dto.account_status; }
      return;
    }
    if (status !== 'APPROVED' && status !== 'REJECTED') return;
    const current = await this.approvalPolicy.load(targetId);
    if (!current || current.status === status || current.status === 'APPROVED') return;
    await this.approvalPolicy.authorize(user.sub, targetId, status === 'APPROVED' ? 'APPROVE' : 'REJECT');
  }

  /** Siapa boleh mengubah apa: non-admin tidak dapat mengubah peran/jabatan; Admin biasa tidak dapat menyentuh akun admin lain. */
  private async guardAuthority(user: AuthUser, targetId: number, dto: any): Promise<void> {
    if (this.access.isAdmin(user)) {
      const target = await this.approvalPolicy.load(targetId);
      const error = adminTargetError(user, target && { id: targetId, roleCode: target.roleCode }, dto?.roleCode ?? dto?.role_code);
      if (error) throw new ForbiddenException(error);
      return;
    }
    stripAdminOnlyFields(dto);
    const ordoId = dto?.ordoId ?? dto?.ordo_id;
    if (ordoId === undefined || ordoId === null) return;
    const self = await this.approvalPolicy.load(targetId);
    if (self && isKetuaRomoPosition(self.romoPosition) && Number(self.ordoId) !== Number(ordoId)) {
      throw new ForbiddenException('Perpindahan ordo untuk Ketua Romo dilakukan oleh Admin.');
    }
  }

  @Public()
  @Get('roles')
  @ApiOperation({
    summary: 'Ambil Daftar Role Akun dari Database',
    description: 'Mengembalikan daftar 3 role utama: Umat, Romo Paroki, dan Romo Ordo.',
  })
  async getRoles() {
    return await this.authService.getRoles();
  }

  @Public()
  @Get('keuskupan')
  @ApiOperation({ summary: 'Ambil Daftar Keuskupan dari Database' })
  async getKeuskupan() {
    return await this.authService.getKeuskupan();
  }

  @Public()
  @Get('paroki')
  @ApiOperation({ summary: 'Ambil Daftar Paroki berdasarkan Keuskupan ID dari Database' })
  async getParoki(@Query('keuskupanId') keuskupanId?: string) {
    const kId = keuskupanId ? parseInt(keuskupanId, 10) : undefined;
    return await this.authService.getParoki(kId);
  }

  @Public()
  @Get('wilayah')
  @ApiOperation({ summary: 'Ambil Daftar Wilayah berdasarkan Paroki ID dari Database' })
  async getWilayah(@Query('parokiId') parokiId?: string) {
    const pId = parokiId ? parseInt(parokiId, 10) : undefined;
    return await this.authService.getWilayah(pId);
  }

  @Public()
  @Get('lingkungan')
  @ApiOperation({ summary: 'Ambil Daftar Lingkungan berdasarkan Wilayah ID dari Database' })
  async getLingkungan(@Query('wilayahId') wilayahId?: string) {
    const wId = wilayahId ? parseInt(wilayahId, 10) : undefined;
    return await this.authService.getLingkungan(wId);
  }

  @Public()
  @Get('provinsi')
  @ApiOperation({ summary: 'Ambil Daftar Provinsi dari Database' })
  async getProvinsi() {
    return await this.authService.getProvinsi();
  }

  @Public()
  @Get('kabupaten-kota')
  @ApiOperation({ summary: 'Ambil Daftar Kabupaten/Kota berdasarkan Provinsi ID dari Database' })
  async getKabupatenKota(@Query('provinsiId') provinsiId?: string) {
    const prId = provinsiId ? parseInt(provinsiId, 10) : undefined;
    return await this.authService.getKabupatenKota(prId);
  }

  @Public()
  @Get('ordo')
  @ApiOperation({ summary: 'Ambil Daftar Ordo / Kongregasi dari Database' })
  async getOrdo() {
    return await this.authService.getOrdo();
  }

  @AllowInactiveAccount()
  @Get('check-status')
  @ApiOperation({ summary: 'Cek Status Akun Terbaru Berdasarkan Nomor HP' })
  async checkAccountStatus(@CurrentUser() user: AuthUser, @Query('phone') phone: string) {
    const result: any = await this.authService.checkAccountStatus(phone);
    // Respons memuat profil lengkap: hanya pemilik akun (atau admin) yang boleh melihatnya.
    if (result?.user && !this.access.isAdmin(user)) this.access.assertSelf(user, result.user.id);
    return result;
  }

  @Public()
  @Throttle(STRICT_LIMIT)
  @Post('register')
  @ApiOperation({
    summary: 'Registrasi User Baru (Terpisah Antara auth_users & user_profiles)',
    description:
      'Registrasi user baru. Kredensial login masuk ke auth_users, sedangkan biodata & domisili masuk ke user_profiles. Notifikasi approval dikirim berjenjang.',
  })
  @ApiResponse({ status: 201, description: 'Registrasi berhasil, akun berstatus PENDING_APPROVAL.', type: RegisterResponseDto })
  async register(@Body() dto: RegisterUserDto) {
    const invalid = registrationError(dto);
    if (invalid) throw new BadRequestException(invalid);
    const result = await this.authService.register(dto);
    const accessToken = signAccountToken(this.jwtService, result.user);
    return { ...result, accessToken };
  }

  @Public()
  @Throttle(STRICT_LIMIT)
  @Post('login')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Login User & Ambil Access Token',
    description: 'Login menggunakan nomor HP terdaftar (auth_users JOIN user_profiles). Nomor HP: 6281234567890, Password: password123',
  })
  @ApiResponse({ status: 200, description: 'Login berhasil, mengembalikan token JWT dan profil user lengkap.', type: LoginResponseDto })
  async login(@Body() dto: LoginDto) {
    return await this.authService.login(dto);
  }

  @Public()
  @Throttle(STRICT_LIMIT)
  @Post('admin/login')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Login Khusus Administrator Web Portal',
    description: 'Hanya mengizinkan akun dengan peran ADMIN. User peran lain (UMAT, ROMO, PENGURUS) akan ditolak dengan status 403.',
  })
  async adminLogin(@Body() dto: LoginDto) {
    return await this.authService.adminLogin(dto);
  }

  @Public()
  @Throttle(STRICT_LIMIT)
  @Post('forgot-password/request-otp')
  @ApiOperation({
    summary: 'Request OTP untuk Lupa Kata Sandi (WhatsApp OTP)',
    description: 'Mengantrekan kode OTP 6 digit (berlaku 5 menit) ke WhatsApp pengguna terdaftar lewat layanan WhatsApp internal.',
  })
  async requestResetOtp(@Body() dto: RequestResetOtpDto) {
    return await this.passwordReset.requestOtp(dto);
  }

  @Public()
  @Throttle(STRICT_LIMIT)
  @Post('forgot-password/verify-otp')
  @ApiOperation({
    summary: 'Verifikasi Kode OTP Lupa Kata Sandi',
  })
  async verifyResetOtp(@Body() dto: VerifyResetOtpDto) {
    return await this.passwordReset.verifyOtp(dto);
  }

  @Public()
  @Throttle(STRICT_LIMIT)
  @Post('forgot-password/reset')
  @ApiOperation({
    summary: 'Reset / Simpan Kata Sandi Baru',
  })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return await this.passwordReset.resetPassword(dto);
  }

  @AllowPasswordChange()
  @Post('change-password')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Ubah Kata Sandi Pengguna yang Sudah Login',
    description: 'Memverifikasi kata sandi lama/saat ini, lalu memperbarui ke kata sandi baru (min 6 karakter).',
  })
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    // Identitas selalu diambil dari token, bukan dari body.
    return await this.passwordService.changePassword(
      { ...dto, userId: user.sub, phoneNumber: undefined },
      { viaLoginLink: user.via === LOGIN_LINK_VIA },
    );
  }

  @AllowInactiveAccount()
  @AllowPasswordChange()
  @Get('profile/:userId')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Ambil Detail Profil User Lengkap dari Database' })
  async getProfile(@CurrentUser() user: AuthUser, @Param('userId') userIdParam: string) {
    // Umat hanya boleh melihat profilnya sendiri; peran pelayanan/pengurus/admin boleh melihat profil lain.
    if (this.access.isEndUser(user)) this.access.assertSelf(user, userIdParam);
    return await this.authService.getProfile(userIdParam);
  }

  @Put('profile/:userId')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Ubah Data Profil User & Domisili Keumatan' })
  async updateProfile(
    @CurrentUser() user: AuthUser,
    @Param('userId') userIdParam: string,
    @Body() dto: UpdateProfileDto,
  ) {
    this.access.assertSelf(user, userIdParam);
    await this.guardAuthority(user, Number(userIdParam), dto);
    await this.guardStatusChange(user, Number(userIdParam), dto);
    await this.assertRoleChange(userIdParam, (dto as any).roleCode ?? (dto as any).role_code);
    const move = this.access.isAdmin(user) ? null : await this.regionTransfer.extract(Number(userIdParam), dto as any); // Admin: wilayah langsung berlaku
    const result = await this.authService.updateProfile(userIdParam, dto, user.sub);
    if (!move) return result;
    await this.regionTransfer.request(Number(userIdParam), move);
    return { ...result, accountStatus: 'PENDING_APPROVAL', regionTransfer: 'PENDING' };
  }

  @AllowInactiveAccount()
  @Post('resubmit-registration')
  @HttpCode(200)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Perbaiki data & ajukan ulang pendaftaran yang ditolak' })
  async resubmitRegistration(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    const userId = Number(user.sub);
    await this.regionTransfer.assertRejected(userId);
    await this.guardAuthority(user, userId, dto);
    await this.guardStatusChange(user, userId, dto);
    await this.assertRoleChange(String(userId), (dto as any).roleCode ?? (dto as any).role_code);
    await this.authService.updateProfile(String(userId), dto, user.sub);
    await this.regionTransfer.resubmit(userId);
    return { statusCode: 200, message: 'Pendaftaran diajukan ulang.', accountStatus: 'PENDING_APPROVAL' };
  }

  @Roles(...ADMIN_ROLES)
  @Get('admin/analytics')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Ringkasan Metrik Dashboard Admin CATU' })
  async getAdminAnalytics() {
    return await this.authService.getAdminAnalytics();
  }

  @Roles(...ADMIN_ROLES)
  @Get('admin/users')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Daftar Semua Pengguna untuk Manajemen Admin' })
  async getAdminUsers(
    @Query('role') role?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return await this.authService.getAdminUsers(role, status, search);
  }

  @Roles(...ADMIN_ROLES)
  @Put('admin/users/:userId/status')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Update Status Akun Pengguna oleh Admin' })
  async updateAdminUserStatus(
    @CurrentUser() user: AuthUser,
    @Param('userId') userIdParam: string,
    @Body() body: { status: string; isJabatanActive?: boolean },
  ) {
    await this.guardAuthority(user, Number(userIdParam), {});
    await this.guardStatusChange(user, Number(userIdParam), { accountStatus: body.status });
    return await this.authService.updateAdminUserStatus(userIdParam, body, user.sub);
  }

  @Roles(...ADMIN_ROLES)
  @Put('admin/users/:userId/role')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Update Role Pengguna oleh Admin' })
  async updateAdminUserRole(
    @CurrentUser() user: AuthUser,
    @Param('userId') userIdParam: string,
    @Body() body: { roleCode: string },
  ) {
    await this.guardAuthority(user, Number(userIdParam), { roleCode: body.roleCode });
    await this.assertRoleChange(userIdParam, body.roleCode);
    return await this.authService.updateAdminUserRole(userIdParam, body, user.roleCode, user.sub);
  }

  @Roles(...ADMIN_ROLES)
  @Put('admin/users/:userId/aktif')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Nonaktifkan Romo (pensiun) / aktifkan kembali akun — dicatat di riwayat akun' })
  async setAkunAktif(
    @CurrentUser() user: AuthUser,
    @Param('userId', ParseIntPipe) userId: number,
    @Body() body: { aktif: boolean; alasan?: string },
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    if (typeof body?.aktif !== 'boolean') throw new BadRequestException('Field "aktif" wajib true/false.');
    return await this.akunAdmin.setAktif(userId, body.aktif, body.alasan, { sub: user.sub, roleCode: user.roleCode, ip, userAgent });
  }

  @Roles(...ADMIN_ROLES)
  @Post('admin/users/:userId/hapus')
  @HttpCode(200)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Hapus akun oleh admin (bukan akun admin): dianonimkan, dicatat di riwayat akun' })
  async hapusAkun(
    @CurrentUser() user: AuthUser,
    @Param('userId', ParseIntPipe) userId: number,
    @Body() body: { alasan?: string },
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    return await this.akunAdmin.hapus(userId, body?.alasan, { sub: user.sub, roleCode: user.roleCode, ip, userAgent });
  }

  @Roles(...ADMIN_ROLES)
  @Get('admin/riwayat-akun')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Riwayat status akun: nonaktif, aktif kembali, perubahan status, hapus' })
  async riwayatAkun(@Query('userId') userId?: string) {
    const n = parseInt(userId ?? '', 10);
    return await this.akunAdmin.riwayat(n > 0 ? n : undefined);
  }

  @Roles(...ADMIN_ROLES)
  @Post('admin/users/:userId/akhiri-jabatan')
  @HttpCode(200)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Akhiri jabatan Ketua Romo / Pengurus / Koordinator (dicatat di riwayat)' })
  async akhiriJabatan(@CurrentUser() user: AuthUser, @Param('userId') userIdParam: string) {
    return await this.authService.akhiriJabatan(userIdParam, user.sub);
  }

  @Roles(...ADMIN_ROLES)
  @Get('admin/pengurus/riwayat-jabatan')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Riwayat jabatan Pengurus Lingkungan / Koordinator' })
  async getRiwayatJabatanPengurus(
    @Query('roleCode') roleCode?: string,
    @Query('userId') userId?: string,
    @Query('lingkunganId') lingkunganId?: string,
    @Query('keuskupanId') keuskupanId?: string,
  ) {
    const num = (v?: string) => { const n = parseInt(v ?? '', 10); return n > 0 ? n : undefined; };
    const role = ['PENGURUS_LINGKUNGAN', 'KOORDINATOR'].includes(String(roleCode)) ? roleCode : undefined;
    return await this.authService.getRiwayatJabatanPengurus({ roleCode: role, userId: num(userId), lingkunganId: num(lingkunganId), keuskupanId: num(keuskupanId) });
  }

  @Roles(...ADMIN_ROLES)
  @Get('admin/romo/riwayat-ketua')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Riwayat Romo yang pernah menjabat Ketua Romo Paroki / Ordo' })
  async getRiwayatKetuaRomo(
    @Query('userId') userId?: string,
    @Query('parokiId') parokiId?: string,
    @Query('ordoId') ordoId?: string,
  ) {
    const num = (v?: string) => { const n = parseInt(v ?? '', 10); return n > 0 ? n : undefined; };
    return await this.authService.getRiwayatKetuaRomo({ userId: num(userId), parokiId: num(parokiId), ordoId: num(ordoId) });
  }

  @Roles(...ADMIN_ROLES)
  @Put('admin/orders/:orderId/status')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Update Status Pelayanan oleh Admin' })
  async updateAdminOrderStatus(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Body() body: AdminOrderStatusDto,
  ) {
    await this.orderGuards.assertExists(orderId);
    return await this.authService.updateAdminOrderStatus(String(orderId), body);
  }

  @Roles(...ADMIN_ROLES)
  @Post('admin/logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Logout Admin dari Web Portal' })
  async adminLogout(@Body() _body: { userId?: number; fullName?: string }) {
    return { statusCode: 200, message: 'Admin berhasil logout' };
  }
}
