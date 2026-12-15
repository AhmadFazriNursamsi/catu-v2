import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AccountStatusService } from '../../common/access/account-status.service';
import { ADMIN_ROLES } from '../../common/access/role-groups';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { AccountDeletionService } from '../account/account-deletion.service';
import { isKetuaMenjabat, snapshotRomo, tutupJabatanKetua } from './ketua-romo-history';
import { jenisJabatan, tutupJabatanPengurus } from './pengurus-jabatan-history';

export type AksiAkun = 'NONAKTIF' | 'AKTIF_KEMBALI' | 'STATUS' | 'HAPUS';

const ROMO_ROLES = ['ROMO_PAROKI', 'ROMO_ORDO'];

interface InfoAkun {
  id: number;
  full_name: string | null;
  role_code: string;
  account_status: string;
  is_active: boolean | null;
  deleted_at: Date | null;
  wilayah: string | null;
  phone_number?: string | null;
  created_at?: Date | string | null;
  jabatan?: string | null;
  jumlah_permintaan?: number;
  jumlah_dilayani?: number;
}

/** Admin yang melakukan tindakan, beserta asal permintaannya untuk Log Aktivitas. */
export interface PelakuAdmin {
  sub: number;
  roleCode?: string;
  ip?: string;
  userAgent?: string;
}

/** Nomor WA untuk riwayat: cukup untuk mengenali akun, tidak bisa dipakai menghubungi (628123456789 -> 0812****6789). */
export function samarkanNomor(phone: string | null | undefined): string | null {
  const p = String(phone ?? '').replace(/\D/g, '').replace(/^62/, '0');
  return p.length < 9 ? null : `${p.slice(0, 4)}****${p.slice(-4)}`;
}

/** Rincian akun pada saat tindakan dilakukan; disimpan di riwayat karena data aslinya hilang setelah akun dihapus. */
function rincian(a: InfoAkun): Record<string, unknown> {
  return {
    nomorWa: samarkanNomor(a.phone_number),
    jabatan: a.jabatan ?? null,
    terdaftar: a.created_at ? new Date(a.created_at).toISOString() : null,
    jumlahPermintaan: Number(a.jumlah_permintaan ?? 0),
    jumlahDilayani: Number(a.jumlah_dilayani ?? 0),
  };
}

type Query = (sql: string, params?: unknown[]) => Promise<any>;

/** Catat satu baris riwayat status akun (dipakai juga dari AuthService saat status persetujuan diubah). */
export async function catatRiwayatAkun(
  query: Query,
  r: { userId: number; fullName: string | null; roleCode: string | null; wilayah?: string | null; action: AksiAkun; from?: string | null; to?: string | null; reason?: string | null; actorId?: number | null; detail?: Record<string, unknown> | null },
): Promise<void> {
  await query(
    `INSERT INTO account_status_history (user_id, full_name, role_code, wilayah, action, from_status, to_status, reason, actor_user_id, detail)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [r.userId, r.fullName, r.roleCode, r.wilayah ?? null, r.action, r.from ?? null, r.to ?? null, r.reason ?? null, r.actorId ?? null, r.detail ? JSON.stringify(r.detail) : null],
  );
}

/** Status akun yang tampil di riwayat: NONAKTIF bila dinonaktifkan, selain itu status persetujuannya. */
const statusTampil = (a: Pick<InfoAkun, 'account_status' | 'is_active'>) => (a.is_active === false ? 'NONAKTIF' : a.account_status);

/**
 * Tindakan admin atas akun: menonaktifkan Romo (pensiun) / mengaktifkan kembali, dan menghapus akun.
 * Setiap tindakan dicatat di account_status_history (+ Log Aktivitas); jabatan yang dipegang ditutup dan dicatat di riwayat jabatan.
 */
@Injectable()
export class AkunAdminService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly accounts: AccountStatusService,
    private readonly deletion: AccountDeletionService,
    private readonly activityLogs: ActivityLogsService,
  ) {}

  private q: Query = (sql, params) => this.dataSource.query(sql, params);

  async info(userId: number): Promise<InfoAkun> {
    const rows: InfoAkun[] = await this.dataSource.query(
      `SELECT u.id, p.full_name, r.code AS role_code, u.account_status, u.is_active, u.deleted_at,
              u.phone_number, u.created_at, COALESCE(NULLIF(TRIM(p.pengurus_position), ''), NULLIF(p.romo_position, 'ROMO_BIASA')) AS jabatan,
              (SELECT COUNT(*)::int FROM orders x WHERE x.user_id = u.id) AS jumlah_permintaan,
              (SELECT COUNT(*)::int FROM orders x WHERE x.accepted_romo_id = u.id) AS jumlah_dilayani,
              NULLIF(concat_ws(' · ', l.name, pk.name, o.name, k.name), '') AS wilayah
       FROM auth_users u JOIN roles r ON r.id = u.role_id
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN lingkungan l ON l.id = p.lingkungan_id
       LEFT JOIN paroki pk ON pk.id = p.paroki_id
       LEFT JOIN ordo o ON o.id = p.ordo_id
       LEFT JOIN keuskupan k ON k.id = p.keuskupan_id
       WHERE u.id = $1`,
      [userId],
    );
    const a = rows[0];
    if (!a || a.deleted_at) throw new NotFoundException('Akun tidak ditemukan.');
    return a;
  }

  /** Tutup jabatan Ketua Romo / Pengurus / Koordinator yang sedang dipegang (dicatat di riwayat jabatan). */
  private async tutupJabatan(userId: number, actorId: number): Promise<void> {
    const s = await snapshotRomo(this.dataSource, userId);
    if (isKetuaMenjabat(s)) return tutupJabatanKetua(this.dataSource, s, 'AKUN_TIDAK_AKTIF', actorId);
    const jenis = jenisJabatan(s);
    if (s && jenis) return tutupJabatanPengurus(this.dataSource, s, jenis, 'AKUN_TIDAK_AKTIF', actorId);
  }

  private async log(actor: PelakuAdmin, action: string, a: InfoAkun, description: string, ke: string, alasan: string | null) {
    // Tanpa nama, Log Aktivitas menampilkan pelakunya sebagai "System".
    const p = await this.dataSource.query('SELECT full_name FROM user_profiles WHERE user_id = $1', [actor.sub]);
    await this.activityLogs.log({
      userId: actor.sub, userName: p[0]?.full_name ?? null, userRole: actor.roleCode ?? null, action, targetEntity: 'USER', targetId: String(a.id), description,
      ipAddress: actor.ip ?? null, userAgent: actor.userAgent ?? null,
      metadata: { nama: a.full_name, peran: a.role_code, wilayah: a.wilayah, dariStatus: statusTampil(a), keStatus: ke, alasan, ...rincian(a) },
    });
  }

  /** Nonaktifkan (Romo pensiun) atau aktifkan kembali. Nonaktif: tidak bisa login/memakai aplikasi, tidak menerima pelayanan. */
  async setAktif(userId: number, aktif: boolean, reason: string | undefined, actor: PelakuAdmin) {
    const a = await this.info(userId);
    if (ADMIN_ROLES.includes(a.role_code)) throw new ForbiddenException('Akun admin tidak dapat dinonaktifkan dari sini.');
    const nama = a.full_name || 'Pengguna';
    const alasan = (reason || '').trim().slice(0, 500) || null;

    if (!aktif) {
      if (!ROMO_ROLES.includes(a.role_code)) throw new BadRequestException('Nonaktifkan akun hanya untuk Romo (mis. pensiun).');
      if (a.is_active === false) return { statusCode: 200, message: `${nama} sudah nonaktif.` };
      await this.deletion.assertNoActiveServiceFor(userId, 'menonaktifkan akun');
      await this.tutupJabatan(userId, actor.sub);
      await this.dataSource.transaction(async (m) => {
        await m.query(`UPDATE auth_users SET is_active = false, updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [userId]);
        // Undangan pelayanan yang belum dijawab dianggap ditolak agar segera dialihkan ke Romo lain.
        await m.query(
          `UPDATE order_assignments SET status = 'DECLINED', decline_reason = 'Romo dinonaktifkan', responded_at = now()
           WHERE romo_id = $1 AND status = 'WAITING'`,
          [userId],
        );
        await catatRiwayatAkun((sql, p) => m.query(sql, p), {
          userId, fullName: a.full_name, roleCode: a.role_code, wilayah: a.wilayah, action: 'NONAKTIF',
          from: statusTampil(a), to: 'NONAKTIF', reason: alasan, actorId: actor.sub, detail: rincian(a),
        });
      });
      this.accounts.invalidate(userId);
      await this.log(actor, 'DEACTIVATE_USER', a, `Menonaktifkan akun ${nama}${alasan ? ` (${alasan})` : ''}`, 'NONAKTIF', alasan);
      return { statusCode: 200, message: `Akun ${nama} dinonaktifkan. Ia tidak bisa login dan tidak menerima pelayanan lagi.` };
    }

    if (a.is_active !== false) return { statusCode: 200, message: `${nama} sudah aktif.` };
    await this.dataSource.transaction(async (m) => {
      await m.query(`UPDATE auth_users SET is_active = true, updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [userId]);
      await catatRiwayatAkun((sql, p) => m.query(sql, p), {
        userId, fullName: a.full_name, roleCode: a.role_code, wilayah: a.wilayah, action: 'AKTIF_KEMBALI',
        from: 'NONAKTIF', to: a.account_status, reason: alasan, actorId: actor.sub, detail: rincian(a),
      });
    });
    this.accounts.invalidate(userId);
    await this.log(actor, 'ACTIVATE_USER', a, `Mengaktifkan kembali akun ${nama}`, a.account_status, alasan);
    return { statusCode: 200, message: `Akun ${nama} aktif kembali.` };
  }

  /** Hapus akun pengguna (Admin & Super Admin; akun admin tidak bisa): dianonimkan seperti hapus akun sendiri; riwayat menyimpan nama, peran, dan wilayahnya. */
  async hapus(userId: number, reason: string | undefined, actor: PelakuAdmin) {
    const alasan = (reason || '').trim().slice(0, 500);
    if (!alasan) throw new BadRequestException('Alasan penghapusan wajib diisi.');
    if (userId === actor.sub) throw new ForbiddenException('Anda tidak dapat menghapus akun sendiri.');
    const a = await this.info(userId);
    if (ADMIN_ROLES.includes(a.role_code)) throw new ForbiddenException('Akun admin tidak dapat dihapus.');
    await this.deletion.assertNoActiveServiceFor(userId, 'menghapus akun');
    await this.tutupJabatan(userId, actor.sub);
    await this.deletion.deleteByAdmin(userId);
    await catatRiwayatAkun(this.q, {
      userId, fullName: a.full_name, roleCode: a.role_code, wilayah: a.wilayah, action: 'HAPUS',
      from: statusTampil(a), to: 'DIHAPUS', reason: alasan, actorId: actor.sub, detail: rincian(a),
    });
    await this.log(actor, 'DELETE_USER', a, `Menghapus akun ${a.full_name || 'Pengguna'} (${a.role_code}${a.wilayah ? `, ${a.wilayah}` : ''}) — ${alasan}`, 'DIHAPUS', alasan);
    return { statusCode: 200, message: `Akun ${a.full_name || 'Pengguna'} telah dihapus.` };
  }

  /** Riwayat status akun (terbaru dulu), opsional per pengguna. */
  async riwayat(userId?: number) {
    const rows = await this.dataSource.query(
      `SELECT h.id, h.user_id, h.full_name, h.role_code, h.wilayah, h.action, h.from_status, h.to_status, h.reason, h.detail,
              h.actor_user_id, ap.full_name AS actor_name, h.created_at
       FROM account_status_history h LEFT JOIN user_profiles ap ON ap.user_id = h.actor_user_id
       ${userId ? 'WHERE h.user_id = $1' : ''}
       ORDER BY h.created_at DESC, h.id DESC LIMIT 500`,
      userId ? [userId] : [],
    );
    return { statusCode: 200, data: rows };
  }
}
