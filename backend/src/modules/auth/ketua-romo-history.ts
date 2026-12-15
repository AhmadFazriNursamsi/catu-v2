import { DataSource } from 'typeorm';
import { isKetuaRomoPosition } from './ketua-romo-guard';

/** Alasan jabatan Ketua ditutup (disimpan di romo_ketua_history.ended_reason). */
export type AlasanAkhirKetua =
  | 'MASA_BERAKHIR' // tanggal/tahun selesai jabatan sudah lewat
  | 'DINONAKTIFKAN' // jabatan dimatikan admin sebelum masanya habis
  | 'DIAKHIRI_ADMIN' // admin menekan tombol "Akhiri Jabatan"
  | 'DIGANTI_ROMO_BIASA' // admin mengubah jabatan menjadi Romo biasa
  | 'PINDAH_TEMPAT' // Ketua dipindah ke paroki/ordo lain
  | 'AKUN_TIDAK_AKTIF' // akun tidak lagi disetujui, atau peran bukan Romo lagi
  ;

export interface KetuaSnapshot {
  user_id: number;
  role_code: string;
  account_status: string;
  is_active: boolean | null;
  paroki_id: number | null;
  paroki_name: string | null;
  ordo_id: number | null;
  ordo_name: string | null;
  romo_position: string | null;
  jabatan_start_year: number | null;
  jabatan_end_year: number | null;
  jabatan_start_date: string | null;
  jabatan_end_date: string | null;
  is_jabatan_active: boolean | null;
  // dipakai riwayat Pengurus / Koordinator
  pengurus_position?: string | null;
  keuskupan_id?: number | null;
  keuskupan_name?: string | null;
  lingkungan_id?: number | null;
  lingkungan_name?: string | null;
}

export const SNAPSHOT_SQL = `
  SELECT u.id AS user_id, r.code AS role_code, u.account_status, u.is_active,
         p.paroki_id, pk.name AS paroki_name, p.ordo_id, o.name AS ordo_name, p.romo_position,
         p.jabatan_start_year, p.jabatan_end_year, p.jabatan_start_date, p.jabatan_end_date, p.is_jabatan_active,
         p.pengurus_position, p.keuskupan_id, ks.name AS keuskupan_name, p.lingkungan_id, lk.name AS lingkungan_name
  FROM auth_users u
  JOIN roles r ON r.id = u.role_id
  LEFT JOIN user_profiles p ON p.user_id = u.id
  LEFT JOIN paroki pk ON pk.id = p.paroki_id
  LEFT JOIN ordo o ON o.id = p.ordo_id
  LEFT JOIN keuskupan ks ON ks.id = p.keuskupan_id
  LEFT JOIN lingkungan lk ON lk.id = p.lingkungan_id`;

const isRomoRole = (role: unknown) => role === 'ROMO_PAROKI' || role === 'ROMO_ORDO';

/** Ketua Romo yang sedang menjabat (akun disetujui). Pendaftar Ketua yang masih menunggu tidak dihitung. */
export function isKetuaMenjabat(s: KetuaSnapshot | null | undefined): s is KetuaSnapshot {
  return !!s && isRomoRole(s.role_code) && String(s.account_status).toUpperCase() === 'APPROVED' && isKetuaRomoPosition(s.romo_position);
}

/** Tanggal hari ini (WIB) sebagai yyyy-mm-dd. */
export function todayWib(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Tanggal selesai jabatan sebagai yyyy-mm-dd: dari 'dd/mm/yyyy', 'yyyy-mm-dd', atau tahun saja (31 Des). */
export function endDateIso(s: Pick<KetuaSnapshot, 'jabatan_end_date' | 'jabatan_end_year'>): string | null {
  const d = String(s.jabatan_end_date ?? '').trim();
  let m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const y = parseInt(String(s.jabatan_end_year ?? ''), 10);
  return isNaN(y) ? null : `${y}-12-31`;
}

/** Alasan berakhir untuk Ketua yang masih tercatat Ketua, atau null bila jabatannya masih berlaku. */
export function alasanBerakhir(s: KetuaSnapshot, today = todayWib()): 'MASA_BERAKHIR' | 'DINONAKTIFKAN' | null {
  const end = endDateIso(s);
  if (end && end < today) return 'MASA_BERAKHIR'; // berlaku sampai akhir hari tanggal selesai
  if (s.is_jabatan_active === false) return 'DINONAKTIFKAN';
  return null;
}

export async function snapshotRomo(ds: DataSource, userId: number): Promise<KetuaSnapshot | null> {
  const rows = await ds.query(`${SNAPSHOT_SQL} WHERE u.id = $1`, [userId]);
  return rows[0] ?? null;
}

async function catatRiwayat(q: (sql: string, p: unknown[]) => Promise<any>, s: KetuaSnapshot, alasan: AlasanAkhirKetua, actorId: number | null) {
  await q(
    `INSERT INTO romo_ketua_history (user_id, role_code, paroki_id, paroki_name, ordo_id, ordo_name, romo_position,
       jabatan_start_year, jabatan_end_year, jabatan_start_date, jabatan_end_date, ended_reason, ended_by_user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [
      s.user_id, s.role_code, s.role_code === 'ROMO_PAROKI' ? s.paroki_id : null, s.role_code === 'ROMO_PAROKI' ? s.paroki_name : null,
      s.role_code === 'ROMO_ORDO' ? s.ordo_id : null, s.role_code === 'ROMO_ORDO' ? s.ordo_name : null, s.romo_position,
      s.jabatan_start_year, s.jabatan_end_year, s.jabatan_start_date, s.jabatan_end_date, alasan, actorId,
    ],
  );
}

/** Catat riwayat lalu jadikan Romo biasa (masa jabatan dikosongkan; riwayat menyimpan salinannya). */
export async function tutupJabatanKetua(ds: DataSource, s: KetuaSnapshot, alasan: AlasanAkhirKetua, actorId: number | null = null): Promise<void> {
  await ds.transaction(async (m) => {
    await catatRiwayat((sql, p) => m.query(sql, p), s, alasan, actorId);
    await m.query(
      `UPDATE user_profiles SET romo_position = 'ROMO_BIASA', is_jabatan_active = NULL,
         jabatan_start_year = NULL, jabatan_end_year = NULL, jabatan_start_date = NULL, jabatan_end_date = NULL, updated_at = NOW()
       WHERE user_id = $1`,
      [s.user_id],
    );
  });
}

/**
 * Dipanggil setelah admin/pengguna mengubah profil, status, atau peran.
 * `before` = keadaan sebelum perubahan. Bila saat itu ia Ketua yang menjabat dan sekarang tidak lagi,
 * jabatan lamanya dicatat; bila masih tercatat Ketua tetapi jabatannya sudah berakhir, ia langsung dijadikan Romo biasa.
 */
export async function setelahPerubahanRomo(ds: DataSource, before: KetuaSnapshot | null, actorId: number | null): Promise<void> {
  if (!isKetuaMenjabat(before)) return;
  const after = await snapshotRomo(ds, before.user_id);
  if (!after) return;

  if (!isRomoRole(after.role_code) || String(after.account_status).toUpperCase() !== 'APPROVED') {
    await tutupJabatanKetua(ds, { ...before, ...pickJabatan(after, before) }, 'AKUN_TIDAK_AKTIF', actorId);
    return;
  }
  if (!isKetuaRomoPosition(after.romo_position)) {
    // Sudah diganti jadi Romo biasa oleh admin: cukup catat jabatan lamanya.
    await catatRiwayat((sql, p) => ds.query(sql, p), before, 'DIGANTI_ROMO_BIASA', actorId);
    return;
  }
  const pindah = after.role_code !== before.role_code ||
    (after.role_code === 'ROMO_PAROKI' ? String(after.paroki_id) !== String(before.paroki_id) : String(after.ordo_id) !== String(before.ordo_id));
  if (pindah) await catatRiwayat((sql, p) => ds.query(sql, p), before, 'PINDAH_TEMPAT', actorId);

  const alasan = alasanBerakhir(after);
  if (alasan) await tutupJabatanKetua(ds, after, alasan, actorId);
}

/** Masa jabatan terbaru (mis. admin baru saja mengisi tanggal selesai) dipakai untuk riwayat. */
function pickJabatan(after: KetuaSnapshot, before: KetuaSnapshot): Partial<KetuaSnapshot> {
  return {
    jabatan_start_year: after.jabatan_start_year ?? before.jabatan_start_year,
    jabatan_end_year: after.jabatan_end_year ?? before.jabatan_end_year,
    jabatan_start_date: after.jabatan_start_date ?? before.jabatan_start_date,
    jabatan_end_date: after.jabatan_end_date ?? before.jabatan_end_date,
  };
}

/** Penurunan otomatis: semua Ketua yang menjabat tetapi masanya sudah habis / dinonaktifkan. */
export async function turunkanKetuaBerakhir(ds: DataSource, today = todayWib()): Promise<number> {
  const rows: KetuaSnapshot[] = await ds.query(
    `${SNAPSHOT_SQL}
     WHERE r.code IN ('ROMO_PAROKI', 'ROMO_ORDO') AND u.account_status = 'APPROVED' AND u.is_active IS NOT FALSE
       AND (p.romo_position = 'KETUA_ROMO' OR UPPER(p.romo_position) LIKE '%KETUA%' OR UPPER(p.romo_position) LIKE '%KEPALA%' OR UPPER(p.romo_position) LIKE '%SUPERIOR%')`,
  );
  let n = 0;
  for (const s of rows) {
    const alasan = alasanBerakhir(s, today);
    if (!alasan) continue;
    await tutupJabatanKetua(ds, s, alasan, null);
    n++;
  }
  return n;
}
