import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from '../../modules/auth/auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

function guard(state: any) {
  const g = new JwtAuthGuard(
    { verifyAsync: async () => ({ sub: 5 }) } as any,
    { getAllAndOverride: () => false } as any,
    { get: async () => state } as any,
  );
  const ctx: any = { getHandler: () => null, getClass: () => null, switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: 'Bearer x' } }) }) };
  return () => g.canActivate(ctx);
}

describe('akun dihapus / dinonaktifkan', () => {
  it('token lama dijawab 401 agar aplikasi HP mengakhiri sesi (403 membiarkan aplikasi tetap terbuka)', async () => {
    // Akun terhapus: status REJECTED dan is_active false.
    await expect(guard({ status: 'REJECTED', isActive: false, roleCode: 'UMAT' })()).rejects.toThrow(UnauthorizedException);
    await expect(guard({ status: 'APPROVED', isActive: false, roleCode: 'ROMO_PAROKI' })()).rejects.toThrow(UnauthorizedException);
  });

  it('pendaftar yang menunggu / ditolak tetap 403 (sesinya masih dipakai untuk melihat status & mengajukan ulang)', async () => {
    for (const status of ['PENDING_APPROVAL', 'REJECTED']) {
      await expect(guard({ status, isActive: true, roleCode: 'UMAT' })()).rejects.toThrow(ForbiddenException);
    }
    await expect(guard({ status: 'APPROVED', isActive: true, roleCode: 'UMAT' })()).resolves.toBe(true);
  });

  it('login akun nonaktif ditolak tanpa token; kata sandi salah tidak membocorkan status', async () => {
    const svc: any = Object.create(AuthService.prototype);
    const user = { id: 5, password_hash: await bcrypt.hash('benar123', 4), is_active: false, account_status: 'APPROVED', role_code: 'ROMO_PAROKI' };
    svc.dataSource = { query: async () => [user] };
    svc.jwtService = { sign: () => 'token' };
    const res = await svc.login({ phoneNumber: '081200000000', password: 'benar123' });
    expect(res.statusCode).toBe(403);
    expect(res.message).toMatch(/dinonaktifkan/);
    expect(res).not.toHaveProperty('accessToken');
    expect((await svc.login({ phoneNumber: '081200000000', password: 'salah' })).statusCode).toBe(401);
    user.is_active = true;
    expect((await svc.login({ phoneNumber: '081200000000', password: 'benar123' })).accessToken).toBe('token');
  });
});
