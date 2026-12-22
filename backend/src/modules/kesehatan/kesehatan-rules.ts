/**
 * Aturan murni Layanan Kesehatan Romo (tanpa basis data), dipakai service & diuji terpisah.
 * Rujukan: dokumen Proses Bisnis Layanan Kesehatan Romo (BR-01 .. BR-14).
 */

/** Peran yang boleh menjadi Dokter Relawan: umat terdaftar (termasuk pengurus & koordinator). Bukan Romo, bukan admin, bukan umat pendatang. */
export const DOCTOR_ROLES = ['UMAT', 'PENGURUS_LINGKUNGAN', 'KOORDINATOR', 'KOORDINATOR_KEUSKUPAN'];
export const ROMO_ROLES_KESEHATAN = ['ROMO_PAROKI', 'ROMO_ORDO'];

export type VisitStatus = 'PENDING' | 'CONFIRMED' | 'IN_PROGRESS' | 'DONE' | 'AUTO_CLOSED' | 'FAILED' | 'CANCELLED';
export const OPEN_STATUSES: VisitStatus[] = ['PENDING', 'CONFIRMED', 'IN_PROGRESS'];

export const VISIT_STATUS_LABEL: Record<VisitStatus, string> = {
  PENDING: 'Menunggu Dokter',
  CONFIRMED: 'Kehadiran Dikonfirmasi',
  IN_PROGRESS: 'Sedang Berlangsung',
  DONE: 'Telah Selesai',
  AUTO_CLOSED: 'Ditutup Otomatis',
  FAILED: 'Gagal (tidak ada dokter)',
  CANCELLED: 'Dibatalkan Romo',
};

/** Nomor STR: huruf/angka, boleh titik/strip/spasi, 6–40 karakter. Disimpan tanpa spasi berlebih. */
export function normalizeStr(raw: unknown): string | null {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
  return /^[A-Za-z0-9][A-Za-z0-9 .\/-]{5,39}$/.test(s) ? s.toUpperCase() : null;
}

/** 'YYYY-MM-DD' sah (tanggal kalender nyata). */
export function isIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isHhMm(s: unknown): s is string {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** Selisih hari kalender a - b (keduanya 'YYYY-MM-DD'). */
export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

/** Jadwal kunjungan: hari ini (WIB) sampai 60 hari ke depan; bila hari ini, jamnya belum lewat. */
export function scheduleError(date: unknown, time: unknown, todayWib: string, nowHhMmWib: string): string | null {
  if (!isIsoDate(date)) return 'Tanggal kunjungan tidak valid.';
  if (!isHhMm(time)) return 'Jam kunjungan tidak valid.';
  const diff = dayDiff(date, todayWib);
  if (diff < 0) return 'Tanggal kunjungan sudah lewat.';
  if (diff > 60) return 'Tanggal kunjungan paling lambat 60 hari dari sekarang.';
  if (diff === 0 && time <= nowHhMmWib) return 'Jam kunjungan hari ini sudah lewat.';
  return null;
}

/**
 * Status otomatis (BR-11), dihitung dari tanggal kunjungan terhadap hari ini (WIB):
 * PENDING lewat tanggal -> FAILED; CONFIRMED H+1 -> IN_PROGRESS; CONFIRMED/IN_PROGRESS H+2 -> AUTO_CLOSED.
 */
export function autoStatus(status: VisitStatus, visitDate: string, todayWib: string): VisitStatus {
  const lewat = dayDiff(todayWib, visitDate);
  if (status === 'PENDING' && lewat >= 1) return 'FAILED';
  if ((status === 'CONFIRMED' || status === 'IN_PROGRESS') && lewat >= 2) return 'AUTO_CLOSED';
  if (status === 'CONFIRMED' && lewat >= 1) return 'IN_PROGRESS';
  return status;
}

/** Siapa melihat apa (Matriks Akses Data). Keluhan hanya Romo pemilik & dokter yang sudah menerima (BR-08). */
export type VisitViewer = 'ROMO' | 'DOKTER_PENERIMA' | 'DOKTER_CALON' | 'PENGURUS';

export function canSeeKeluhan(v: VisitViewer): boolean {
  return v === 'ROMO' || v === 'DOKTER_PENERIMA';
}

/** Kontak (nomor WA) pihak lain baru dibuka setelah dokter menerima dan selama kunjungan belum selesai. */
export function canSeeKontak(v: VisitViewer, status: VisitStatus): boolean {
  return (v === 'ROMO' || v === 'DOKTER_PENERIMA') && (status === 'CONFIRMED' || status === 'IN_PROGRESS');
}

/** Kode keahlian dari nama: "Spesialis Kulit & Kelamin" -> "SP_KULIT_KELAMIN" (unik dijaga basis data). */
export function kodeKeahlian(nama: string, jenis: string): string {
  const slug = nama
    .toUpperCase()
    .normalize('NFKD')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^SPESIALIS_/, '')
    .slice(0, 34);
  return jenis === 'SPESIALIS' ? `SP_${slug}` : slug || jenis;
}
