import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export type PendatangVisit = {
  id: string;
  tanggal: string;
  provinsi: string | null;
  kota: string | null;
  alamat: string;
  deleted: boolean;
};
export type PendatangVisitInput = {
  tanggal?: string;
  provinsi?: string | null;
  kota?: string | null;
  alamat?: string;
};

const CLIENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Riwayat Kunjungan Umat Pendatang milik akun yang sedang masuk (identitas selalu dari token). */
@Injectable()
export class PendatangVisitsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  private assertId(clientId: string) {
    if (!CLIENT_ID.test(clientId))
      throw new BadRequestException('ID kunjungan tidak valid.');
  }

  async list(userId: number): Promise<PendatangVisit[]> {
    const rows = await this.ds.query(
      `SELECT client_id, visit_date, provinsi, kota, alamat, deleted_at IS NOT NULL AS deleted
         FROM pendatang_visits WHERE user_id = $1 ORDER BY created_at DESC, id DESC`,
      [userId],
    );
    return rows.map((r: any) => ({
      id: r.client_id,
      tanggal: r.visit_date,
      provinsi: r.provinsi,
      kota: r.kota,
      alamat: r.alamat,
      deleted: !!r.deleted,
    }));
  }

  /** Simpan atau perbarui satu kunjungan. Kunjungan yang sudah dihapus tetap terhapus. */
  async upsert(userId: number, clientId: string, dto: PendatangVisitInput) {
    this.assertId(clientId);
    const cut = (v: unknown, n: number) =>
      v == null ? null : String(v).trim().slice(0, n);
    await this.ds.query(
      `INSERT INTO pendatang_visits (user_id, client_id, visit_date, provinsi, kota, alamat)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, client_id) DO UPDATE
         SET visit_date = EXCLUDED.visit_date, provinsi = COALESCE(EXCLUDED.provinsi, pendatang_visits.provinsi),
             kota = COALESCE(EXCLUDED.kota, pendatang_visits.kota), alamat = EXCLUDED.alamat`,
      [
        userId,
        clientId,
        cut(dto.tanggal, 40) ?? '',
        cut(dto.provinsi, 150),
        cut(dto.kota, 150),
        cut(dto.alamat, 500) ?? '',
      ],
    );
    return { ok: true };
  }

  /** Tandai terhapus (juga bila belum pernah tersimpan) agar tidak dimunculkan lagi di HP mana pun. */
  async remove(userId: number, clientId: string) {
    this.assertId(clientId);
    await this.ds.query(
      `INSERT INTO pendatang_visits (user_id, client_id, deleted_at) VALUES ($1, $2, now())
       ON CONFLICT (user_id, client_id) DO UPDATE SET deleted_at = COALESCE(pendatang_visits.deleted_at, now())`,
      [userId, clientId],
    );
    return { ok: true };
  }
}
