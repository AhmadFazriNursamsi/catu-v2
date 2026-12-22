import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { FcmService } from '../../fcm.service';
import { DOCTOR_ROLES, ROMO_ROLES_KESEHATAN } from './kesehatan-rules';
import { KesehatanService, Pelaku, rowsOf } from './kesehatan.service';

/**
 * Konsultasi Kesehatan (Layanan Kesehatan Romo v2).
 * - Romo memilih dokter relawan terverifikasi mana pun (yang satu paroki / kota tampil di atas) lalu chat privat.
 * - Satu konsultasi terbuka per pasangan Romo–dokter.
 * - Selesai bila ditutup Romo/dokter, atau otomatis setelah 7 hari tanpa pesan; sesudahnya chat hanya bisa dibaca.
 * - Pengurus di wilayah Romo diberi tahu saat konsultasi dimulai & selesai, tanpa isi chat.
 */
export type KonsultasiStatus = 'OPEN' | 'CLOSED' | 'AUTO_CLOSED';
export type KonsultasiViewer = 'ROMO' | 'DOKTER' | 'PENGURUS';

export const KONSULTASI_STATUS_LABEL: Record<KonsultasiStatus, string> = {
  OPEN: 'Sedang Berlangsung',
  CLOSED: 'Selesai',
  AUTO_CLOSED: 'Ditutup Otomatis',
};

/** Konsultasi tanpa pesan selama ini ditutup otomatis. */
export const KONSULTASI_BATAS_HARI = 7;

const AKTIF_SQL = `u.account_status = 'APPROVED' AND u.is_active IS NOT FALSE AND u.deleted_at IS NULL`;

interface KonsultasiRow {
  id: number;
  romo_id: number;
  doctor_id: number;
  paroki_id: number | null;
  kabupaten_kota_id: number | null;
  status: KonsultasiStatus;
  closed_by: number | null;
  closed_at: string | null;
  last_message_at: string;
  created_at: string;
  romo_name: string | null;
  romo_role: string;
  romo_tempat: string | null;
  dokter_name: string | null;
  dokter_keahlian: string | null;
  dokter_lokasi: string | null;
}

const KONSULTASI_SELECT = `
  SELECT c.id, c.romo_id, c.doctor_id, c.paroki_id, c.kabupaten_kota_id, c.status, c.closed_by, c.closed_at, c.last_message_at, c.created_at,
         rp.full_name AS romo_name, rr.code AS romo_role, COALESCE(pk.name, kk.name) AS romo_tempat,
         dp.full_name AS dokter_name, dk.nama AS dokter_keahlian, d.lokasi_dinas AS dokter_lokasi
  FROM health_consultations c
  JOIN auth_users ru ON ru.id = c.romo_id
  JOIN roles rr ON rr.id = ru.role_id
  LEFT JOIN user_profiles rp ON rp.user_id = c.romo_id
  LEFT JOIN paroki pk ON pk.id = c.paroki_id
  LEFT JOIN kabupaten_kota kk ON kk.id = c.kabupaten_kota_id
  LEFT JOIN user_profiles dp ON dp.user_id = c.doctor_id
  LEFT JOIN doctor_profiles d ON d.user_id = c.doctor_id
  LEFT JOIN doctor_keahlian dk ON dk.id = d.keahlian_id`;

@Injectable()
export class KonsultasiService {
  private readonly logger = new Logger(KonsultasiService.name);
  private lastSync = 0;

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly fcm: FcmService,
    private readonly kesehatan: KesehatanService,
  ) {}

  // ───────────────────────────── Daftar dokter ─────────────────────────────

  /** Romo: semua dokter relawan terverifikasi; yang satu paroki (Romo Paroki) / satu kota (Romo Ordo) di atas. */
  async daftarDokter(user: Pelaku, cari?: string, keahlianId?: number) {
    const s = await this.kesehatan.romoScope(user.sub);
    const q = (cari || '').trim().slice(0, 60);
    const rows = await this.ds.query(
      `SELECT d.user_id AS id, p.full_name AS nama, k.id AS "keahlianId", k.nama AS keahlian, d.lokasi_dinas AS lokasi,
              pk.name AS paroki, kk.name AS kota,
              CASE WHEN $1::int IS NOT NULL THEN p.paroki_id = $1::int ELSE p.kabupaten_kota_id = $2::int END AS dekat,
              c.id AS "konsultasiId", COALESCE(p.avatar_url, '') <> '' AS "adaFoto"
       FROM doctor_profiles d
       JOIN auth_users u ON u.id = d.user_id
       JOIN roles r ON r.id = u.role_id
       JOIN doctor_keahlian k ON k.id = d.keahlian_id AND k.is_active
       LEFT JOIN user_profiles p ON p.user_id = d.user_id
       LEFT JOIN paroki pk ON pk.id = p.paroki_id
       LEFT JOIN kabupaten_kota kk ON kk.id = p.kabupaten_kota_id
       LEFT JOIN health_consultations c ON c.doctor_id = d.user_id AND c.romo_id = $3 AND c.status = 'OPEN'
       WHERE d.status = 'APPROVED' AND ${AKTIF_SQL} AND r.code = ANY($4::text[]) AND d.user_id <> $3
         AND ($5::int IS NULL OR k.id = $5::int)
         AND ($6 = '' OR p.full_name ILIKE '%' || $6 || '%' OR k.nama ILIKE '%' || $6 || '%' OR pk.name ILIKE '%' || $6 || '%' OR kk.name ILIKE '%' || $6 || '%')
       ORDER BY dekat DESC NULLS LAST, p.full_name
       LIMIT 300`,
      [s.parokiId, s.kotaId, user.sub, DOCTOR_ROLES, keahlianId || null, q],
    );
    return {
      statusCode: 200,
      wilayah: s.parokiId ? 'paroki' : 'kota',
      data: rows.map((r: any) => ({ ...r, id: Number(r.id), keahlianId: Number(r.keahlianId), dekat: !!r.dekat, adaFoto: !!r.adaFoto, konsultasiId: r.konsultasiId ? Number(r.konsultasiId) : null })),
    };
  }

  /** Foto profil dokter relawan terverifikasi (data URL / URL), atau null bila belum dipasang. Satu foto per panggilan agar daftar tetap ringan. */
  async fotoDokter(dokterId: number) {
    const r = await this.ds.query(
      `SELECT p.avatar_url AS foto FROM doctor_profiles d JOIN auth_users u ON u.id = d.user_id LEFT JOIN user_profiles p ON p.user_id = d.user_id
       WHERE d.user_id = $1 AND d.status = 'APPROVED' AND ${AKTIF_SQL}`,
      [dokterId],
    );
    const foto = (r[0]?.foto || '').toString().trim();
    return { statusCode: 200, foto: /^(data:image\/|https?:\/\/)/.test(foto) ? foto : null };
  }

  // ───────────────────────────── Mulai ─────────────────────────────

  /** Romo memulai konsultasi dengan pesan pertama. Bila sudah ada konsultasi terbuka dengan dokter itu, pesan masuk ke sana. */
  async mulai(user: Pelaku, dokterId: number, teks: string, foto?: string | null) {
    const s = await this.kesehatan.romoScope(user.sub);
    const dok = await this.ds.query(
      `SELECT d.user_id FROM doctor_profiles d JOIN auth_users u ON u.id = d.user_id JOIN roles r ON r.id = u.role_id
       WHERE d.user_id = $1 AND d.status = 'APPROVED' AND ${AKTIF_SQL} AND r.code = ANY($2::text[])`,
      [dokterId, DOCTOR_ROLES],
    );
    if (!dok.length || Number(dokterId) === Number(user.sub)) throw new NotFoundException('Dokter relawan tidak ditemukan atau belum terverifikasi.');
    const isi = this.isiPesan(teks, foto);
    const ins = await this.ds.query(
      `INSERT INTO health_consultations (romo_id, doctor_id, paroki_id, kabupaten_kota_id) VALUES ($1, $2, $3, $4)
       ON CONFLICT (romo_id, doctor_id) WHERE status = 'OPEN' DO NOTHING RETURNING id`,
      [user.sub, dokterId, s.parokiId, s.kotaId],
    );
    if (!ins.length) {
      // Sudah ada konsultasi terbuka dengan dokter ini: lanjutkan di sana.
      const ada = await this.ds.query(`SELECT id FROM health_consultations WHERE romo_id = $1 AND doctor_id = $2 AND status = 'OPEN'`, [user.sub, dokterId]);
      const id = Number(ada[0].id);
      const r = await this.kirimPesan(user, id, teks, foto);
      return { ...r, konsultasiId: id, baru: false };
    }
    const id = Number(ins[0].id);
    const m = await this.ds.query(
      `INSERT INTO health_consultation_messages (consultation_id, sender_id, message, attachment_url) VALUES ($1, $2, $3, $4) RETURNING id, created_at AS waktu`,
      [id, user.sub, isi.pesan, isi.lampiran],
    );
    const c = await this.row(id);
    const romo = c.romo_name || 'Romo';
    await this.kirim([dokterId], id, {
      type: 'HEALTH_CONSULT_NEW',
      title: `${romo} meminta konsultasi kesehatan`,
      body: isi.cuplikan,
    });
    await this.kirim(await this.kesehatan.pengurusWilayah(c.paroki_id, c.kabupaten_kota_id), id, {
      type: 'HEALTH_CONSULT_MONITOR',
      title: `${romo} memulai konsultasi kesehatan`,
      body: `Dengan ${c.dokter_name || 'dokter relawan'}. Status: Sedang Berlangsung.`,
    });
    return { statusCode: 201, id: Number(m[0].id), waktu: m[0].waktu, konsultasiId: id, baru: true };
  }

  // ───────────────────────────── Daftar & detail ─────────────────────────────

  /** Konsultasi sesuai peran: Romo (miliknya), dokter (dengannya), pengurus (wilayahnya, status saja). */
  async daftar(user: Pelaku) {
    await this.syncStatus();
    const uid = Number(user.sub);
    const hasil: Array<ReturnType<KonsultasiService['tampilkan']>> = [];
    const milik: KonsultasiRow[] = await this.ds.query(
      `${KONSULTASI_SELECT} WHERE c.romo_id = $1 OR c.doctor_id = $1 ORDER BY (c.status = 'OPEN') DESC, c.last_message_at DESC LIMIT 200`,
      [uid],
    );
    const info = await this.infoChat(milik.map((c) => Number(c.id)), uid);
    milik.forEach((c) => hasil.push(this.tampilkan(c, Number(c.romo_id) === uid ? 'ROMO' : 'DOKTER', info.get(Number(c.id)))));
    if (!ROMO_ROLES_KESEHATAN.includes(user.roleCode)) {
      const w = await this.wilayahPengurus(uid);
      if (w) {
        const sudah = new Set(hasil.map((h) => h.id));
        const rows: KonsultasiRow[] = await this.ds.query(
          `${KONSULTASI_SELECT} WHERE c.paroki_id = $1::int OR (c.paroki_id IS NULL AND c.kabupaten_kota_id = $2::int) ORDER BY c.created_at DESC LIMIT 100`,
          [w.parokiId, w.kotaId],
        );
        rows.filter((c) => !sudah.has(Number(c.id))).forEach((c) => hasil.push(this.tampilkan(c, 'PENGURUS')));
      }
    }
    return { statusCode: 200, data: hasil };
  }

  async detail(user: Pelaku, id: number) {
    await this.syncStatus();
    const c = await this.row(id);
    const viewer = await this.viewerOf(user, c);
    if (!viewer) throw new ForbiddenException('Anda tidak berhak melihat konsultasi ini.');
    const info = viewer === 'PENGURUS' ? undefined : (await this.infoChat([id], Number(user.sub))).get(id);
    return { statusCode: 200, data: this.tampilkan(c, viewer, info) };
  }

  // ───────────────────────────── Chat ─────────────────────────────

  async daftarPesan(user: Pelaku, id: number, setelah = 0) {
    await this.syncStatus();
    const { c, pihak } = await this.peserta(user, id);
    await this.ds.query(`UPDATE health_consultation_messages SET read_at = now() WHERE consultation_id = $1 AND sender_id <> $2 AND read_at IS NULL`, [id, user.sub]);
    await this.ds.query(
      `UPDATE notifications SET is_read = true WHERE user_id = $1 AND health_consultation_id = $2 AND type IN ('HEALTH_CONSULT_MESSAGE', 'HEALTH_CONSULT_NEW') AND NOT is_read`,
      [user.sub, id],
    );
    const rows = await this.ds.query(
      `SELECT m.id, m.sender_id = $2 AS "milikSaya", p.full_name AS pengirim, m.message AS pesan, m.attachment_url AS foto, m.created_at AS waktu, m.read_at AS dibaca
       FROM health_consultation_messages m LEFT JOIN user_profiles p ON p.user_id = m.sender_id
       WHERE m.consultation_id = $1 AND m.id > $3 ORDER BY m.id LIMIT 500`,
      [id, user.sub, setelah],
    );
    return {
      statusCode: 200,
      bisaKirim: c.status === 'OPEN',
      status: c.status,
      statusLabel: KONSULTASI_STATUS_LABEL[c.status],
      lawan: pihak === 'ROMO' ? c.dokter_name : c.romo_name,
      pihak,
      dokterId: Number(c.doctor_id),
      data: rows,
    };
  }

  async kirimPesan(user: Pelaku, id: number, teks: string, foto?: string | null) {
    const { c, pihak, lawan } = await this.peserta(user, id);
    const isi = this.isiPesan(teks, foto);
    if (c.status !== 'OPEN') throw new ConflictException('Konsultasi sudah selesai. Chat hanya bisa dibaca.');
    const ins = await this.ds.query(
      `INSERT INTO health_consultation_messages (consultation_id, sender_id, message, attachment_url) VALUES ($1, $2, $3, $4) RETURNING id, created_at AS waktu`,
      [id, user.sub, isi.pesan, isi.lampiran],
    );
    await this.ds.query(`UPDATE health_consultations SET last_message_at = now() WHERE id = $1`, [id]);
    const nama = (pihak === 'ROMO' ? c.romo_name : c.dokter_name) || (pihak === 'ROMO' ? 'Romo' : 'Dokter');
    // Satu pemberitahuan per percakapan yang belum dibaca (diperbarui), bukan satu per pesan.
    const ada = rowsOf(await this.ds.query(
      `UPDATE notifications SET body = $3, created_at = now() WHERE id = (
         SELECT id FROM notifications WHERE user_id = $1 AND health_consultation_id = $2 AND type IN ('HEALTH_CONSULT_MESSAGE', 'HEALTH_CONSULT_NEW') AND NOT is_read ORDER BY id DESC LIMIT 1)
       RETURNING id`,
      [lawan, id, isi.cuplikan],
    ));
    if (!ada.length) {
      await this.ds.query(
        `INSERT INTO notifications (user_id, health_consultation_id, title, body, type, is_read) VALUES ($1, $2, $3, $4, 'HEALTH_CONSULT_MESSAGE', false)`,
        [lawan, id, `Konsultasi: pesan dari ${nama}`.slice(0, 150), isi.cuplikan],
      );
    }
    await this.push([lawan], id, 'HEALTH_CONSULT_MESSAGE', `Konsultasi: pesan dari ${nama}`, isi.cuplikan);
    return { statusCode: 201, id: Number(ins[0].id), waktu: ins[0].waktu };
  }

  /** Romo atau dokter mengakhiri konsultasi; sesudahnya chat hanya bisa dibaca. */
  async akhiri(user: Pelaku, id: number) {
    const { c, pihak, lawan } = await this.peserta(user, id);
    if (c.status !== 'OPEN') return { statusCode: 200, message: 'Konsultasi sudah selesai.' };
    const upd = rowsOf(await this.ds.query(
      `UPDATE health_consultations SET status = 'CLOSED', closed_by = $2, closed_at = now() WHERE id = $1 AND status = 'OPEN' RETURNING id`,
      [id, user.sub],
    ));
    if (!upd.length) return { statusCode: 200, message: 'Konsultasi sudah selesai.' };
    const nama = (pihak === 'ROMO' ? c.romo_name : c.dokter_name) || (pihak === 'ROMO' ? 'Romo' : 'Dokter');
    await this.kirim([lawan], id, { type: 'HEALTH_CONSULT_CLOSED', title: 'Konsultasi kesehatan selesai', body: `${nama} mengakhiri konsultasi. Riwayat chat tetap bisa dibaca.` });
    await this.kirim(await this.kesehatan.pengurusWilayah(c.paroki_id, c.kabupaten_kota_id), id, {
      type: 'HEALTH_CONSULT_MONITOR',
      title: `Konsultasi kesehatan ${c.romo_name || 'Romo'} selesai`,
      body: 'Status: Selesai.',
    });
    return { statusCode: 200, message: 'Konsultasi diakhiri.' };
  }

  /** Dokter berhenti menjadi relawan: konsultasinya yang masih terbuka ditutup. */
  async tutupMilikDokter(uid: number) {
    const rows = rowsOf<{ id: number }>(await this.ds.query(
      `UPDATE health_consultations SET status = 'CLOSED', closed_by = $1, closed_at = now() WHERE doctor_id = $1 AND status = 'OPEN' RETURNING id`,
      [uid],
    ));
    for (const r of rows) await this.beritahuSelesai(Number(r.id), 'Dokter tidak lagi terdaftar sebagai Dokter Relawan.');
  }

  /** Konsultasi tanpa pesan selama 7 hari ditutup otomatis (tiap jam & saat dibuka, paling sering 1 menit sekali). */
  async syncStatus(force = false): Promise<void> {
    if (!force && Date.now() - this.lastSync < 60_000) return;
    this.lastSync = Date.now();
    const rows = rowsOf<{ id: number }>(await this.ds.query(
      `UPDATE health_consultations SET status = 'AUTO_CLOSED', closed_at = now()
       WHERE status = 'OPEN' AND last_message_at < now() - make_interval(days => $1) RETURNING id`,
      [KONSULTASI_BATAS_HARI],
    ));
    for (const r of rows) await this.beritahuSelesai(Number(r.id), `Tidak ada pesan selama ${KONSULTASI_BATAS_HARI} hari. Riwayat chat tetap bisa dibaca.`);
  }

  // ───────────────────────────── Bantuan ─────────────────────────────

  private async beritahuSelesai(id: number, alasan: string) {
    const c = await this.row(id);
    await this.kirim([Number(c.romo_id), Number(c.doctor_id)], id, { type: 'HEALTH_CONSULT_CLOSED', title: 'Konsultasi kesehatan ditutup', body: alasan });
    await this.kirim(await this.kesehatan.pengurusWilayah(c.paroki_id, c.kabupaten_kota_id), id, {
      type: 'HEALTH_CONSULT_MONITOR',
      title: `Konsultasi kesehatan ${c.romo_name || 'Romo'} selesai`,
      body: `Status: ${KONSULTASI_STATUS_LABEL[c.status]}.`,
    });
  }

  private isiPesan(teks: string, foto?: string | null) {
    const lampiran = (foto || '').trim() || null;
    if (lampiran && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(lampiran)) throw new BadRequestException('Foto tidak valid.');
    if (lampiran && lampiran.length > 3_000_000) throw new BadRequestException('Foto terlalu besar.');
    const pesan = (teks || '').trim() || (lampiran ? 'Foto' : '');
    if (!pesan) throw new BadRequestException('Pesan kosong.');
    if (pesan.length > 2000) throw new BadRequestException('Pesan terlalu panjang (maks. 2000 huruf).');
    const cuplikan = lampiran && pesan === 'Foto' ? '📷 Foto' : pesan.length > 120 ? `${pesan.slice(0, 117)}…` : pesan;
    return { pesan, lampiran, cuplikan };
  }

  private async row(id: number): Promise<KonsultasiRow> {
    const r = await this.ds.query(`${KONSULTASI_SELECT} WHERE c.id = $1`, [id]);
    if (!r.length) throw new NotFoundException('Konsultasi tidak ditemukan.');
    return r[0];
  }

  private async peserta(user: Pelaku, id: number) {
    const c = await this.row(id);
    const uid = Number(user.sub);
    const pihak = Number(c.romo_id) === uid ? 'ROMO' : Number(c.doctor_id) === uid ? 'DOKTER' : null;
    if (!pihak) throw new ForbiddenException('Chat ini hanya untuk Romo dan dokter yang berkonsultasi.');
    return { c, pihak: pihak as KonsultasiViewer, lawan: pihak === 'ROMO' ? Number(c.doctor_id) : Number(c.romo_id) };
  }

  private async viewerOf(user: Pelaku, c: KonsultasiRow): Promise<KonsultasiViewer | null> {
    const uid = Number(user.sub);
    if (Number(c.romo_id) === uid) return 'ROMO';
    if (Number(c.doctor_id) === uid) return 'DOKTER';
    if ((await this.kesehatan.pengurusWilayah(c.paroki_id, c.kabupaten_kota_id)).includes(uid)) return 'PENGURUS';
    return null;
  }

  private async wilayahPengurus(uid: number): Promise<{ parokiId: number | null; kotaId: number | null } | null> {
    const r = await this.ds.query(
      `SELECT p.paroki_id, p.kabupaten_kota_id FROM auth_users u JOIN roles r ON r.id = u.role_id JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = $1 AND (r.code = 'PENGURUS_LINGKUNGAN' OR (r.code = 'UMAT' AND COALESCE(TRIM(p.pengurus_position), '') <> ''))
         AND LOWER(COALESCE(p.pengurus_position, '')) NOT LIKE '%koordinator%'`,
      [uid],
    );
    if (!r[0] || (!r[0].paroki_id && !r[0].kabupaten_kota_id)) return null;
    return { parokiId: r[0].paroki_id ?? null, kotaId: r[0].kabupaten_kota_id ?? null };
  }

  /** Pesan terakhir & jumlah belum dibaca per konsultasi (hanya untuk Romo & dokter). */
  private async infoChat(ids: number[], uid: number) {
    const map = new Map<number, { terakhir: string | null; belumDibaca: number }>();
    if (!ids.length) return map;
    const rows = await this.ds.query(
      `SELECT c.id,
              (SELECT CASE WHEN m.attachment_url IS NOT NULL AND m.message = 'Foto' THEN '📷 Foto' ELSE left(m.message, 120) END
                 FROM health_consultation_messages m WHERE m.consultation_id = c.id ORDER BY m.id DESC LIMIT 1) AS terakhir,
              (SELECT COUNT(*)::int FROM health_consultation_messages m WHERE m.consultation_id = c.id AND m.sender_id <> $2 AND m.read_at IS NULL) AS "belumDibaca"
       FROM health_consultations c WHERE c.id = ANY($1::int[])`,
      [ids, uid],
    );
    rows.forEach((r: any) => map.set(Number(r.id), { terakhir: r.terakhir, belumDibaca: Number(r.belumDibaca) }));
    return map;
  }

  private tampilkan(c: KonsultasiRow, viewer: KonsultasiViewer, info?: { terakhir: string | null; belumDibaca: number }) {
    const peserta = viewer !== 'PENGURUS';
    return {
      id: Number(c.id),
      sebagai: viewer,
      status: c.status,
      statusLabel: KONSULTASI_STATUS_LABEL[c.status],
      romo: { nama: c.romo_name, peran: c.romo_role, tempat: c.romo_tempat },
      dokter: { id: Number(c.doctor_id), nama: c.dokter_name, keahlian: c.dokter_keahlian, lokasi: c.dokter_lokasi },
      dimulai: c.created_at,
      pesanTerakhirPada: c.last_message_at,
      selesaiPada: c.closed_at,
      // Isi chat tidak pernah dikirim ke pengurus.
      pesanTerakhir: peserta ? info?.terakhir ?? null : null,
      belumDibaca: peserta ? info?.belumDibaca ?? 0 : 0,
      bisaKirim: peserta && c.status === 'OPEN',
    };
  }

  private async kirim(userIds: number[], id: number, n: { type: string; title: string; body: string }) {
    const tujuan = Array.from(new Set(userIds.filter(Boolean)));
    if (!tujuan.length) return;
    for (const uid of tujuan) {
      await this.ds.query(
        `INSERT INTO notifications (user_id, health_consultation_id, title, body, type, is_read) VALUES ($1, $2, $3, $4, $5, false)`,
        [uid, id, n.title.slice(0, 150), n.body, n.type],
      );
    }
    await this.push(tujuan, id, n.type, n.title, n.body);
  }

  private async push(userIds: number[], id: number, type: string, title: string, body: string) {
    try {
      await this.fcm.sendPushToUsers(userIds, { title, body, data: { type, healthConsultationId: String(id) } });
    } catch (err) {
      this.logger.error(`Gagal mengirim push ${type}: ${(err as Error).message}`);
    }
  }
}
