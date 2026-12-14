import { alasanBerakhir, endDateIso, KetuaSnapshot, setelahPerubahanRomo, todayWib, turunkanKetuaBerakhir } from './ketua-romo-history';

const ketua = (over: Partial<KetuaSnapshot> = {}): KetuaSnapshot => ({
  user_id: 5, role_code: 'ROMO_PAROKI', account_status: 'APPROVED', is_active: true,
  paroki_id: 7, paroki_name: 'Paroki St. Yosef', ordo_id: null, ordo_name: null, romo_position: 'Kepala Romo Paroki',
  jabatan_start_year: 2024, jabatan_end_year: 2027, jabatan_start_date: '01/01/2024', jabatan_end_date: '31/12/2027',
  is_jabatan_active: true, ...over,
});

/** DataSource palsu: SELECT snapshot mengembalikan `rows`, perintah lain dicatat. */
function fakeDs(rows: KetuaSnapshot[]) {
  const writes: Array<[string, unknown[]]> = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FROM auth_users u')) return rows;
    writes.push([sql, params]);
    return [];
  });
  const ds: any = { query, transaction: async (fn: (m: any) => Promise<void>) => fn({ query }) };
  const inserts = () => writes.filter(([sql]) => sql.includes('INSERT INTO romo_ketua_history'));
  const demotes = () => writes.filter(([sql]) => sql.includes("romo_position = 'ROMO_BIASA'"));
  return { ds, inserts, demotes };
}

describe('endDateIso', () => {
  it('membaca dd/mm/yyyy, yyyy-mm-dd, atau tahun saja', () => {
    expect(endDateIso({ jabatan_end_date: '5/3/2026', jabatan_end_year: null })).toBe('2026-03-05');
    expect(endDateIso({ jabatan_end_date: '2026-03-05', jabatan_end_year: null })).toBe('2026-03-05');
    expect(endDateIso({ jabatan_end_date: null, jabatan_end_year: 2025 })).toBe('2025-12-31');
    expect(endDateIso({ jabatan_end_date: null, jabatan_end_year: null })).toBeNull();
  });
});

describe('alasanBerakhir', () => {
  it('masih menjabat sampai akhir hari tanggal selesai', () => {
    expect(alasanBerakhir(ketua({ jabatan_end_date: '14/12/2026' }), '2026-12-14')).toBeNull();
    expect(alasanBerakhir(ketua({ jabatan_end_date: '14/12/2026' }), '2026-12-15')).toBe('MASA_BERAKHIR');
  });
  it('dinonaktifkan admin sebelum masanya habis', () => {
    expect(alasanBerakhir(ketua({ is_jabatan_active: false }), '2026-12-14')).toBe('DINONAKTIFKAN');
  });
  it('tanpa tanggal selesai dan aktif = tetap menjabat', () => {
    expect(alasanBerakhir(ketua({ jabatan_end_date: null, jabatan_end_year: null, is_jabatan_active: null }), '2026-12-14')).toBeNull();
  });
});

describe('todayWib', () => {
  it('memakai tanggal WIB (UTC+7)', () => {
    expect(todayWib(new Date('2026-12-14T17:30:00Z'))).toBe('2026-12-15');
    expect(todayWib(new Date('2026-12-14T16:59:00Z'))).toBe('2026-12-14');
  });
});

describe('turunkanKetuaBerakhir', () => {
  it('hanya Ketua yang masanya habis/dinonaktifkan yang dijadikan Romo biasa, dengan riwayat', async () => {
    const habis = ketua({ user_id: 1, jabatan_end_date: '30/06/2026' });
    const nonaktif = ketua({ user_id: 2, role_code: 'ROMO_ORDO', paroki_id: null, ordo_id: 3, ordo_name: 'SVD', is_jabatan_active: false });
    const aktif = ketua({ user_id: 3 });
    const { ds, inserts, demotes } = fakeDs([habis, nonaktif, aktif]);
    expect(await turunkanKetuaBerakhir(ds, '2026-12-14')).toBe(2);
    expect(inserts().map(([, p]) => [p[0], p[11]])).toEqual([[1, 'MASA_BERAKHIR'], [2, 'DINONAKTIFKAN']]);
    expect(demotes().map(([, p]) => p[0])).toEqual([1, 2]);
    // Ketua ordo: paroki tidak ikut dicatat, ordo dicatat
    const ordoRow = inserts()[1][1];
    expect(ordoRow.slice(2, 6)).toEqual([null, null, 3, 'SVD']);
  });
});

describe('setelahPerubahanRomo', () => {
  it('bukan Ketua sebelumnya: tidak melakukan apa-apa', async () => {
    const { ds, inserts } = fakeDs([ketua()]);
    await setelahPerubahanRomo(ds, ketua({ romo_position: 'ROMO_BIASA' }), 1);
    await setelahPerubahanRomo(ds, ketua({ account_status: 'PENDING_APPROVAL' }), 1);
    await setelahPerubahanRomo(ds, null, 1);
    expect(inserts()).toHaveLength(0);
  });

  it('admin mengganti jadi Romo biasa: jabatan lama dicatat (tanpa ubah profil lagi)', async () => {
    const before = ketua();
    const { ds, inserts, demotes } = fakeDs([ketua({ romo_position: 'Romo Paroki', jabatan_end_date: null, jabatan_end_year: null })]);
    await setelahPerubahanRomo(ds, before, 99);
    expect(inserts()).toHaveLength(1);
    expect(inserts()[0][1][10]).toBe('31/12/2027');
    expect(inserts()[0][1].slice(11)).toEqual(['DIGANTI_ROMO_BIASA', 99]);
    expect(demotes()).toHaveLength(0);
  });

  it('admin mengisi tanggal selesai yang sudah lewat: langsung jadi Romo biasa', async () => {
    const { ds, inserts, demotes } = fakeDs([ketua({ jabatan_end_date: '01/01/2020', jabatan_end_year: 2020, is_jabatan_active: false })]);
    await setelahPerubahanRomo(ds, ketua(), 99);
    expect(inserts()[0][1].slice(11)).toEqual(['MASA_BERAKHIR', 99]);
    expect(demotes()).toHaveLength(1);
  });

  it('akun tidak lagi disetujui: jabatan ditutup', async () => {
    const { ds, inserts, demotes } = fakeDs([ketua({ account_status: 'REJECTED', is_jabatan_active: false })]);
    await setelahPerubahanRomo(ds, ketua(), 99);
    expect(inserts()[0][1][11]).toBe('AKUN_TIDAK_AKTIF');
    expect(demotes()).toHaveLength(1);
  });

  it('Ketua pindah paroki: jabatan di paroki lama dicatat, tetap Ketua di tempat baru', async () => {
    const { ds, inserts, demotes } = fakeDs([ketua({ paroki_id: 8, paroki_name: 'Paroki Baru' })]);
    await setelahPerubahanRomo(ds, ketua(), 99);
    expect(inserts()).toHaveLength(1);
    expect(inserts()[0][1].slice(2, 4)).toEqual([7, 'Paroki St. Yosef']);
    expect(inserts()[0][1][11]).toBe('PINDAH_TEMPAT');
    expect(demotes()).toHaveLength(0);
  });

  it('Ketua masih menjabat tanpa perubahan jabatan: tidak dicatat', async () => {
    const { ds, inserts } = fakeDs([ketua()]);
    await setelahPerubahanRomo(ds, ketua(), 5);
    expect(inserts()).toHaveLength(0);
  });
});
