import { BadRequestException } from '@nestjs/common';
import { effectiveRole } from './registration-rules';

type Query = (sql: string, params?: unknown[]) => Promise<any[]>;

/** Perubahan yang akan disimpan; field `undefined` = pakai nilai yang sekarang di database. */
export interface PengurusChange {
  roleCode?: string;
  accountStatus?: string;
  lingkunganId?: number | string | null;
  pengurusPosition?: string | null;
  isJabatanActive?: boolean | null;
  jabatanEndYear?: number | string | null;
  jabatanEndDate?: string | null;
}

/** Kunci jabatan pengurus: Ketua (bukan Wakil), Wakil, Sekretaris, Bendahara; lainnya nama jabatan apa adanya. */
export function jabatanPengurusKey(pos: unknown): string | null {
  const p = String(pos ?? '').trim().toUpperCase();
  if (!p || p.includes('KOORDINATOR')) return null;
  if (p.includes('WAKIL')) return 'WAKIL';
  if (p.includes('KETUA')) return 'KETUA';
  if (p.includes('SEKRETARIS')) return 'SEKRETARIS';
  if (p.includes('BENDAHARA')) return 'BENDAHARA';
  return p;
}

export const isPengurusAkun = (role: unknown, pos: unknown) =>
  effectiveRole(String(role ?? ''), pos as string) === 'PENGURUS_LINGKUNGAN' && jabatanPengurusKey(pos) !== null;
export const isKoordinatorAkun = (role: unknown, pos: unknown) => effectiveRole(String(role ?? ''), pos as string) === 'KOORDINATOR';

const STATUS_BERLAKU = ['APPROVED', 'PENDING_APPROVAL'];
const pick = <T>(next: T | undefined, cur: T) => (next !== undefined ? next : cur);

function endYearOf(endYear: unknown, endDate: unknown): number | null {
  const y = parseInt(String(endYear ?? ''), 10);
  if (!isNaN(y)) return y;
  const m = String(endDate ?? '').match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : null;
}

/**
 * Penjaga "hanya 1 orang per jabatan pengurus di satu lingkungan" (Ketua/Wakil/Sekretaris/Bendahara).
 * Yang dihitung: pengurus lain yang akunnya disetujui & aktif, jabatannya aktif, dan belum berakhir.
 * Lolos tanpa memeriksa bila hasil akhirnya bukan pengurus yang menjabat (mis. jabatannya sedang diakhiri).
 */
export async function assertSatuJabatanPengurus(query: Query, userId: number, change: PengurusChange = {}): Promise<void> {
  const rows = await query(
    `SELECT r.code AS role_code, u.account_status, u.is_active, p.lingkungan_id, p.pengurus_position,
            p.is_jabatan_active, p.jabatan_end_year, p.jabatan_end_date
     FROM auth_users u JOIN roles r ON r.id = u.role_id LEFT JOIN user_profiles p ON p.user_id = u.id
     WHERE u.id = $1`,
    [userId],
  );
  const cur = rows[0] ?? {};
  const role = pick(change.roleCode, cur.role_code);
  const pos = pick(change.pengurusPosition, cur.pengurus_position);
  if (!isPengurusAkun(role, pos)) return;
  const status = String(pick(change.accountStatus, cur.account_status) ?? '').toUpperCase();
  if (!STATUS_BERLAKU.includes(status)) return;
  if (cur.is_active === false) return;
  if (status === 'APPROVED' && pick(change.isJabatanActive, cur.is_jabatan_active) === false) return;
  const endY = endYearOf(pick(change.jabatanEndYear, cur.jabatan_end_year), pick(change.jabatanEndDate, cur.jabatan_end_date));
  if (endY !== null && endY < new Date().getFullYear()) return;
  const lingkunganId = parseInt(String(pick(change.lingkunganId, cur.lingkungan_id) ?? ''), 10);
  if (isNaN(lingkunganId) || lingkunganId <= 0) return;

  const key = jabatanPengurusKey(pos);
  const others = await query(
    `SELECT u.id, p.full_name, p.pengurus_position, r.code AS role_code
     FROM user_profiles p JOIN auth_users u ON u.id = p.user_id JOIN roles r ON r.id = u.role_id
     WHERE p.lingkungan_id = $1 AND u.id <> $2
       AND u.account_status = 'APPROVED' AND u.is_active IS NOT FALSE
       AND COALESCE(TRIM(p.pengurus_position), '') <> ''
       AND p.is_jabatan_active IS NOT FALSE
       AND COALESCE(p.jabatan_end_year, NULLIF(substring(p.jabatan_end_date from '(\\d{4})'), '')::int, 9999) >= EXTRACT(YEAR FROM CURRENT_DATE)::int`,
    [lingkunganId, userId],
  );
  const sama = others.find((o) => isPengurusAkun(o.role_code, o.pengurus_position) && jabatanPengurusKey(o.pengurus_position) === key);
  if (!sama) return;
  throw new BadRequestException(
    `Jabatan ${String(pos).trim()} di lingkungan ini sudah dipegang ${sama.full_name || 'pengurus lain'} (${sama.pengurus_position}). ` +
      `Hanya boleh 1 orang per jabatan dalam satu lingkungan. Akhiri dulu jabatan yang lama.`,
  );
}
