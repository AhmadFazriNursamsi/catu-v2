import { DataSource } from 'typeorm';
import { alasanBerakhir, KetuaSnapshot, setelahPerubahanRomo, SNAPSHOT_SQL, snapshotRomo, todayWib } from './ketua-romo-history';
import { isKoordinatorAkun, isPengurusAkun, jabatanPengurusKey } from './pengurus-jabatan-guard';

/** Alasan jabatan Pengurus / Koordinator ditutup (pengurus_jabatan_history.ended_reason). */
export type AlasanAkhirPengurus =
  | 'MASA_BERAKHIR' // tanggal/tahun selesai jabatan sudah lewat
  | 'DINONAKTIFKAN' // jabatan dimatikan admin sebelum masanya habis
  | 'DIAKHIRI_ADMIN' // admin menekan tombol "Akhiri Jabatan"
  | 'DIGANTI_UMAT' // admin mengubahnya menjadi Umat biasa
  | 'GANTI_JABATAN' // pindah jabatan (mis. Sekretaris -> Ketua, Pengurus -> Koordinator)
  | 'PINDAH_TEMPAT' // pindah lingkungan (Pengurus) / keuskupan (Koordinator)
  | 'AKUN_TIDAK_AKTIF' // akun tidak lagi disetujui, atau peran berubah menjadi bukan Umat/Pengurus/Koordinator
  ;

export type Jenis = 'PENGURUS_LINGKUNGAN' | 'KOORDINATOR';

/** Jenis jabatan yang sedang dipegang (akun disetujui), atau null. */
export function jenisJabatan(s: KetuaSnapshot | null | undefined): Jenis | null {
  if (!s || String(s.account_status).toUpperCase() !== 'APPROVED') return null;
  if (isKoordinatorAkun(s.role_code, s.pengurus_position)) return 'KOORDINATOR';
  if (isPengurusAkun(s.role_code, s.pengurus_position)) return 'PENGURUS_LINGKUNGAN';
  return null;
}

const jabatanLabel = (s: KetuaSnapshot, jenis: Jenis) =>
  (s.pengurus_position && String(s.pengurus_position).trim()) || (jenis === 'KOORDINATOR' ? 'Koordinator' : null);

async function catatRiwayat(q: (sql: string, p: unknown[]) => Promise<any>, s: KetuaSnapshot, jenis: Jenis, alasan: AlasanAkhirPengurus, actorId: number | null) {
  const pengurus = jenis === 'PENGURUS_LINGKUNGAN';
  await q(
    `INSERT INTO pengurus_jabatan_history (user_id, role_code, jabatan, keuskupan_id, keuskupan_name, paroki_id, paroki_name,
       lingkungan_id, lingkungan_name, jabatan_start_year, jabatan_end_year, jabatan_start_date, jabatan_end_date, ended_reason, ended_by_user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [
      s.user_id, jenis, jabatanLabel(s, jenis), s.keuskupan_id ?? null, s.keuskupan_name ?? null,
      pengurus ? s.paroki_id : null, pengurus ? s.paroki_name : null,
      pengurus ? s.lingkungan_id ?? null : null, pengurus ? s.lingkungan_name ?? null : null,
      s.jabatan_start_year, s.jabatan_end_year, s.jabatan_start_date, s.jabatan_end_date, alasan, actorId,
    ],
  );
}

/** Catat riwayat lalu jadikan Umat biasa (jabatan & masa jabatan dikosongkan; wilayah keumatan tetap). */
export async function tutupJabatanPengurus(ds: DataSource, s: KetuaSnapshot, jenis: Jenis, alasan: AlasanAkhirPengurus, actorId: number | null = null): Promise<void> {
  await ds.transaction(async (m) => {
    await catatRiwayat((sql, p) => m.query(sql, p), s, jenis, alasan, actorId);
    await m.query(
      `UPDATE auth_users SET role_id = (SELECT id FROM roles WHERE code = 'UMAT'), updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND EXISTS (SELECT 1 FROM roles WHERE code = 'UMAT')`,
      [s.user_id],
    );
    await m.query(
      `UPDATE user_profiles SET pengurus_position = NULL, is_jabatan_active = NULL,
         jabatan_start_year = NULL, jabatan_end_year = NULL, jabatan_start_date = NULL, jabatan_end_date = NULL, updated_at = NOW()
       WHERE user_id = $1`,
      [s.user_id],
    );
  });
}

/**
 * Dipanggil setelah profil/status/peran diubah. `before` = keadaan sebelum perubahan.
 * Mencatat jabatan lama bila diganti / dipindah / dicabut, dan langsung menjadikan Umat bila jabatannya sudah berakhir.
 */
export async function setelahPerubahanPengurus(ds: DataSource, before: KetuaSnapshot | null, actorId: number | null): Promise<void> {
  const jenisLama = jenisJabatan(before);
  if (!before || !jenisLama) return;
  const after = await snapshotRomo(ds, before.user_id);
  if (!after) return;

  if (String(after.account_status).toUpperCase() !== 'APPROVED') {
    await tutupJabatanPengurus(ds, { ...before, ...pickJabatan(after, before) }, jenisLama, 'AKUN_TIDAK_AKTIF', actorId);
    return;
  }
  const jenisBaru = jenisJabatan(after);
  const q = (sql: string, p: unknown[]) => ds.query(sql, p);
  if (!jenisBaru) {
    const jadiUmat = String(after.role_code).toUpperCase() === 'UMAT';
    await catatRiwayat(q, before, jenisLama, jadiUmat ? 'DIGANTI_UMAT' : 'AKUN_TIDAK_AKTIF', actorId);
    return;
  }
  if (jenisBaru !== jenisLama || (jenisBaru === 'PENGURUS_LINGKUNGAN' && jabatanPengurusKey(after.pengurus_position) !== jabatanPengurusKey(before.pengurus_position))) {
    await catatRiwayat(q, before, jenisLama, 'GANTI_JABATAN', actorId);
  } else {
    const pindah = jenisBaru === 'PENGURUS_LINGKUNGAN'
      ? String(after.lingkungan_id) !== String(before.lingkungan_id)
      : String(after.keuskupan_id) !== String(before.keuskupan_id);
    if (pindah) await catatRiwayat(q, before, jenisLama, 'PINDAH_TEMPAT', actorId);
  }

  const alasan = alasanBerakhir(after);
  if (alasan) await tutupJabatanPengurus(ds, after, jenisBaru, alasan, actorId);
}

function pickJabatan(after: KetuaSnapshot, before: KetuaSnapshot): Partial<KetuaSnapshot> {
  return {
    jabatan_start_year: after.jabatan_start_year ?? before.jabatan_start_year,
    jabatan_end_year: after.jabatan_end_year ?? before.jabatan_end_year,
    jabatan_start_date: after.jabatan_start_date ?? before.jabatan_start_date,
    jabatan_end_date: after.jabatan_end_date ?? before.jabatan_end_date,
  };
}

/** Penurunan otomatis: Pengurus & Koordinator yang menjabat tetapi masanya sudah habis / dinonaktifkan. */
export async function turunkanPengurusBerakhir(ds: DataSource, today = todayWib()): Promise<number> {
  const rows: KetuaSnapshot[] = await ds.query(
    `${SNAPSHOT_SQL}
     WHERE u.account_status = 'APPROVED' AND u.is_active IS NOT FALSE
       AND (r.code IN ('PENGURUS_LINGKUNGAN', 'UMAT') OR r.code LIKE 'KOORDINATOR%')
       AND (COALESCE(TRIM(p.pengurus_position), '') <> '' OR r.code <> 'UMAT')`,
  );
  let n = 0;
  for (const s of rows) {
    const jenis = jenisJabatan(s);
    if (!jenis) continue;
    const alasan = alasanBerakhir(s, today);
    if (!alasan) continue;
    await tutupJabatanPengurus(ds, s, jenis, alasan, null);
    n++;
  }
  return n;
}

/** Satu pintu setelah perubahan akun: menutup/mencatat jabatan Ketua Romo maupun Pengurus/Koordinator. */
export async function setelahPerubahanJabatan(ds: DataSource, before: KetuaSnapshot | null, actorId: number | null): Promise<void> {
  await setelahPerubahanRomo(ds, before, actorId);
  await setelahPerubahanPengurus(ds, before, actorId);
}
