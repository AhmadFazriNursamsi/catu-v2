import { BadRequestException } from '@nestjs/common';
import { AuthService } from './auth.service';

/** AuthService.akhiriJabatan dengan DataSource palsu: snapshot = `row`, perintah tulis dicatat. */
function build(row: Record<string, unknown> | null) {
  const writes: Array<[string, unknown[]]> = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FROM auth_users u')) return row ? [row] : [];
    if (sql.startsWith('SELECT full_name')) return [{ full_name: 'Rm. Uji' }];
    writes.push([sql, params]);
    return [];
  });
  const svc: any = Object.create(AuthService.prototype);
  svc.dataSource = { query, transaction: async (fn: (m: any) => Promise<void>) => fn({ query }) };
  return { svc: svc as AuthService, writes };
}

const base = {
  user_id: 5, account_status: 'APPROVED', is_active: true, paroki_id: 7, paroki_name: 'P', ordo_id: null, ordo_name: null,
  jabatan_start_year: 2024, jabatan_end_year: 2028, jabatan_start_date: null, jabatan_end_date: null, is_jabatan_active: true,
  keuskupan_id: 1, keuskupan_name: 'KAJ', lingkungan_id: 4, lingkungan_name: 'L',
};

describe('akhiriJabatan', () => {
  it('Ketua Romo -> Romo biasa, riwayat DIAKHIRI_ADMIN oleh admin', async () => {
    const { svc, writes } = build({ ...base, role_code: 'ROMO_PAROKI', romo_position: 'Kepala Romo Paroki', pengurus_position: null });
    const res = await svc.akhiriJabatan('5', 1);
    expect(res.message).toMatch(/Kini menjadi Romo biasa/);
    const ins = writes.find(([sql]) => sql.includes('INSERT INTO romo_ketua_history'))!;
    expect(ins[1].slice(11)).toEqual(['DIAKHIRI_ADMIN', 1]);
    expect(writes.some(([sql]) => sql.includes("romo_position = 'ROMO_BIASA'"))).toBe(true);
  });

  it('Pengurus -> Umat, riwayat DIAKHIRI_ADMIN', async () => {
    const { svc, writes } = build({ ...base, role_code: 'PENGURUS_LINGKUNGAN', romo_position: null, pengurus_position: 'Bendahara' });
    const res = await svc.akhiriJabatan('5', 1);
    expect(res.message).toMatch(/Bendahara Rm\. Uji telah diakhiri\. Kini menjadi Umat biasa/);
    const ins = writes.find(([sql]) => sql.includes('INSERT INTO pengurus_jabatan_history'))!;
    expect(ins[1].slice(13)).toEqual(['DIAKHIRI_ADMIN', 1]);
    expect(writes.some(([sql]) => sql.includes("code = 'UMAT'"))).toBe(true);
  });

  it('Koordinator -> Umat', async () => {
    const { svc } = build({ ...base, role_code: 'KOORDINATOR', romo_position: null, pengurus_position: 'Koordinator' });
    expect((await svc.akhiriJabatan('5', 1)).message).toMatch(/Koordinator Rm\. Uji telah diakhiri/);
  });

  it('tanpa jabatan: ditolak', async () => {
    const { svc, writes } = build({ ...base, role_code: 'ROMO_PAROKI', romo_position: 'ROMO_BIASA', pengurus_position: null });
    await expect(svc.akhiriJabatan('5', 1)).rejects.toThrow(BadRequestException);
    expect(writes).toHaveLength(0);
  });
});
