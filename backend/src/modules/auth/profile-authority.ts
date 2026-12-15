import { ADMIN_ROLES } from '../../common/access/role-groups';

/** Field yang hanya boleh diubah Admin. Peran & jabatan pengguna ditetapkan lewat pendaftaran dan persetujuan. */
const ADMIN_ONLY_FIELDS = [
  'roleCode', 'role_code', 'pengurusPosition', 'pengurus_position', 'romoPosition', 'romo_position',
  'isJabatanActive', 'is_jabatan_active', 'jabatanStartYear', 'jabatan_start_year', 'jabatanEndYear', 'jabatan_end_year',
  'jabatanStartDate', 'jabatan_start_date', 'jabatanEndDate', 'jabatan_end_date',
];

/** Dibuang diam-diam (bukan ditolak): aplikasi HP selalu menyertakan roleCode saat menyimpan profil. */
export function stripAdminOnlyFields(dto: Record<string, any> | undefined): void {
  if (!dto) return;
  for (const f of ADMIN_ONLY_FIELDS) delete dto[f];
}

/**
 * Batas Admin biasa terhadap akun admin: hanya Super Admin yang boleh mengubah akun admin lain atau memberi/mencabut peran admin.
 * Mengembalikan pesan galat, atau null bila boleh.
 */
export function adminTargetError(
  actor: { sub: number | string; roleCode: string },
  target: { id: number; roleCode: string } | null,
  newRole?: string | null,
): string | null {
  if (actor.roleCode === 'SUPERADMIN' || !target) return null;
  const targetRole = (target.roleCode || '').toUpperCase();
  const wanted = (newRole || targetRole).toUpperCase();
  const targetIsAdmin = ADMIN_ROLES.includes(targetRole);
  if (targetIsAdmin && Number(target.id) !== Number(actor.sub)) return 'Akun admin lain hanya dapat diubah oleh Super Admin.';
  if (wanted !== targetRole && (targetIsAdmin || ADMIN_ROLES.includes(wanted))) return 'Peran admin hanya dapat diubah oleh Super Admin.';
  return null;
}
