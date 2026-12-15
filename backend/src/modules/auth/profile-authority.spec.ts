import { ForbiddenException } from '@nestjs/common';
import { AccessService } from '../../common/access/access.service';
import { AuthController } from './auth.controller';

function build(target: Record<string, unknown>) {
  const saved: any[] = [];
  const c: any = Object.create(AuthController.prototype);
  c.access = new AccessService({} as any);
  c.approvalPolicy = { load: async () => ({ status: 'APPROVED', pengurusPosition: null, romoPosition: null, ordoId: null, ...target }), authorize: async () => undefined };
  c.regionTransfer = { extract: async () => null, assertRejected: async () => undefined, resubmit: async () => undefined };
  const save = async (_id: unknown, d: any) => { saved.push({ ...d }); return {}; };
  c.authService = { updateProfile: save, updateAdminUserStatus: save, updateAdminUserRole: save };
  return { c, saved };
}
const admin = { sub: 2, roleCode: 'ADMIN' };
const superAdmin = { sub: 1, roleCode: 'SUPERADMIN' };

describe('batas Admin biasa', () => {
  it('tidak dapat mengubah akun admin lain lewat profil, status, atau peran', async () => {
    for (const roleCode of ['SUPERADMIN', 'ADMIN']) {
      const { c, saved } = build({ roleCode });
      await expect(c.updateProfile(admin, '1', { phoneNumber: '628111' })).rejects.toThrow(ForbiddenException);
      await expect(c.updateAdminUserStatus(admin, '1', { status: 'REJECTED' })).rejects.toThrow(ForbiddenException);
      await expect(c.updateAdminUserRole(admin, '1', { roleCode: 'UMAT' })).rejects.toThrow(ForbiddenException);
      expect(saved).toHaveLength(0);
    }
  });

  it('tidak dapat menaikkan peran diri sendiri atau orang lain menjadi admin', async () => {
    await expect(build({ roleCode: 'ADMIN' }).c.updateProfile(admin, '2', { roleCode: 'SUPERADMIN' })).rejects.toThrow(ForbiddenException);
    await expect(build({ roleCode: 'UMAT' }).c.updateProfile(admin, '9', { roleCode: 'ADMIN' })).rejects.toThrow(ForbiddenException);
    await expect(build({ roleCode: 'ADMIN' }).c.updateAdminUserRole(admin, '2', { roleCode: 'SUPERADMIN' })).rejects.toThrow(ForbiddenException);
  });

  it('tetap dapat mengubah profil sendiri dan pengguna biasa', async () => {
    const own = build({ roleCode: 'ADMIN' });
    await own.c.updateProfile(admin, '2', { fullName: 'A', roleCode: 'ADMIN' });
    const umat = build({ roleCode: 'UMAT' });
    await umat.c.updateProfile(admin, '9', { roleCode: 'PENGURUS_LINGKUNGAN', pengurusPosition: 'Sekretaris' });
    expect(own.saved).toHaveLength(1);
    expect(umat.saved[0]).toEqual({ roleCode: 'PENGURUS_LINGKUNGAN', pengurusPosition: 'Sekretaris' });
  });

  it('Super Admin dapat mengubah akun admin', async () => {
    const { c, saved } = build({ roleCode: 'ADMIN' });
    await c.updateProfile(superAdmin, '2', { phoneNumber: '628111', roleCode: 'SUPERADMIN' });
    expect(saved).toHaveLength(1);
  });
});

describe('pengguna aplikasi', () => {
  const naik = { fullName: 'B', roleCode: 'KOORDINATOR', pengurusPosition: 'Koordinator', romoPosition: 'KETUA_ROMO', isJabatanActive: true, jabatanEndDate: '31/12/2030' };

  it('peran & jabatan dibuang saat menyimpan profil atau mengajukan ulang; data lain tersimpan', async () => {
    const a = build({ roleCode: 'UMAT' });
    await a.c.updateProfile({ sub: 9, roleCode: 'UMAT' }, '9', { ...naik });
    expect(a.saved[0]).toEqual({ fullName: 'B' });
    const b = build({ roleCode: 'UMAT', status: 'REJECTED' });
    await b.c.resubmitRegistration({ sub: 9, roleCode: 'UMAT' }, { ...naik });
    expect(b.saved[0]).toEqual({ fullName: 'B' });
  });

  it('Koordinator yang menyimpan profil tidak turun menjadi Umat (aplikasi mengirim roleCode UMAT)', async () => {
    const { c, saved } = build({ roleCode: 'KOORDINATOR' });
    await c.updateProfile({ sub: 9, roleCode: 'KOORDINATOR' }, '9', { fullName: 'K', roleCode: 'UMAT' });
    expect(saved[0]).toEqual({ fullName: 'K' });
  });

  it('Ketua Romo Ordo tidak dapat pindah ordo sendiri; Romo biasa dan ordo yang sama boleh', async () => {
    const romo = { sub: 9, roleCode: 'ROMO_ORDO' };
    await expect(build({ roleCode: 'ROMO_ORDO', romoPosition: 'KETUA_ROMO', ordoId: 3 }).c.updateProfile(romo, '9', { ordoId: 4 })).rejects.toThrow(ForbiddenException);
    await build({ roleCode: 'ROMO_ORDO', romoPosition: 'KETUA_ROMO', ordoId: 3 }).c.updateProfile(romo, '9', { ordoId: 3 });
    await build({ roleCode: 'ROMO_ORDO', romoPosition: 'ROMO_BIASA', ordoId: 3 }).c.updateProfile(romo, '9', { ordoId: 4 });
  });
});
