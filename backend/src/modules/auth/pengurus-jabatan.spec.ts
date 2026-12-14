import { BadRequestException } from '@nestjs/common';
import { KetuaSnapshot } from './ketua-romo-history';
import { assertSatuJabatanPengurus, jabatanPengurusKey } from './pengurus-jabatan-guard';
import { jenisJabatan, setelahPerubahanPengurus, turunkanPengurusBerakhir } from './pengurus-jabatan-history';

const Y = new Date().getFullYear();

describe('jabatanPengurusKey', () => {
  it('Ketua dan Wakil Ketua dibedakan; Koordinator bukan jabatan pengurus', () => {
    expect(jabatanPengurusKey('Ketua Lingkungan')).toBe('KETUA');
    expect(jabatanPengurusKey('Wakil Ketua')).toBe('WAKIL');
    expect(jabatanPengurusKey('Sekretaris')).toBe('SEKRETARIS');
    expect(jabatanPengurusKey('bendahara')).toBe('BENDAHARA');
    expect(jabatanPengurusKey('Koordinator')).toBeNull();
    expect(jabatanPengurusKey('')).toBeNull();
  });
});

describe('assertSatuJabatanPengurus', () => {
  const me = { role_code: 'PENGURUS_LINGKUNGAN', account_status: 'APPROVED', is_active: true, lingkungan_id: 4, pengurus_position: 'Ketua Lingkungan', is_jabatan_active: true, jabatan_end_year: Y + 1, jabatan_end_date: null };
  const setup = (cur: any, others: any[]) => jest.fn(async (sql: string, _p?: unknown[]) => (sql.includes('WHERE u.id = $1') ? [cur] : others));

  it('menolak Ketua kedua di lingkungan yang sama', async () => {
    const q = setup(me, [{ id: 9, full_name: 'Bu Ani', pengurus_position: 'Ketua Lingkungan', role_code: 'PENGURUS_LINGKUNGAN' }]);
    await expect(assertSatuJabatanPengurus(q, 5)).rejects.toThrow(BadRequestException);
    await expect(assertSatuJabatanPengurus(q, 5)).rejects.toThrow(/sudah dipegang Bu Ani/);
  });

  it('Wakil Ketua tidak bentrok dengan Ketua', async () => {
    const q = setup(me, [{ id: 9, full_name: 'X', pengurus_position: 'Wakil Ketua', role_code: 'PENGURUS_LINGKUNGAN' }]);
    await expect(assertSatuJabatanPengurus(q, 5)).resolves.toBeUndefined();
  });

  it('jabatan yang sedang diakhiri / dinonaktifkan / bukan pengurus tidak diperiksa', async () => {
    for (const change of [{ isJabatanActive: false }, { jabatanEndYear: Y - 1 }, { pengurusPosition: null, roleCode: 'UMAT' }, { accountStatus: 'REJECTED' }]) {
      const q = setup(me, [{ id: 9, full_name: 'X', pengurus_position: 'Ketua', role_code: 'PENGURUS_LINGKUNGAN' }]);
      await expect(assertSatuJabatanPengurus(q, 5, change as any)).resolves.toBeUndefined();
      expect(q).toHaveBeenCalledTimes(1);
    }
  });

  it('menyetujui pendaftar (flag jabatan masih false) tetap diperiksa', async () => {
    const q = setup({ ...me, account_status: 'PENDING_APPROVAL', is_jabatan_active: false }, [{ id: 9, full_name: 'X', pengurus_position: 'Ketua', role_code: 'UMAT' }]);
    await expect(assertSatuJabatanPengurus(q, 5, { accountStatus: 'APPROVED', isJabatanActive: true })).rejects.toThrow();
  });
});

const snap = (over: Partial<KetuaSnapshot> = {}): KetuaSnapshot => ({
  user_id: 5, role_code: 'PENGURUS_LINGKUNGAN', account_status: 'APPROVED', is_active: true,
  paroki_id: 7, paroki_name: 'Paroki A', ordo_id: null, ordo_name: null, romo_position: null,
  jabatan_start_year: 2023, jabatan_end_year: 2026, jabatan_start_date: '01/01/2023', jabatan_end_date: '31/12/2026',
  is_jabatan_active: true, pengurus_position: 'Sekretaris', keuskupan_id: 1, keuskupan_name: 'KAJ', lingkungan_id: 4, lingkungan_name: 'St. Petrus',
  ...over,
});

function fakeDs(rows: KetuaSnapshot[]) {
  const writes: Array<[string, unknown[]]> = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FROM auth_users u')) return rows;
    writes.push([sql, params]);
    return [];
  });
  const ds: any = { query, transaction: async (fn: (m: any) => Promise<void>) => fn({ query }) };
  return {
    ds,
    inserts: () => writes.filter(([sql]) => sql.includes('INSERT INTO pengurus_jabatan_history')),
    keUmat: () => writes.filter(([sql]) => sql.includes("code = 'UMAT'")),
  };
}

describe('jenisJabatan', () => {
  it('mengenali Pengurus, Koordinator, dan Umat dengan jabatan', () => {
    expect(jenisJabatan(snap())).toBe('PENGURUS_LINGKUNGAN');
    expect(jenisJabatan(snap({ role_code: 'UMAT' }))).toBe('PENGURUS_LINGKUNGAN');
    expect(jenisJabatan(snap({ role_code: 'KOORDINATOR', pengurus_position: 'Koordinator' }))).toBe('KOORDINATOR');
    expect(jenisJabatan(snap({ role_code: 'UMAT', pengurus_position: null }))).toBeNull();
    expect(jenisJabatan(snap({ account_status: 'PENDING_APPROVAL' }))).toBeNull();
  });
});

describe('turunkanPengurusBerakhir', () => {
  it('Pengurus & Koordinator yang masanya habis / dinonaktifkan jadi Umat, dengan riwayat', async () => {
    const habis = snap({ user_id: 1, jabatan_end_date: '30/06/2026' });
    const koor = snap({ user_id: 2, role_code: 'KOORDINATOR', pengurus_position: 'Koordinator', is_jabatan_active: false, jabatan_end_date: null, jabatan_end_year: null });
    const aktif = snap({ user_id: 3 });
    const umat = snap({ user_id: 4, role_code: 'UMAT', pengurus_position: null, jabatan_end_date: '01/01/2020' });
    const { ds, inserts, keUmat } = fakeDs([habis, koor, aktif, umat]);
    expect(await turunkanPengurusBerakhir(ds, '2026-12-14')).toBe(2);
    expect(inserts().map(([, p]) => [p[0], p[1], p[2], p[13]])).toEqual([
      [1, 'PENGURUS_LINGKUNGAN', 'Sekretaris', 'MASA_BERAKHIR'],
      [2, 'KOORDINATOR', 'Koordinator', 'DINONAKTIFKAN'],
    ]);
    expect(keUmat().map(([, p]) => p[0])).toEqual([1, 2]);
    // Koordinator: lingkungan/paroki tidak dicatat, keuskupan dicatat
    expect(inserts()[1][1].slice(3, 9)).toEqual([1, 'KAJ', null, null, null, null]);
  });
});

describe('setelahPerubahanPengurus', () => {
  it('admin mengubah jadi Umat: jabatan lama dicatat', async () => {
    const { ds, inserts, keUmat } = fakeDs([snap({ role_code: 'UMAT', pengurus_position: null, jabatan_end_date: null })]);
    await setelahPerubahanPengurus(ds, snap(), 99);
    expect(inserts()[0][1].slice(13)).toEqual(['DIGANTI_UMAT', 99]);
    expect(inserts()[0][1][12]).toBe('31/12/2026');
    expect(keUmat()).toHaveLength(0);
  });

  it('ganti jabatan (Sekretaris -> Ketua) dicatat, tetap pengurus', async () => {
    const { ds, inserts, keUmat } = fakeDs([snap({ pengurus_position: 'Ketua Lingkungan' })]);
    await setelahPerubahanPengurus(ds, snap(), 99);
    expect(inserts().map(([, p]) => [p[2], p[13]])).toEqual([['Sekretaris', 'GANTI_JABATAN']]);
    expect(keUmat()).toHaveLength(0);
  });

  it('pindah lingkungan dicatat', async () => {
    const { ds, inserts } = fakeDs([snap({ lingkungan_id: 8 })]);
    await setelahPerubahanPengurus(ds, snap(), 99);
    expect(inserts()[0][1].slice(7, 9)).toEqual([4, 'St. Petrus']);
    expect(inserts()[0][1][13]).toBe('PINDAH_TEMPAT');
  });

  it('admin mengisi tanggal selesai yang sudah lewat: langsung jadi Umat', async () => {
    const { ds, inserts, keUmat } = fakeDs([snap({ jabatan_end_date: '01/01/2020', is_jabatan_active: false })]);
    await setelahPerubahanPengurus(ds, snap(), 99);
    expect(inserts()[0][1][13]).toBe('MASA_BERAKHIR');
    expect(keUmat()).toHaveLength(1);
  });

  it('bukan pemegang jabatan sebelumnya: tidak melakukan apa-apa', async () => {
    const { ds, inserts } = fakeDs([snap()]);
    await setelahPerubahanPengurus(ds, snap({ role_code: 'UMAT', pengurus_position: null }), 1);
    await setelahPerubahanPengurus(ds, snap({ account_status: 'PENDING_APPROVAL' }), 1);
    expect(inserts()).toHaveLength(0);
  });
});
