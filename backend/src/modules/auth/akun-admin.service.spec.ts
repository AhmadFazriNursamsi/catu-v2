import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { AkunAdminService, samarkanNomor } from './akun-admin.service';

const romo = { id: 5, full_name: 'Rm. Paulus', role_code: 'ROMO_PAROKI', account_status: 'APPROVED', is_active: true, deleted_at: null, wilayah: 'Paroki St. Yosef · KAJ', phone_number: '6281234567890', created_at: '2026-01-02T00:00:00.000Z', jabatan: null, jumlah_permintaan: 3, jumlah_dilayani: 12 };

/** DataSource palsu: info akun = `info`, snapshot jabatan = Romo biasa (tidak ada jabatan untuk ditutup). */
function build(info: Record<string, unknown>, opts: { aktifService?: boolean } = {}) {
  const writes: Array<[string, unknown[]]> = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('AS wilayah')) return [info];
    if (sql.includes('FROM auth_users u')) return [{ ...info, user_id: info.id, romo_position: 'ROMO_BIASA', pengurus_position: null }];
    if (sql.startsWith('SELECT full_name')) return [{ full_name: 'Admin Uji' }];
    writes.push([sql, params]);
    return [];
  });
  const ds: any = { query, transaction: async (fn: (m: any) => Promise<void>) => fn({ query }) };
  const accounts = { invalidate: jest.fn() };
  const deletion = {
    assertNoActiveServiceFor: jest.fn(async () => { if (opts.aktifService) throw new ConflictException('Akun ini masih melayani 1 pelayanan'); }),
    deleteByAdmin: jest.fn(async () => undefined),
  };
  const activityLogs = { log: jest.fn(async () => undefined) };
  const svc = new AkunAdminService(ds, accounts as any, deletion as any, activityLogs as any);
  const riwayat = () => writes.filter(([sql]) => sql.includes('INSERT INTO account_status_history')).map(([, p]) => p);
  return { svc, writes, riwayat, accounts, deletion, activityLogs };
}

const admin = { sub: 1, roleCode: 'SUPERADMIN', ip: '1.2.3.4', userAgent: 'uji' };
const DETAIL = JSON.stringify({ nomorWa: '0812****7890', jabatan: null, terdaftar: '2026-01-02T00:00:00.000Z', jumlahPermintaan: 3, jumlahDilayani: 12 });

describe('AkunAdminService.setAktif', () => {
  it('menonaktifkan Romo (pensiun): is_active false, undangan menunggu ditolak, riwayat & log dicatat', async () => {
    const { svc, writes, riwayat, accounts, activityLogs } = build(romo);
    const res = await svc.setAktif(5, false, 'Pensiun', admin);
    expect(res.message).toMatch(/dinonaktifkan/);
    expect(writes.some(([sql]) => sql.includes('SET is_active = false'))).toBe(true);
    expect(writes.some(([sql]) => sql.includes("decline_reason = 'Romo dinonaktifkan'"))).toBe(true);
    expect(riwayat()).toEqual([[5, 'Rm. Paulus', 'ROMO_PAROKI', 'Paroki St. Yosef · KAJ', 'NONAKTIF', 'APPROVED', 'NONAKTIF', 'Pensiun', 1, DETAIL]]);
    expect(accounts.invalidate).toHaveBeenCalledWith(5);
    expect(activityLogs.log).toHaveBeenCalledWith(expect.objectContaining({ userId: 1, userName: 'Admin Uji', action: 'DEACTIVATE_USER', ipAddress: '1.2.3.4', metadata: expect.objectContaining({ nama: 'Rm. Paulus', alasan: 'Pensiun', keStatus: 'NONAKTIF', nomorWa: '0812****7890' }) }));
  });

  it('nonaktif hanya untuk Romo', async () => {
    const { svc, riwayat } = build({ ...romo, role_code: 'UMAT' });
    await expect(svc.setAktif(5, false, '', admin)).rejects.toThrow(BadRequestException);
    expect(riwayat()).toHaveLength(0);
  });

  it('Romo yang masih melayani tidak bisa dinonaktifkan', async () => {
    const { svc, riwayat } = build(romo, { aktifService: true });
    await expect(svc.setAktif(5, false, '', admin)).rejects.toThrow(ConflictException);
    expect(riwayat()).toHaveLength(0);
  });

  it('mengaktifkan kembali: riwayat AKTIF_KEMBALI', async () => {
    const { svc, riwayat } = build({ ...romo, is_active: false });
    await svc.setAktif(5, true, undefined, admin);
    expect(riwayat()[0].slice(4, 7)).toEqual(['AKTIF_KEMBALI', 'NONAKTIF', 'APPROVED']);
  });
});

describe('AkunAdminService.hapus', () => {
  it('menghapus: dianonimkan lewat AccountDeletionService, riwayat menyimpan nama & alasan', async () => {
    const { svc, riwayat, deletion } = build({ ...romo, role_code: 'UMAT' });
    await svc.hapus(5, 'Akun ganda', admin);
    expect(deletion.deleteByAdmin).toHaveBeenCalledWith(5);
    expect(riwayat()[0]).toEqual([5, 'Rm. Paulus', 'UMAT', 'Paroki St. Yosef · KAJ', 'HAPUS', 'APPROVED', 'DIHAPUS', 'Akun ganda', 1, DETAIL]);
  });

  it('alasan wajib, akun admin & akun sendiri tidak bisa dihapus', async () => {
    await expect(build(romo).svc.hapus(5, '  ', admin)).rejects.toThrow(BadRequestException);
    await expect(build({ ...romo, role_code: 'ADMIN' }).svc.hapus(5, 'x', admin)).rejects.toThrow(ForbiddenException);
    await expect(build(romo).svc.hapus(1, 'x', admin)).rejects.toThrow(ForbiddenException);
  });
});

describe('samarkanNomor', () => {
  it('menyisakan 4 angka depan & belakang; nomor tidak wajar tidak ditampilkan', () => {
    expect(samarkanNomor('6281234567890')).toBe('0812****7890');
    expect(samarkanNomor('081234567890')).toBe('0812****7890');
    expect(samarkanNomor('123')).toBeNull();
    expect(samarkanNomor(null)).toBeNull();
  });
});
