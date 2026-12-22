import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { FcmService } from '../../fcm.service';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import {
  autoStatus,
  canSeeKeluhan,
  canSeeKontak,
  DOCTOR_ROLES,
  kodeKeahlian,
  normalizeStr,
  OPEN_STATUSES,
  ROMO_ROLES_KESEHATAN,
  scheduleError,
  VISIT_STATUS_LABEL,
  VisitStatus,
  VisitViewer,
} from './kesehatan-rules';

export interface Pelaku {
  sub: number;
  roleCode: string;
}

/** Waktu WIB sekarang: tanggal 'YYYY-MM-DD' dan jam 'HH:MM'. */
export function nowWib(now = new Date()): { date: string; time: string } {
  const iso = new Date(now.getTime() + 7 * 3600 * 1000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
/** "Rab, 24 Des 09.00" untuk teks pemberitahuan. */
export function jadwalTeks(date: string, time: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${time.replace(':', '.')}`;
}

/** TypeORM (postgres) mengembalikan [baris, jumlah] untuk UPDATE/DELETE ... RETURNING, tetapi baris saja untuk SELECT/INSERT. */
export function rowsOf<T = any>(result: unknown): T[] {
  return Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number' ? (result[0] as T[]) : (result as T[]);
}

/** Akun aktif & disetujui. */
const AKTIF_SQL = `u.account_status = 'APPROVED' AND u.is_active IS NOT FALSE AND u.deleted_at IS NULL`;

interface VisitRow {
  id: number;
  romo_id: number;
  keahlian_id: number;
  keahlian_nama: string;
  paroki_id: number | null;
  paroki_name: string | null;
  kabupaten_kota_id: number | null;
  kota_name: string | null;
  keluhan: string;
  visit_date: string;
  visit_time: string;
  alamat: string;
  status: VisitStatus;
  doctor_id: number | null;
  accepted_at: string | null;
  completed_at: string | null;
  created_at: string;
  romo_name: string | null;
  romo_role: string;
  romo_phone: string | null;
  dokter_name: string | null;
  dokter_phone: string | null;
  dokter_keahlian: string | null;
  dokter_lokasi: string | null;
}

const VISIT_SELECT = `
  SELECT v.id, v.romo_id, v.keahlian_id, k.nama AS keahlian_nama, v.paroki_id, pk.name AS paroki_name,
         v.kabupaten_kota_id, kk.name AS kota_name, v.keluhan, to_char(v.visit_date, 'YYYY-MM-DD') AS visit_date, v.visit_time,
         v.alamat, v.status, v.doctor_id, v.accepted_at, v.completed_at, v.created_at,
         rp.full_name AS romo_name, rr.code AS romo_role, ru.phone_number AS romo_phone,
         dp.full_name AS dokter_name, du.phone_number AS dokter_phone, dk.nama AS dokter_keahlian, dpr.lokasi_dinas AS dokter_lokasi
  FROM health_visit_requests v
  JOIN doctor_keahlian k ON k.id = v.keahlian_id
  JOIN auth_users ru ON ru.id = v.romo_id
  JOIN roles rr ON rr.id = ru.role_id
  LEFT JOIN user_profiles rp ON rp.user_id = v.romo_id
  LEFT JOIN paroki pk ON pk.id = v.paroki_id
  LEFT JOIN kabupaten_kota kk ON kk.id = v.kabupaten_kota_id
  LEFT JOIN auth_users du ON du.id = v.doctor_id
  LEFT JOIN user_profiles dp ON dp.user_id = v.doctor_id
  LEFT JOIN doctor_profiles dpr ON dpr.user_id = v.doctor_id
  LEFT JOIN doctor_keahlian dk ON dk.id = dpr.keahlian_id`;

@Injectable()
export class KesehatanService {
  private readonly logger = new Logger(KesehatanService.name);
  private lastSync = 0;

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly fcm: FcmService,
    private readonly activityLogs: ActivityLogsService,
  ) {}

  // ───────────────────────────── Keahlian (master) ─────────────────────────────

  async keahlian(semua = false) {
    return this.ds.query(
      `SELECT id, kode, nama, jenis, is_active AS "isActive", urutan FROM doctor_keahlian ${semua ? '' : 'WHERE is_active'} ORDER BY urutan, nama`,
    );
  }

  async tambahKeahlian(nama: string, jenis: string) {
    const n = (nama || '').trim();
    if (n.length < 3) throw new BadRequestException('Nama keahlian minimal 3 huruf.');
    if (!['UMUM', 'GIGI', 'SPESIALIS'].includes(jenis)) throw new BadRequestException('Jenis keahlian tidak dikenal.');
    const ada = await this.ds.query('SELECT id FROM doctor_keahlian WHERE LOWER(nama) = LOWER($1)', [n]);
    if (ada.length) throw new ConflictException('Keahlian dengan nama ini sudah ada.');
    const rows = await this.ds.query(
      `INSERT INTO doctor_keahlian (kode, nama, jenis, urutan) VALUES ($1, $2, $3, (SELECT COALESCE(MAX(urutan), 0) + 10 FROM doctor_keahlian))
       ON CONFLICT (kode) DO NOTHING RETURNING id`,
      [kodeKeahlian(n, jenis), n, jenis],
    );
    if (!rows.length) throw new ConflictException('Keahlian serupa sudah ada.');
    return { statusCode: 201, id: rows[0].id };
  }

  async ubahKeahlian(id: number, dto: { nama?: string; isActive?: boolean }) {
    const rows = rowsOf(await this.ds.query(
      `UPDATE doctor_keahlian SET nama = COALESCE($2, nama), is_active = COALESCE($3, is_active) WHERE id = $1 RETURNING id`,
      [id, dto.nama?.trim() || null, typeof dto.isActive === 'boolean' ? dto.isActive : null],
    ));
    if (!rows.length) throw new NotFoundException('Keahlian tidak ditemukan.');
    return { statusCode: 200 };
  }

  // ───────────────────────────── Dokter Relawan ─────────────────────────────

  async profilDokterSaya(uid: number) {
    const rows = await this.ds.query(
      `SELECT d.keahlian_id AS "keahlianId", k.nama AS "keahlianNama", d.str_number AS "strNumber", d.lokasi_dinas AS "lokasiDinas",
              d.status, d.rejection_reason AS "alasanDitolak", d.submitted_at AS "diajukan", d.verified_at AS "diverifikasi"
       FROM doctor_profiles d JOIN doctor_keahlian k ON k.id = d.keahlian_id WHERE d.user_id = $1`,
      [uid],
    );
    return { statusCode: 200, data: rows[0] ?? null };
  }

  /** BR-01/02: umat mengisi keahlian + STR + lokasi dinas; menunggu verifikasi Admin. Mengubah data yang sudah disetujui = diverifikasi ulang. */
  async simpanProfilDokter(user: Pelaku, dto: { keahlianId: number; strNumber: string; lokasiDinas: string }) {
    const akun = await this.ds.query(
      `SELECT r.code AS role, u.account_status, u.is_active FROM auth_users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
      [user.sub],
    );
    if (!akun.length || !DOCTOR_ROLES.includes(akun[0].role)) throw new ForbiddenException('Dokter Relawan hanya untuk akun Umat.');
    if (akun[0].account_status !== 'APPROVED') throw new ForbiddenException('Akun Anda belum disetujui.');
    const str = normalizeStr(dto.strNumber);
    if (!str) throw new BadRequestException('Nomor STR tidak valid. Isi sesuai yang tertulis di STR Anda.');
    const lokasi = (dto.lokasiDinas || '').trim();
    if (lokasi.length < 3) throw new BadRequestException('Lokasi dinas wajib diisi (mis. nama rumah sakit / klinik).');
    const k = await this.ds.query('SELECT id FROM doctor_keahlian WHERE id = $1 AND is_active', [dto.keahlianId]);
    if (!k.length) throw new BadRequestException('Jenis dokter tidak tersedia.');
    const lama = await this.ds.query('SELECT keahlian_id, str_number, lokasi_dinas, status FROM doctor_profiles WHERE user_id = $1', [user.sub]);
    const sama = lama.length && Number(lama[0].keahlian_id) === Number(dto.keahlianId) && lama[0].str_number === str && lama[0].lokasi_dinas === lokasi;
    if (sama && lama[0].status !== 'REJECTED') return { statusCode: 200, message: 'Tidak ada perubahan.' };
    if (lama.length && lama[0].status === 'APPROVED' && Number(lama[0].keahlian_id) !== Number(dto.keahlianId)) {
      await this.assertTanpaKunjunganAktif(user.sub, 'mengubah keahlian');
    }
    await this.ds.query(
      `INSERT INTO doctor_profiles (user_id, keahlian_id, str_number, lokasi_dinas, status, submitted_at)
       VALUES ($1, $2, $3, $4, 'PENDING', now())
       ON CONFLICT (user_id) DO UPDATE SET keahlian_id = EXCLUDED.keahlian_id, str_number = EXCLUDED.str_number,
         lokasi_dinas = EXCLUDED.lokasi_dinas, status = 'PENDING', rejection_reason = NULL, submitted_at = now(), verified_by = NULL, verified_at = NULL`,
      [user.sub, dto.keahlianId, str, lokasi],
    );
    return { statusCode: 200, message: 'Data dokter terkirim. Admin CATU akan memeriksa STR Anda.' };
  }

  /** Mematikan "Saya seorang Dokter". Ditolak selama masih ada kunjungan yang sedang ia tangani. */
  async hapusProfilDokter(uid: number) {
    await this.assertTanpaKunjunganAktif(uid, 'berhenti menjadi Dokter Relawan');
    await this.ds.query('DELETE FROM doctor_profiles WHERE user_id = $1', [uid]);
    return { statusCode: 200, message: 'Anda tidak lagi terdaftar sebagai Dokter Relawan.' };
  }

  private async assertTanpaKunjunganAktif(uid: number, tindakan: string) {
    const n = await this.ds.query(
      `SELECT COUNT(*)::int AS n FROM health_visit_requests WHERE doctor_id = $1 AND status IN ('CONFIRMED', 'IN_PROGRESS')`,
      [uid],
    );
    if (n[0].n > 0) throw new ConflictException(`Masih ada ${n[0].n} kunjungan yang Anda tangani. Selesaikan dulu sebelum ${tindakan}.`);
  }

  async daftarDokter(status?: string) {
    const st = ['PENDING', 'APPROVED', 'REJECTED'].includes(String(status)) ? status : null;
    const rows = await this.ds.query(
      `SELECT d.user_id AS "userId", p.full_name AS nama, u.phone_number AS telepon, k.nama AS keahlian, d.str_number AS "strNumber",
              d.lokasi_dinas AS "lokasiDinas", d.status, d.rejection_reason AS "alasanDitolak", d.submitted_at AS diajukan,
              d.verified_at AS diverifikasi, vp.full_name AS "diverifikasiOleh", pk.name AS paroki, l.name AS lingkungan, kk.name AS kota,
              u.account_status AS "statusAkun", u.is_active AS "akunAktif",
              (SELECT COUNT(*)::int FROM health_visit_requests v WHERE v.doctor_id = d.user_id AND v.status IN ('DONE', 'AUTO_CLOSED')) AS "kunjunganSelesai"
       FROM doctor_profiles d
       JOIN auth_users u ON u.id = d.user_id
       JOIN doctor_keahlian k ON k.id = d.keahlian_id
       LEFT JOIN user_profiles p ON p.user_id = d.user_id
       LEFT JOIN paroki pk ON pk.id = p.paroki_id
       LEFT JOIN lingkungan l ON l.id = p.lingkungan_id
       LEFT JOIN kabupaten_kota kk ON kk.id = p.kabupaten_kota_id
       LEFT JOIN user_profiles vp ON vp.user_id = d.verified_by
       WHERE u.deleted_at IS NULL ${st ? 'AND d.status = $1' : ''}
       ORDER BY (d.status = 'PENDING') DESC, d.submitted_at DESC`,
      st ? [st] : [],
    );
    return { statusCode: 200, data: rows };
  }

  /** BR-02: Admin memverifikasi STR. Penolakan wajib beralasan. */
  async verifikasiDokter(admin: Pelaku, userId: number, setujui: boolean, alasan?: string) {
    const why = (alasan || '').trim();
    if (!setujui && why.length < 5) throw new BadRequestException('Alasan penolakan wajib diisi (minimal 5 huruf).');
    const rows = rowsOf(await this.ds.query(
      `UPDATE doctor_profiles SET status = $2, rejection_reason = $3, verified_by = $4, verified_at = now()
       WHERE user_id = $1 RETURNING (SELECT full_name FROM user_profiles WHERE user_id = $1) AS nama`,
      [userId, setujui ? 'APPROVED' : 'REJECTED', setujui ? null : why, admin.sub],
    ));
    if (!rows.length) throw new NotFoundException('Data dokter tidak ditemukan.');
    const nama = rows[0].nama || 'Dokter';
    await this.kirim([userId], null, setujui
      ? { type: 'DOCTOR_APPROVED', title: 'Pengajuan Dokter Relawan disetujui', body: 'STR Anda sudah diverifikasi Admin CATU. Mulai sekarang Anda dapat menerima permintaan kunjungan dari Romo.' }
      : { type: 'DOCTOR_REJECTED', title: 'Pengajuan Dokter Relawan belum disetujui', body: `Alasan: ${why}. Perbaiki data di menu Dokter Relawan lalu ajukan lagi.` });
    const actor = await this.ds.query('SELECT full_name FROM user_profiles WHERE user_id = $1', [admin.sub]);
    await this.activityLogs.log({
      userId: admin.sub, userName: actor[0]?.full_name ?? null, userRole: admin.roleCode, action: setujui ? 'DOCTOR_APPROVED' : 'DOCTOR_REJECTED',
      targetEntity: 'DOCTOR', targetId: String(userId), description: `${setujui ? 'Menyetujui' : 'Menolak'} Dokter Relawan ${nama}${setujui ? '' : ` — ${why}`}`,
    });
    return { statusCode: 200, message: setujui ? `${nama} kini Dokter Relawan.` : `Pengajuan ${nama} ditolak.` };
  }

  // ───────────────────────────── Permintaan Kunjungan ─────────────────────────────

  /** Status otomatis (BR-11). Murah: dijalankan paling sering sekali per menit, dan tiap jam oleh penjadwal. */
  async syncStatus(force = false): Promise<void> {
    if (!force && Date.now() - this.lastSync < 60_000) return;
    this.lastSync = Date.now();
    const today = nowWib().date;
    const gagal = rowsOf<{ id: number; romo_id: number }>(await this.ds.query(
      `UPDATE health_visit_requests SET status = 'FAILED' WHERE status = 'PENDING' AND visit_date < $1::date RETURNING id, romo_id`,
      [today],
    ));
    await this.ds.query(
      `UPDATE health_visit_requests SET status = 'AUTO_CLOSED', completed_at = now()
       WHERE status IN ('CONFIRMED', 'IN_PROGRESS') AND visit_date <= $1::date - 2`,
      [today],
    );
    await this.ds.query(
      `UPDATE health_visit_requests SET status = 'IN_PROGRESS' WHERE status = 'CONFIRMED' AND visit_date <= $1::date - 1`,
      [today],
    );
    for (const g of gagal) {
      await this.kirim([g.romo_id], g.id, {
        type: 'HEALTH_VISIT_FAILED',
        title: 'Belum ada dokter yang menerima',
        body: 'Permintaan kunjungan Anda lewat jadwal tanpa dokter. Silakan ajukan lagi, atau hubungi 119 / IGD terdekat bila darurat.',
      });
    }
  }

  /** Romo: wilayah pencarian dokter. Romo Paroki = satu paroki; Romo Ordo = satu kota. */
  async romoScope(uid: number) {
    const r = await this.ds.query(
      `SELECT r.code AS role, p.paroki_id, p.kabupaten_kota_id, p.full_name, u.account_status, u.is_active
       FROM auth_users u JOIN roles r ON r.id = u.role_id LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = $1`,
      [uid],
    );
    const a = r[0];
    if (!a || !ROMO_ROLES_KESEHATAN.includes(a.role)) throw new ForbiddenException('Permintaan kunjungan hanya untuk Romo.');
    if (a.account_status !== 'APPROVED' || a.is_active === false) throw new ForbiddenException('Akun Anda belum aktif.');
    if (a.role === 'ROMO_PAROKI') {
      if (!a.paroki_id) throw new BadRequestException('Lengkapi paroki di profil Anda terlebih dahulu.');
      return { role: a.role as string, nama: a.full_name as string, parokiId: Number(a.paroki_id), kotaId: a.kabupaten_kota_id ? Number(a.kabupaten_kota_id) : null };
    }
    if (!a.kabupaten_kota_id) throw new BadRequestException('Lengkapi kota domisili di profil Anda terlebih dahulu.');
    return { role: a.role as string, nama: a.full_name as string, parokiId: null as number | null, kotaId: Number(a.kabupaten_kota_id) };
  }

  /** Kondisi SQL dokter relawan aktif dalam wilayah sebuah permintaan (alias: d = doctor_profiles, p = profil, u = akun, r = peran). */
  private wilayahDokterSql(parokiParam: string, kotaParam: string) {
    return `d.status = 'APPROVED' AND ${AKTIF_SQL} AND r.code = ANY('{${DOCTOR_ROLES.join(',')}}'::text[])
      AND ((${parokiParam}::int IS NOT NULL AND p.paroki_id = ${parokiParam}::int)
        OR (${parokiParam}::int IS NULL AND p.kabupaten_kota_id = ${kotaParam}::int))`;
  }

  /** BR-04: keahlian yang punya dokter relawan aktif di wilayah Romo, beserta jumlah dokternya. */
  /**
   * Satu Romo hanya boleh punya satu permintaan yang belum selesai: menunggu dokter, terkonfirmasi, atau berlangsung.
   * Permintaan baru bisa dibuat setelah yang lama selesai, dibatalkan, gagal, atau ditutup otomatis.
   */
  private async tolakBilaAdaKunjunganBerjalan(romoId: number) {
    await this.syncStatus();
    const aktif: Array<{ status: string }> = await this.ds.query(
      `SELECT status FROM health_visit_requests WHERE romo_id = $1 AND status IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS') ORDER BY id DESC LIMIT 1`,
      [romoId],
    );
    if (!aktif.length) return;
    throw new ConflictException(
      aktif[0].status === 'PENDING'
        ? 'Permintaan kunjungan sebelumnya masih menunggu dokter dan sedang berjalan. Tunggu sampai selesai, atau batalkan dulu sebelum meminta kunjungan baru.'
        : 'Masih ada kunjungan dokter yang sedang berjalan. Tandai selesai dulu sebelum meminta kunjungan baru.',
    );
  }

  async keahlianTersedia(user: Pelaku) {
    const s = await this.romoScope(user.sub);
    await this.tolakBilaAdaKunjunganBerjalan(user.sub);
    const rows = await this.ds.query(
      `SELECT k.id, k.nama, k.jenis, COUNT(*)::int AS "jumlahDokter"
       FROM doctor_profiles d JOIN doctor_keahlian k ON k.id = d.keahlian_id AND k.is_active
       JOIN auth_users u ON u.id = d.user_id JOIN roles r ON r.id = u.role_id LEFT JOIN user_profiles p ON p.user_id = d.user_id
       WHERE ${this.wilayahDokterSql('$1', '$2')} AND d.user_id <> $3
       GROUP BY k.id, k.nama, k.jenis, k.urutan ORDER BY k.urutan, k.nama`,
      [s.parokiId, s.kotaId, user.sub],
    );
    return { statusCode: 200, wilayah: s.parokiId ? 'PAROKI' : 'KOTA', data: rows };
  }

  async buatKunjungan(user: Pelaku, dto: { keahlianId: number; keluhan: string; tanggal: string; jam: string; alamat: string }) {
    const s = await this.romoScope(user.sub);
    const keluhan = (dto.keluhan || '').trim();
    const alamat = (dto.alamat || '').trim();
    if (keluhan.length < 5) throw new BadRequestException('Tuliskan keluhan singkat (minimal 5 huruf).');
    if (alamat.length < 5) throw new BadRequestException('Alamat kunjungan wajib diisi.');
    const now = nowWib();
    const err = scheduleError(dto.tanggal, dto.jam, now.date, now.time);
    if (err) throw new BadRequestException(err);
    await this.tolakBilaAdaKunjunganBerjalan(user.sub);

    const dokter: Array<{ id: number }> = await this.ds.query(
      `SELECT d.user_id AS id FROM doctor_profiles d JOIN doctor_keahlian k ON k.id = d.keahlian_id AND k.is_active
       JOIN auth_users u ON u.id = d.user_id JOIN roles r ON r.id = u.role_id LEFT JOIN user_profiles p ON p.user_id = d.user_id
       WHERE d.keahlian_id = $3 AND ${this.wilayahDokterSql('$1', '$2')} AND d.user_id <> $4`,
      [s.parokiId, s.kotaId, dto.keahlianId, user.sub],
    );
    if (!dokter.length) {
      throw new BadRequestException(`Belum ada dokter relawan dengan jenis ini di ${s.parokiId ? 'paroki' : 'kota'} Anda. Pilih jenis dokter lain.`);
    }
    const ins = await this.ds.query(
      `INSERT INTO health_visit_requests (romo_id, keahlian_id, paroki_id, kabupaten_kota_id, keluhan, visit_date, visit_time, alamat)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8) RETURNING id`,
      [user.sub, dto.keahlianId, s.parokiId, s.kotaId, keluhan, dto.tanggal, dto.jam, alamat],
    );
    const id = Number(ins[0].id);
    const v = await this.visitRow(id);
    const jadwal = jadwalTeks(v.visit_date, v.visit_time);
    // BR-05/BR-08: ke dokter sesuai keahlian & wilayah, TANPA isi keluhan.
    await this.kirim(dokter.map((d) => Number(d.id)), id, {
      type: 'HEALTH_VISIT_REQUEST',
      title: `${v.romo_name || 'Romo'} membutuhkan kunjungan dokter`,
      body: `${v.keahlian_nama} · ${jadwal}. Ketuk untuk melihat detail dan menerima.`,
    });
    // BR-09: pengurus lingkungan di paroki Romo (status saja).
    await this.kirim(await this.pengurusWilayah(v.paroki_id, v.kabupaten_kota_id), id, {
      type: 'HEALTH_VISIT_MONITOR',
      title: `${v.romo_name || 'Romo'} meminta kunjungan dokter`,
      body: `Jadwal ${jadwal}. Status: menunggu dokter relawan.`,
    });
    return { statusCode: 201, id, dokterDiberitahu: dokter.length };
  }

  /**
   * BR-09: pengurus lingkungan yang memantau sebuah permintaan.
   * Romo Paroki → pengurus di paroki itu; Romo Ordo (tanpa paroki) → pengurus di kota yang sama.
   */
  async pengurusWilayah(parokiId: number | null, kotaId: number | null): Promise<number[]> {
    if (!parokiId && !kotaId) return [];
    const rows = await this.ds.query(
      `SELECT u.id FROM auth_users u JOIN roles r ON r.id = u.role_id JOIN user_profiles p ON p.user_id = u.id
       WHERE (($1::int IS NOT NULL AND p.paroki_id = $1::int) OR ($1::int IS NULL AND p.kabupaten_kota_id = $2::int))
         AND ${AKTIF_SQL}
         AND (r.code = 'PENGURUS_LINGKUNGAN' OR (r.code = 'UMAT' AND COALESCE(TRIM(p.pengurus_position), '') <> ''))
         AND LOWER(COALESCE(p.pengurus_position, '')) NOT LIKE '%koordinator%'`,
      [parokiId, kotaId],
    );
    return rows.map((r: { id: number }) => Number(r.id));
  }


  private async visitRow(id: number): Promise<VisitRow> {
    const rows = await this.ds.query(`${VISIT_SELECT} WHERE v.id = $1`, [id]);
    if (!rows.length) throw new NotFoundException('Permintaan kunjungan tidak ditemukan.');
    return rows[0];
  }

  /** Dokter relawan yang disetujui & aktif, beserta keahlian dan wilayahnya; null bila bukan. */
  private async dokterAktif(uid: number) {
    const rows = await this.ds.query(
      `SELECT d.keahlian_id, p.paroki_id, p.kabupaten_kota_id FROM doctor_profiles d
       JOIN auth_users u ON u.id = d.user_id JOIN roles r ON r.id = u.role_id LEFT JOIN user_profiles p ON p.user_id = d.user_id
       WHERE d.user_id = $1 AND d.status = 'APPROVED' AND ${AKTIF_SQL} AND r.code = ANY('{${DOCTOR_ROLES.join(',')}}'::text[])`,
      [uid],
    );
    return rows[0] ?? null;
  }

  /** Peran pengguna terhadap sebuah permintaan; null = tidak berhak melihat. */
  private async viewerOf(user: Pelaku, v: VisitRow): Promise<VisitViewer | null> {
    if (Number(v.romo_id) === Number(user.sub)) return 'ROMO';
    if (v.doctor_id && Number(v.doctor_id) === Number(user.sub)) return 'DOKTER_PENERIMA';
    const dok = await this.dokterAktif(user.sub);
    if (dok && v.status === 'PENDING' && Number(dok.keahlian_id) === Number(v.keahlian_id)) {
      const cocok = v.paroki_id ? Number(dok.paroki_id) === Number(v.paroki_id) : Number(dok.kabupaten_kota_id) === Number(v.kabupaten_kota_id);
      if (cocok) return 'DOKTER_CALON';
    }
    if ((await this.pengurusWilayah(v.paroki_id, v.kabupaten_kota_id)).includes(Number(user.sub))) return 'PENGURUS';
    return null;
  }

  private tampilkan(v: VisitRow, viewer: VisitViewer, uid: number) {
    const status = v.status;
    return {
      id: Number(v.id),
      status,
      statusLabel: VISIT_STATUS_LABEL[status],
      sebagai: viewer,
      keahlian: v.keahlian_nama,
      tanggal: v.visit_date,
      jam: v.visit_time,
      // Pengurus: jadwal & status saja (BR-08/BR-09); alamat untuk dokter & Romo.
      alamat: viewer === 'PENGURUS' ? null : v.alamat,
      keluhan: canSeeKeluhan(viewer) ? v.keluhan : null,
      romo: { nama: v.romo_name, peran: v.romo_role, paroki: v.paroki_name, kota: v.kota_name },
      dokter: v.doctor_id
        ? { id: Number(v.doctor_id), nama: v.dokter_name, keahlian: v.dokter_keahlian, lokasiDinas: v.dokter_lokasi }
        : null,
      diterimaPada: v.accepted_at,
      selesaiPada: v.completed_at,
      dibuat: v.created_at,
      aksi: {
        terima: viewer === 'DOKTER_CALON' && status === 'PENDING',
        selesaikan: viewer === 'DOKTER_PENERIMA' && (status === 'CONFIRMED' || status === 'IN_PROGRESS') && v.visit_date <= nowWib().date,
        batalkan: viewer === 'ROMO' && (status === 'PENDING' || status === 'CONFIRMED'),
      },
      milikSaya: Number(v.romo_id) === uid || Number(v.doctor_id) === uid,
      // Chat privat Romo <-> dokter penerima: terbuka setelah diterima; setelah selesai tetap bisa dibaca.
      chat: {
        ada: (viewer === 'ROMO' || viewer === 'DOKTER_PENERIMA') && !!v.doctor_id,
        bisaKirim: canSeeKontak(viewer, status),
      },
    };
  }

  async detailKunjungan(user: Pelaku, id: number) {
    await this.syncStatus();
    const v = await this.visitRow(id);
    const viewer = await this.viewerOf(user, v);
    if (!viewer) throw new ForbiddenException('Anda tidak berhak melihat permintaan ini.');
    return { statusCode: 200, data: this.tampilkan(v, viewer, user.sub) };
  }

  /** Daftar sesuai peran: Romo = miliknya; dokter = yang terbuka untuknya + yang ia tangani; pengurus = paroki-nya (status saja). */
  async daftarKunjungan(user: Pelaku) {
    await this.syncStatus();
    const uid = Number(user.sub);
    const hasil: Array<ReturnType<KesehatanService['tampilkan']>> = [];
    if (ROMO_ROLES_KESEHATAN.includes(user.roleCode)) {
      const rows: VisitRow[] = await this.ds.query(`${VISIT_SELECT} WHERE v.romo_id = $1 ORDER BY v.created_at DESC LIMIT 200`, [uid]);
      rows.forEach((v) => hasil.push(this.tampilkan(v, 'ROMO', uid)));
      return { statusCode: 200, peran: 'ROMO', data: hasil };
    }
    const dok = await this.dokterAktif(uid);
    const mine: VisitRow[] = await this.ds.query(`${VISIT_SELECT} WHERE v.doctor_id = $1 ORDER BY v.visit_date DESC LIMIT 200`, [uid]);
    mine.forEach((v) => hasil.push(this.tampilkan(v, 'DOKTER_PENERIMA', uid)));
    if (dok) {
      const terbuka: VisitRow[] = await this.ds.query(
        `${VISIT_SELECT} WHERE v.status = 'PENDING' AND v.keahlian_id = $1 AND v.romo_id <> $4
           AND ((v.paroki_id IS NOT NULL AND v.paroki_id = $2::int) OR (v.paroki_id IS NULL AND v.kabupaten_kota_id = $3::int))
         ORDER BY v.visit_date, v.visit_time`,
        [dok.keahlian_id, dok.paroki_id, dok.kabupaten_kota_id, uid],
      );
      terbuka.forEach((v) => hasil.unshift(this.tampilkan(v, 'DOKTER_CALON', uid)));
    }
    const pengurus = await this.ds.query(
      `SELECT p.paroki_id, p.kabupaten_kota_id FROM auth_users u JOIN roles r ON r.id = u.role_id JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = $1 AND (r.code = 'PENGURUS_LINGKUNGAN' OR (r.code = 'UMAT' AND COALESCE(TRIM(p.pengurus_position), '') <> ''))
         AND LOWER(COALESCE(p.pengurus_position, '')) NOT LIKE '%koordinator%'`,
      [uid],
    );
    if (pengurus[0]?.paroki_id || pengurus[0]?.kabupaten_kota_id) {
      const sudah = new Set(hasil.map((h) => h.id));
      // Paroki sendiri + permintaan Romo Ordo (tanpa paroki) di kota pengurus.
      const rows: VisitRow[] = await this.ds.query(
        `${VISIT_SELECT} WHERE v.paroki_id = $1::int OR (v.paroki_id IS NULL AND v.kabupaten_kota_id = $2::int) ORDER BY v.created_at DESC LIMIT 100`,
        [pengurus[0].paroki_id ?? null, pengurus[0].kabupaten_kota_id ?? null],
      );
      rows.filter((v) => !sudah.has(Number(v.id))).forEach((v) => hasil.push(this.tampilkan(v, 'PENGURUS', uid)));
    }
    return { statusCode: 200, peran: dok ? 'DOKTER' : pengurus.length ? 'PENGURUS' : 'UMAT', data: hasil };
  }

  /** BR-06: dokter pertama yang menekan Terima menangani permintaan (atomik). */
  async terimaKunjungan(user: Pelaku, id: number) {
    await this.syncStatus(true);
    const v = await this.visitRow(id);
    const viewer = await this.viewerOf(user, v);
    if (viewer === 'DOKTER_PENERIMA') return { statusCode: 200, message: 'Anda sudah menerima permintaan ini.' };
    if (v.status !== 'PENDING') throw new ConflictException(v.doctor_id ? 'Permintaan ini sudah diterima dokter lain.' : `Permintaan ini sudah ${VISIT_STATUS_LABEL[v.status].toLowerCase()}.`);
    if (viewer !== 'DOKTER_CALON') throw new ForbiddenException('Permintaan ini bukan untuk jenis dokter atau wilayah Anda.');
    const ok = rowsOf(await this.ds.query(
      `UPDATE health_visit_requests SET status = 'CONFIRMED', doctor_id = $2, accepted_at = now()
       WHERE id = $1 AND status = 'PENDING' AND doctor_id IS NULL RETURNING id`,
      [id, user.sub],
    ));
    if (!ok.length) throw new ConflictException('Permintaan ini sudah diterima dokter lain.');
    const baru = await this.visitRow(id);
    const jadwal = jadwalTeks(baru.visit_date, baru.visit_time);
    await this.kirim([Number(baru.romo_id)], id, {
      type: 'HEALTH_VISIT_ACCEPTED',
      title: `${baru.dokter_name || 'Dokter relawan'} akan datang`,
      body: `${baru.dokter_keahlian || baru.keahlian_nama} · ${jadwal}. Ketuk untuk melihat kontak dokter.`,
    });
    await this.kirim(await this.pengurusWilayah(baru.paroki_id, baru.kabupaten_kota_id), id, {
      type: 'HEALTH_VISIT_MONITOR',
      title: `${baru.romo_name || 'Romo'} sudah ditangani dokter`,
      body: `Dokter relawan akan datang ${jadwal}.`,
    });
    return { statusCode: 200, message: 'Permintaan diterima. Silakan hubungi Romo untuk memastikan kedatangan.' };
  }

  /** Dokter penerima menandai selesai, pada/ setelah tanggal kunjungan (BR-10: tidak ada ubah jam). */
  async selesaikanKunjungan(user: Pelaku, id: number) {
    await this.syncStatus(true);
    const v = await this.visitRow(id);
    if (Number(v.doctor_id) !== Number(user.sub)) throw new ForbiddenException('Hanya dokter yang menerima yang dapat menyelesaikan kunjungan ini.');
    if (v.status === 'DONE') return { statusCode: 200, message: 'Kunjungan sudah selesai.' };
    if (v.status !== 'CONFIRMED' && v.status !== 'IN_PROGRESS') throw new ConflictException(`Kunjungan ini sudah ${VISIT_STATUS_LABEL[v.status].toLowerCase()}.`);
    if (v.visit_date > nowWib().date) throw new ConflictException('Kunjungan baru dapat diselesaikan pada atau setelah tanggal kunjungan.');
    await this.ds.query(`UPDATE health_visit_requests SET status = 'DONE', completed_at = now() WHERE id = $1 AND status IN ('CONFIRMED', 'IN_PROGRESS')`, [id]);
    await this.kirim([Number(v.romo_id)], id, { type: 'HEALTH_VISIT_DONE', title: 'Kunjungan dokter selesai', body: `${v.dokter_name || 'Dokter relawan'} menandai kunjungan selesai. Semoga lekas pulih, Romo.` });
    await this.kirim(await this.pengurusWilayah(v.paroki_id, v.kabupaten_kota_id), id, { type: 'HEALTH_VISIT_MONITOR', title: `Kunjungan dokter untuk ${v.romo_name || 'Romo'} selesai`, body: 'Status: Telah Selesai.' });
    return { statusCode: 200, message: 'Kunjungan ditandai selesai. Terima kasih atas pelayanan Anda.' };
  }

  async batalkanKunjungan(user: Pelaku, id: number) {
    const v = await this.visitRow(id);
    if (Number(v.romo_id) !== Number(user.sub)) throw new ForbiddenException('Hanya Romo yang meminta yang dapat membatalkan.');
    if (v.status === 'CANCELLED') return { statusCode: 200, message: 'Permintaan sudah dibatalkan.' };
    if (v.status !== 'PENDING' && v.status !== 'CONFIRMED') throw new ConflictException(`Permintaan ini sudah ${VISIT_STATUS_LABEL[v.status].toLowerCase()}.`);
    await this.ds.query(`UPDATE health_visit_requests SET status = 'CANCELLED', cancelled_at = now() WHERE id = $1 AND status IN ('PENDING', 'CONFIRMED')`, [id]);
    const pesan = { type: 'HEALTH_VISIT_CANCELLED', title: `${v.romo_name || 'Romo'} membatalkan permintaan kunjungan`, body: `Jadwal ${jadwalTeks(v.visit_date, v.visit_time)} dibatalkan.` };
    if (v.doctor_id) await this.kirim([Number(v.doctor_id)], id, pesan);
    await this.kirim(await this.pengurusWilayah(v.paroki_id, v.kabupaten_kota_id), id, { ...pesan, type: 'HEALTH_VISIT_MONITOR' });
    return { statusCode: 200, message: 'Permintaan kunjungan dibatalkan.' };
  }

  // ───────────────────────────── Chat kunjungan ─────────────────────────────

  private async pesertaChat(user: Pelaku, id: number) {
    const v = await this.visitRow(id);
    const uid = Number(user.sub);
    const pihak = Number(v.romo_id) === uid ? 'ROMO' : v.doctor_id && Number(v.doctor_id) === uid ? 'DOKTER_PENERIMA' : null;
    if (!pihak || !v.doctor_id) throw new ForbiddenException('Chat ini hanya untuk Romo dan dokter yang menangani kunjungan.');
    const lawan = pihak === 'ROMO' ? Number(v.doctor_id) : Number(v.romo_id);
    return { v, pihak: pihak as VisitViewer, lawan };
  }

  /** Pesan (terlama dulu); [setelah] = hanya pesan baru. Pesan dari lawan bicara ditandai sudah dibaca. */
  async daftarPesan(user: Pelaku, id: number, setelah = 0) {
    const { v, pihak } = await this.pesertaChat(user, id);
    await this.ds.query(`UPDATE health_visit_messages SET read_at = now() WHERE visit_id = $1 AND sender_id <> $2 AND read_at IS NULL`, [id, user.sub]);
    await this.ds.query(
      `UPDATE notifications SET is_read = true WHERE user_id = $1 AND health_visit_id = $2 AND type = 'HEALTH_CHAT_MESSAGE' AND NOT is_read`,
      [user.sub, id],
    );
    const rows = await this.ds.query(
      `SELECT m.id, m.sender_id = $2 AS "milikSaya", p.full_name AS pengirim, m.message AS pesan, m.attachment_url AS foto, m.created_at AS waktu, m.read_at AS dibaca
       FROM health_visit_messages m LEFT JOIN user_profiles p ON p.user_id = m.sender_id
       WHERE m.visit_id = $1 AND m.id > $3 ORDER BY m.id LIMIT 500`,
      [id, user.sub, setelah],
    );
    return {
      statusCode: 200,
      bisaKirim: canSeeKontak(pihak, v.status),
      lawan: pihak === 'ROMO' ? v.dokter_name : v.romo_name,
      pihak: pihak === 'ROMO' ? 'ROMO' : 'DOKTER',
      dokterId: Number(v.doctor_id),
      data: rows,
    };
  }

  async kirimPesan(user: Pelaku, id: number, teks: string, foto?: string | null) {
    const { v, pihak, lawan } = await this.pesertaChat(user, id);
    const lampiran = (foto || '').trim() || null;
    if (lampiran && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(lampiran)) throw new BadRequestException('Foto tidak valid.');
    if (lampiran && lampiran.length > 3_000_000) throw new BadRequestException('Foto terlalu besar.');
    const pesan = (teks || '').trim() || (lampiran ? 'Foto' : '');
    if (!pesan) throw new BadRequestException('Pesan kosong.');
    if (pesan.length > 2000) throw new BadRequestException('Pesan terlalu panjang (maks. 2000 huruf).');
    if (!canSeeKontak(pihak, v.status)) throw new ConflictException(`Chat sudah ditutup karena kunjungan ${VISIT_STATUS_LABEL[v.status].toLowerCase()}.`);
    const ins = await this.ds.query(
      `INSERT INTO health_visit_messages (visit_id, sender_id, message, attachment_url) VALUES ($1, $2, $3, $4) RETURNING id, created_at AS waktu`,
      [id, user.sub, pesan, lampiran],
    );
    const nama = (pihak === 'ROMO' ? v.romo_name : v.dokter_name) || (pihak === 'ROMO' ? 'Romo' : 'Dokter');
    const cuplikan = lampiran && pesan === 'Foto' ? '📷 Foto' : pesan.length > 120 ? `${pesan.slice(0, 117)}…` : pesan;
    // Satu pemberitahuan per percakapan yang belum dibaca (diperbarui), bukan satu per pesan.
    const ada = rowsOf(await this.ds.query(
      `UPDATE notifications SET body = $3, created_at = now() WHERE id = (
         SELECT id FROM notifications WHERE user_id = $1 AND health_visit_id = $2 AND type = 'HEALTH_CHAT_MESSAGE' AND NOT is_read ORDER BY id DESC LIMIT 1)
       RETURNING id`,
      [lawan, id, cuplikan],
    ));
    if (!ada.length) {
      await this.ds.query(
        `INSERT INTO notifications (user_id, health_visit_id, title, body, type, is_read) VALUES ($1, $2, $3, $4, 'HEALTH_CHAT_MESSAGE', false)`,
        [lawan, id, `Pesan dari ${nama}`.slice(0, 150), cuplikan],
      );
    }
    try {
      await this.fcm.sendPushToUsers([lawan], { title: `Pesan dari ${nama}`, body: cuplikan, data: { type: 'HEALTH_CHAT_MESSAGE', healthVisitId: String(id) } });
    } catch (err) {
      this.logger.error(`Gagal mengirim push chat kunjungan: ${(err as Error).message}`);
    }
    return { statusCode: 201, id: Number(ins[0].id), waktu: ins[0].waktu };
  }

  /** Ringkasan untuk Admin: statistik saja, tanpa keluhan (Matriks Akses Data). */
  async ringkasan() {
    const [dokter, kunjungan] = await Promise.all([
      this.ds.query(`SELECT status, COUNT(*)::int AS n FROM doctor_profiles GROUP BY status`),
      this.ds.query(`SELECT status, COUNT(*)::int AS n FROM health_visit_requests GROUP BY status`),
    ]);
    const map = (rows: Array<{ status: string; n: number }>) => Object.fromEntries(rows.map((r) => [r.status, r.n]));
    return { statusCode: 200, dokter: map(dokter), kunjungan: map(kunjungan) };
  }

  // ───────────────────────────── Pemberitahuan ─────────────────────────────

  private async kirim(userIds: number[], visitId: number | null, n: { type: string; title: string; body: string }) {
    const tujuan = Array.from(new Set(userIds.filter(Boolean)));
    if (!tujuan.length) return;
    for (const uid of tujuan) {
      await this.ds.query(
        `INSERT INTO notifications (user_id, health_visit_id, title, body, type, is_read) VALUES ($1, $2, $3, $4, $5, false)`,
        [uid, visitId, n.title.slice(0, 150), n.body, n.type],
      );
    }
    try {
      await this.fcm.sendPushToUsers(tujuan, { title: n.title, body: n.body, data: { type: n.type, healthVisitId: visitId ? String(visitId) : '' } });
    } catch (err) {
      this.logger.error(`Gagal mengirim push ${n.type}: ${(err as Error).message}`);
    }
  }
}

export { OPEN_STATUSES };
