import { BadRequestException } from '@nestjs/common';
import { assertSatuKetuaRomo, isKetuaRomoPosition } from './ketua-romo-guard';

const Y = new Date().getFullYear();

function setup(current: Record<string, unknown> | null, others: Array<{ id: number; full_name: string }> = []) {
  const query = jest.fn(async (sql: string, _params?: unknown[]) => (sql.includes('WHERE u.id = $1') ? (current ? [current] : []) : others));
  return { query, otherCalls: () => query.mock.calls.filter(([sql]) => !sql.includes('WHERE u.id = $1')) };
}

const ketuaParoki = {
  role_code: 'ROMO_PAROKI', account_status: 'APPROVED', is_active: true, paroki_id: 7, ordo_id: null,
  romo_position: 'Kepala Romo Paroki', is_jabatan_active: true, jabatan_end_year: Y + 2, jabatan_end_date: null,
};

describe('isKetuaRomoPosition', () => {
  it('mengenali semua penamaan Ketua', () => {
    for (const p of ['KETUA_ROMO', 'Kepala Romo Paroki', 'Ketua Romo Ordo', 'Superior']) expect(isKetuaRomoPosition(p)).toBe(true);
    for (const p of ['ROMO_BIASA', 'Romo Paroki', 'Romo Ordo', '', null]) expect(isKetuaRomoPosition(p)).toBe(false);
  });
});

describe('assertSatuKetuaRomo', () => {
  it('menolak Ketua kedua di paroki yang sama', async () => {
    const { query, otherCalls } = setup(ketuaParoki, [{ id: 9, full_name: 'Rm. Andreas' }]);
    await expect(assertSatuKetuaRomo(query, 5)).rejects.toThrow(BadRequestException);
    await expect(assertSatuKetuaRomo(query, 5)).rejects.toThrow(/Paroki ini sudah memiliki Ketua Romo Paroki aktif \(Rm\. Andreas\)/);
    const [sql, params] = otherCalls()[0];
    expect(sql).toContain('p.paroki_id = $1');
    expect(params).toEqual([7, 'ROMO_PAROKI', 5]);
  });

  it('menolak Ketua kedua di ordo yang sama (termasuk ordo di romo_profiles)', async () => {
    const { query, otherCalls } = setup({ ...ketuaParoki, role_code: 'ROMO_ORDO', paroki_id: null, ordo_id: 3, romo_position: 'Ketua Romo Ordo' }, [{ id: 9, full_name: 'Rm. B' }]);
    await expect(assertSatuKetuaRomo(query, 5)).rejects.toThrow(/Ordo ini sudah memiliki Ketua Romo Ordo aktif/);
    const [sql, params] = otherCalls()[0];
    expect(sql).toContain('romo_profiles');
    expect(params).toEqual([3, 'ROMO_ORDO', 5]);
  });

  it('lolos bila belum ada Ketua lain', async () => {
    const { query } = setup(ketuaParoki, []);
    await expect(assertSatuKetuaRomo(query, 5)).resolves.toBeUndefined();
  });

  it('memakai nilai baru dari perubahan (pindah paroki / jadi Ketua)', async () => {
    const { query, otherCalls } = setup({ ...ketuaParoki, romo_position: 'Romo Paroki' }, [{ id: 9, full_name: 'X' }]);
    await expect(assertSatuKetuaRomo(query, 5, { romoPosition: 'Kepala Romo Paroki', parokiId: '12' })).rejects.toThrow();
    expect(otherCalls()[0][1]).toEqual([12, 'ROMO_PAROKI', 5]);
  });

  it('tidak memeriksa bila hasil akhirnya bukan Ketua yang berlaku', async () => {
    const cases: Array<[Record<string, unknown>, Record<string, unknown>]> = [
      [ketuaParoki, { romoPosition: 'Romo Paroki' }],
      [ketuaParoki, { isJabatanActive: false }],
      [ketuaParoki, { accountStatus: 'REJECTED' }],
      [ketuaParoki, { jabatanEndYear: Y - 1 }],
      [{ ...ketuaParoki, jabatan_end_year: null, jabatan_end_date: `31/12/${Y - 1}` }, {}],
      [{ ...ketuaParoki, is_active: false }, {}],
      [{ ...ketuaParoki, role_code: 'UMAT' }, {}],
      [{ ...ketuaParoki, paroki_id: null }, {}],
    ];
    for (const [cur, change] of cases) {
      const { query, otherCalls } = setup(cur, [{ id: 9, full_name: 'X' }]);
      await expect(assertSatuKetuaRomo(query, 5, change as any)).resolves.toBeUndefined();
      expect(otherCalls()).toHaveLength(0);
    }
  });

  it('pendaftar Ketua yang masih menunggu tetap diperiksa walau flag jabatan belum aktif', async () => {
    const { query } = setup({ ...ketuaParoki, account_status: 'PENDING_APPROVAL', is_jabatan_active: false }, [{ id: 9, full_name: 'X' }]);
    await expect(assertSatuKetuaRomo(query, 5)).rejects.toThrow(BadRequestException);
  });

  it('menyetujui (status APPROVED + jabatan aktif) diperiksa', async () => {
    const { query } = setup({ ...ketuaParoki, account_status: 'PENDING_APPROVAL', is_jabatan_active: false }, [{ id: 9, full_name: 'X' }]);
    await expect(assertSatuKetuaRomo(query, 5, { accountStatus: 'APPROVED', isJabatanActive: true })).rejects.toThrow();
  });

  it('Ketua lain dihitung hanya bila disetujui, aktif, dan jabatannya belum berakhir', async () => {
    const { query, otherCalls } = setup(ketuaParoki, []);
    await assertSatuKetuaRomo(query, 5);
    const sql = otherCalls()[0][0];
    expect(sql).toContain("u.account_status = 'APPROVED'");
    expect(sql).toContain('u.is_active IS NOT FALSE');
    expect(sql).toContain('p.is_jabatan_active IS NOT FALSE');
    expect(sql).toContain('jabatan_end_date');
  });
});
