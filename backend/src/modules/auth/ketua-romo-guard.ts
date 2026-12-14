import { BadRequestException } from '@nestjs/common';

type Query = (sql: string, params?: unknown[]) => Promise<any[]>;

/** Perubahan yang akan disimpan; field `undefined` = pakai nilai yang sekarang di database. */
export interface KetuaRomoChange {
  roleCode?: string;
  accountStatus?: string;
  parokiId?: number | string | null;
  ordoId?: number | string | null;
  romoPosition?: string | null;
  isJabatanActive?: boolean | null;
  jabatanEndYear?: number | string | null;
  jabatanEndDate?: string | null;
}

const STATUS_BERLAKU = ['APPROVED', 'PENDING_APPROVAL'];

/** Ketua Romo: nilai lama 'KETUA_ROMO', label 'Kepala/Ketua Romo …', atau Superior ordo. */
export function isKetuaRomoPosition(pos: unknown): boolean {
  const p = String(pos ?? '').toUpperCase();
  return p === 'KETUA_ROMO' || p.includes('KETUA') || p.includes('KEPALA') || p.includes('SUPERIOR');
}

const KETUA_SQL = `(p.romo_position = 'KETUA_ROMO' OR UPPER(p.romo_position) LIKE '%KETUA%' OR UPPER(p.romo_position) LIKE '%KEPALA%' OR UPPER(p.romo_position) LIKE '%SUPERIOR%')`;
const JABATAN_BERLAKU_SQL = `p.is_jabatan_active IS NOT FALSE
  AND COALESCE(p.jabatan_end_year, NULLIF(substring(p.jabatan_end_date from '(\\d{4})'), '')::int, 9999) >= EXTRACT(YEAR FROM CURRENT_DATE)::int`;

function endYearOf(endYear: unknown, endDate: unknown): number | null {
  const y = parseInt(String(endYear ?? ''), 10);
  if (!isNaN(y)) return y;
  const m = String(endDate ?? '').match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : null;
}

const pick = <T>(next: T | undefined, cur: T) => (next !== undefined ? next : cur);

/**
 * Penjaga "hanya 1 Ketua Romo per paroki / per ordo": yang dihitung Ketua lain yang akunnya disetujui,
 * jabatannya aktif, dan belum berakhir. (Pendaftaran Ketua ganda yang masih menunggu sudah ditolak di register.)
 * Dipanggil sebelum perubahan disimpan; lolos tanpa query lain bila hasil akhirnya bukan Ketua yang berlaku
 * (bukan Romo, bukan Ketua, akun ditolak/nonaktif, jabatan dinonaktifkan atau sudah berakhir).
 */
export async function assertSatuKetuaRomo(query: Query, userId: number, change: KetuaRomoChange = {}): Promise<void> {
  const rows = await query(
    `SELECT r.code AS role_code, u.account_status, u.is_active, p.paroki_id, p.ordo_id, p.romo_position,
            p.is_jabatan_active, p.jabatan_end_year, p.jabatan_end_date
     FROM auth_users u JOIN roles r ON r.id = u.role_id LEFT JOIN user_profiles p ON p.user_id = u.id
     WHERE u.id = $1`,
    [userId],
  );
  const cur = rows[0] ?? {};
  const role = String(pick(change.roleCode, cur.role_code) ?? '').toUpperCase();
  if (role !== 'ROMO_PAROKI' && role !== 'ROMO_ORDO') return;
  if (!isKetuaRomoPosition(pick(change.romoPosition, cur.romo_position))) return;
  const status = String(pick(change.accountStatus, cur.account_status) ?? '').toUpperCase();
  if (!STATUS_BERLAKU.includes(status)) return;
  if (cur.is_active === false) return;
  // Pendaftar Ketua yang masih menunggu memang belum diaktifkan jabatannya (flag false sampai disetujui).
  if (status === 'APPROVED' && pick(change.isJabatanActive, cur.is_jabatan_active) === false) return;
  const endY = endYearOf(pick(change.jabatanEndYear, cur.jabatan_end_year), pick(change.jabatanEndDate, cur.jabatan_end_date));
  if (endY !== null && endY < new Date().getFullYear()) return;

  const isParoki = role === 'ROMO_PAROKI';
  const scopeId = parseInt(String(pick(isParoki ? change.parokiId : change.ordoId, isParoki ? cur.paroki_id : cur.ordo_id) ?? ''), 10);
  if (isNaN(scopeId) || scopeId <= 0) return;

  const scopeSql = isParoki
    ? 'p.paroki_id = $1'
    : '(p.ordo_id = $1 OR p.user_id IN (SELECT rp.user_id FROM romo_profiles rp WHERE rp.ordo_id = $1))';
  const other = await query(
    `SELECT u.id, p.full_name
     FROM user_profiles p JOIN auth_users u ON u.id = p.user_id JOIN roles r ON r.id = u.role_id
     WHERE ${scopeSql}
       AND r.code = $2 AND u.id <> $3
       AND u.account_status = 'APPROVED' AND u.is_active IS NOT FALSE
       AND ${KETUA_SQL}
       AND ${JABATAN_BERLAKU_SQL}
     LIMIT 1`,
    [scopeId, role, userId],
  );
  if (other.length === 0) return;

  const nama = other[0].full_name || 'Romo lain';
  const tempat = isParoki ? 'Paroki' : 'Ordo';
  throw new BadRequestException(
    `${tempat} ini sudah memiliki Ketua Romo ${tempat} aktif (${nama}). Hanya boleh ada 1 Ketua per ${tempat.toLowerCase()}. ` +
      `Nonaktifkan atau akhiri jabatan Ketua yang lama terlebih dahulu.`,
  );
}
