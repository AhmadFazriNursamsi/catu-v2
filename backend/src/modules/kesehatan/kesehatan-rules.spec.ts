import { autoStatus, canSeeKeluhan, canSeeKontak, dayDiff, isIsoDate, kodeKeahlian, normalizeStr, scheduleError } from './kesehatan-rules';
import { jadwalTeks, nowWib, rowsOf } from './kesehatan.service';

describe('aturan Layanan Kesehatan', () => {
  it('STR: dinormalkan, format aneh ditolak', () => {
    expect(normalizeStr(' 3121100320145678 ')).toBe('3121100320145678');
    expect(normalizeStr('ab-12.345/xy')).toBe('AB-12.345/XY');
    expect(normalizeStr('123')).toBeNull();
    expect(normalizeStr('<script>')).toBeNull();
  });

  it('tanggal & jadwal: hari ini (jam belum lewat) s/d 60 hari', () => {
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(dayDiff('2026-12-23', '2026-12-21')).toBe(2);
    expect(scheduleError('2026-12-21', '10:00', '2026-12-21', '09:30')).toBeNull();
    expect(scheduleError('2026-12-21', '09:00', '2026-12-21', '09:30')).toMatch(/sudah lewat/);
    expect(scheduleError('2026-12-20', '10:00', '2026-12-21', '09:30')).toMatch(/sudah lewat/);
    expect(scheduleError('2027-03-01', '10:00', '2026-12-21', '09:30')).toMatch(/60 hari/);
    expect(scheduleError('2026-12-22', '25:00', '2026-12-21', '09:30')).toMatch(/Jam/);
  });

  it('status otomatis mengikuti siklus pelayanan (BR-11)', () => {
    expect(autoStatus('PENDING', '2026-12-21', '2026-12-21')).toBe('PENDING');
    expect(autoStatus('PENDING', '2026-12-20', '2026-12-21')).toBe('FAILED');
    expect(autoStatus('CONFIRMED', '2026-12-20', '2026-12-21')).toBe('IN_PROGRESS');
    expect(autoStatus('CONFIRMED', '2026-12-19', '2026-12-21')).toBe('AUTO_CLOSED');
    expect(autoStatus('IN_PROGRESS', '2026-12-19', '2026-12-21')).toBe('AUTO_CLOSED');
    expect(autoStatus('DONE', '2026-12-01', '2026-12-21')).toBe('DONE');
  });

  it('keluhan & kontak hanya Romo dan dokter penerima (BR-08)', () => {
    expect([canSeeKeluhan('ROMO'), canSeeKeluhan('DOKTER_PENERIMA'), canSeeKeluhan('DOKTER_CALON'), canSeeKeluhan('PENGURUS')]).toEqual([true, true, false, false]);
    expect(canSeeKontak('DOKTER_PENERIMA', 'CONFIRMED')).toBe(true);
    expect(canSeeKontak('DOKTER_PENERIMA', 'DONE')).toBe(false);
    expect(canSeeKontak('PENGURUS', 'CONFIRMED')).toBe(false);
  });

  it('kode keahlian & teks jadwal', () => {
    expect(kodeKeahlian('Spesialis Kulit & Kelamin', 'SPESIALIS')).toBe('SP_KULIT_KELAMIN');
    expect(kodeKeahlian('Dokter Umum', 'UMUM')).toBe('DOKTER_UMUM');
    expect(jadwalTeks('2026-12-23', '09:00')).toBe('Rab, 23 Des 09.00');
    expect(nowWib(new Date('2026-12-21T17:30:00Z'))).toEqual({ date: '2026-12-22', time: '00:30' });
  });
});

describe('rowsOf', () => {
  it('membuka [baris, jumlah] dari UPDATE ... RETURNING; SELECT tetap', () => {
    expect(rowsOf([[{ id: 1 }], 1])).toEqual([{ id: 1 }]);
    expect(rowsOf([[], 0])).toEqual([]);
    expect(rowsOf([{ id: 1 }, { id: 2 }])).toEqual([{ id: 1 }, { id: 2 }]);
  });
});
