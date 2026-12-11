import { BadRequestException } from '@nestjs/common';
import { PendatangVisitsService } from './pendatang-visits.service';

describe('PendatangVisitsService', () => {
  const make = (rows: any[] = []) => {
    const ds: any = { query: jest.fn().mockResolvedValue(rows) };
    return { ds, svc: new PendatangVisitsService(ds) };
  };

  it('hanya membaca kunjungan milik akun sendiri dan memetakan kolom', async () => {
    const { ds, svc } = make([
      {
        client_id: 'kunj_1',
        visit_date: '11 Desember 2026',
        provinsi: null,
        kota: 'KAB BEKASI',
        alamat: 'bek',
        deleted: false,
      },
    ]);
    expect(await svc.list(7)).toEqual([
      {
        id: 'kunj_1',
        tanggal: '11 Desember 2026',
        provinsi: null,
        kota: 'KAB BEKASI',
        alamat: 'bek',
        deleted: false,
      },
    ]);
    expect(ds.query.mock.calls[0][1]).toEqual([7]);
  });

  it('menyimpan dengan user dari token dan memotong teks panjang', async () => {
    const { ds, svc } = make();
    await svc.upsert(7, 'kunj_1796874166681', {
      tanggal: '11 Desember 2026',
      kota: 'KAB BEKASI',
      alamat: 'x'.repeat(600),
    });
    const params = ds.query.mock.calls[0][1];
    expect(params[0]).toBe(7);
    expect(params[1]).toBe('kunj_1796874166681');
    expect(params[5].length).toBe(500);
  });

  it('menolak ID kunjungan tidak wajar', async () => {
    const { svc } = make();
    await expect(svc.upsert(7, "kunj_1'; DROP", {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(svc.remove(7, '')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('hapus menandai deleted_at, termasuk bila belum pernah tersimpan', async () => {
    const { ds, svc } = make();
    await svc.remove(7, 'kunj_2');
    expect(ds.query.mock.calls[0][0]).toContain('deleted_at');
    expect(ds.query.mock.calls[0][1]).toEqual([7, 'kunj_2']);
  });
});
