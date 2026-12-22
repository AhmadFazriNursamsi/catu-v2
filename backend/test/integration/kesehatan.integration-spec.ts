import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { KesehatanService, nowWib } from '../../src/modules/kesehatan/kesehatan.service';
import { Fixture, connect, describeDb, disconnect } from './db-fixture';

describeDb('Layanan Kesehatan Romo v1 (PostgreSQL sungguhan)', () => {
  let ds: DataSource;
  let fx: Fixture;
  let svc: KesehatanService;
  let t: Awaited<ReturnType<Fixture['territory']>>;
  let umum: number;
  let gigi: number;
  const push = jest.fn().mockResolvedValue({ sent: 0, failed: 0 });
  const as = (u: { id: number; roleCode: string }) => ({ sub: u.id, roleCode: u.roleCode });
  const besok = () => new Date(Date.parse(`${nowWib().date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const notif = async (userId: number, visitId: number) =>
    (await ds.query(`SELECT type, body FROM notifications WHERE user_id = $1 AND health_visit_id = $2 AND type <> 'HEALTH_CHAT_MESSAGE' ORDER BY id`, [userId, visitId])) as Array<{ type: string; body: string }>;

  beforeAll(async () => {
    ds = await connect();
    fx = new Fixture(ds);
    svc = new KesehatanService(ds, { sendPushToUsers: push } as any, { log: jest.fn() } as any);
    t = await fx.territory();
    umum = Number((await ds.query(`SELECT id FROM doctor_keahlian WHERE kode = 'UMUM'`))[0].id);
    gigi = Number((await ds.query(`SELECT id FROM doctor_keahlian WHERE kode = 'GIGI'`))[0].id);
  });
  afterAll(async () => {
    try {
      await fx.cleanup();
    } finally {
      await disconnect();
    }
  });

  async function dokter(parokiId: number, keahlianId = umum, kotaId?: number) {
    const u = await fx.user('UMAT', { parokiId, kotaId });
    await svc.simpanProfilDokter(as(u), { keahlianId, strNumber: `STR${u.id}000123`, lokasiDinas: 'RS Uji' });
    const admin = await fx.user('ADMIN');
    await svc.verifikasiDokter(as(admin), u.id, true);
    return u;
  }

  it('dokter baru menunggu verifikasi; belum disetujui = tidak menerima permintaan; tolak wajib beralasan', async () => {
    const u = await fx.user('UMAT', { parokiId: t.paroki1 });
    const admin = await fx.user('ADMIN');
    await svc.simpanProfilDokter(as(u), { keahlianId: gigi, strNumber: 'str 9988776655', lokasiDinas: 'Klinik Uji' });
    expect((await svc.profilDokterSaya(u.id)).data).toMatchObject({ status: 'PENDING', strNumber: 'STR 9988776655' });
    await expect(svc.verifikasiDokter(as(admin), u.id, false, '')).rejects.toThrow(BadRequestException);
    await svc.verifikasiDokter(as(admin), u.id, false, 'Foto STR buram');
    expect((await svc.profilDokterSaya(u.id)).data).toMatchObject({ status: 'REJECTED', alasanDitolak: 'Foto STR buram' });
    const n = await ds.query(`SELECT type FROM notifications WHERE user_id = $1`, [u.id]);
    expect(n.map((x: { type: string }) => x.type)).toEqual(['DOCTOR_REJECTED']);
    const romo = await fx.user('ROMO_PAROKI', { parokiId: t.paroki1 });
    await expect(svc.simpanProfilDokter(as(romo), { keahlianId: umum, strNumber: '1234567890', lokasiDinas: 'RS' })).rejects.toThrow(ForbiddenException);
  });

  it('alur lengkap Romo Paroki: hanya dokter 1 paroki & keahlian sama yang diberi tahu; keluhan rahasia; pengurus status saja', async () => {
    const romo = await fx.user('ROMO_PAROKI', { parokiId: t.paroki1 });
    const dA = await dokter(t.paroki1);
    const dGigi = await dokter(t.paroki1, gigi);
    const dLain = await dokter(t.paroki2);
    const pengurus = await fx.user('PENGURUS_LINGKUNGAN', { parokiId: t.paroki1 });
    await ds.query(`UPDATE user_profiles SET pengurus_position = 'Sekretaris' WHERE user_id = $1`, [pengurus.id]);

    const tersedia = (await svc.keahlianTersedia(as(romo))).data.map((k: { id: number }) => Number(k.id));
    expect(tersedia).toEqual(expect.arrayContaining([umum, gigi]));
    const { id } = await svc.buatKunjungan(as(romo), { keahlianId: umum, keluhan: 'Demam sejak 2 hari', tanggal: besok(), jam: '09:00', alamat: 'Pastoran St. Yosef' });

    expect((await notif(dA.id, id)).map((n) => n.type)).toEqual(['HEALTH_VISIT_REQUEST']);
    expect((await notif(dA.id, id))[0].body).not.toContain('Demam');
    expect(await notif(dGigi.id, id)).toHaveLength(0);
    expect(await notif(dLain.id, id)).toHaveLength(0);
    expect((await notif(pengurus.id, id)).map((n) => n.type)).toEqual(['HEALTH_VISIT_MONITOR']);

    const calon = (await svc.detailKunjungan(as(dA), id)).data;
    expect(calon).toMatchObject({ sebagai: 'DOKTER_CALON', keluhan: null, aksi: { terima: true } });
    await expect(svc.detailKunjungan(as(dLain), id)).rejects.toThrow(ForbiddenException);
    const lihatPengurus = (await svc.detailKunjungan(as(pengurus), id)).data;
    expect(lihatPengurus).toMatchObject({ sebagai: 'PENGURUS', keluhan: null, alamat: null });

    await expect(svc.terimaKunjungan(as(dGigi), id)).rejects.toThrow(ForbiddenException);
    await svc.terimaKunjungan(as(dA), id);
    // Selama kunjungan berjalan, Romo tidak bisa meminta kunjungan baru.
    await expect(svc.keahlianTersedia(as(romo))).rejects.toThrow(/sedang berjalan/);
    await expect(svc.buatKunjungan(as(romo), { keahlianId: umum, keluhan: 'Batuk juga', tanggal: besok(), jam: '10:00', alamat: 'Pastoran' })).rejects.toThrow(/sedang berjalan/);
    const penerima = (await svc.detailKunjungan(as(dA), id)).data;
    expect(penerima).toMatchObject({ sebagai: 'DOKTER_PENERIMA', keluhan: 'Demam sejak 2 hari', status: 'CONFIRMED' });
    expect(penerima.chat).toEqual({ ada: true, bisaKirim: true });
    // Chat privat: hanya Romo & dokter penerima; pengurus & dokter lain tidak bisa.
    await svc.kirimPesan(as(romo), id, 'Dok, saya di kamar lantai 2');
    await svc.kirimPesan(as(romo), id, 'Pintu samping terbuka');
    await svc.kirimPesan(as(dA), id, 'Baik Romo, saya datang jam 9');
    await expect(svc.kirimPesan(as(romo), id, '', 'data:text/html;base64,PGI+')).rejects.toThrow(/Foto tidak valid/);
    await expect(svc.daftarPesan(as(pengurus), id)).rejects.toThrow(ForbiddenException);
    await expect(svc.kirimPesan(as(dGigi), id, 'halo')).rejects.toThrow(ForbiddenException);
    const chatDokter = await svc.daftarPesan(as(dA), id);
    expect(chatDokter.data.map((m: { pesan: string }) => m.pesan)).toEqual(['Dok, saya di kamar lantai 2', 'Pintu samping terbuka', 'Baik Romo, saya datang jam 9']);
    expect((await svc.daftarPesan(as(romo), id, Number(chatDokter.data[1].id))).data).toHaveLength(1);
    // Dua pesan Romo = satu pemberitahuan chat untuk dokter (diperbarui), sudah terbaca saat chat dibuka.
    const nChat = await ds.query(`SELECT is_read, body FROM notifications WHERE user_id = $1 AND health_visit_id = $2 AND type = 'HEALTH_CHAT_MESSAGE'`, [dA.id, id]);
    expect(nChat).toEqual([{ is_read: true, body: 'Pintu samping terbuka' }]);
    await svc.kirimPesan(as(romo), id, '', 'data:image/jpeg;base64,/9j/AA==');
    const akhir = (await svc.daftarPesan(as(dA), id)).data.at(-1);
    expect(akhir).toMatchObject({ pesan: 'Foto', foto: 'data:image/jpeg;base64,/9j/AA==' });
    expect((await notif(romo.id, id)).map((n) => n.type)).toEqual(['HEALTH_VISIT_ACCEPTED']);
    expect((await notif(pengurus.id, id))).toHaveLength(2);

    // Belum tanggalnya: belum boleh diselesaikan.
    await expect(svc.selesaikanKunjungan(as(dA), id)).rejects.toThrow(ConflictException);
    await ds.query(`UPDATE health_visit_requests SET visit_date = $2::date WHERE id = $1`, [id, nowWib().date]);
    await svc.selesaikanKunjungan(as(dA), id);
    expect((await svc.detailKunjungan(as(romo), id)).data).toMatchObject({ status: 'DONE', chat: { ada: true, bisaKirim: false } });
    await expect(svc.kirimPesan(as(romo), id, 'Terima kasih')).rejects.toThrow(/ditutup/);
    expect((await svc.daftarPesan(as(romo), id)).data).toHaveLength(4);
    // Setelah selesai, Romo bisa meminta kunjungan baru lagi.
    expect((await svc.keahlianTersedia(as(romo))).data.length).toBeGreaterThan(0);
  });

  it('dua dokter menekan Terima bersamaan: tepat satu berhasil (10 percobaan)', async () => {
    const romo = await fx.user('ROMO_PAROKI', { parokiId: t.paroki2 });
    const d1 = await dokter(t.paroki2);
    const d2 = await dokter(t.paroki2);
    for (let i = 0; i < 10; i++) {
      const { id } = await svc.buatKunjungan(as(romo), { keahlianId: umum, keluhan: 'Batuk lama', tanggal: besok(), jam: '10:00', alamat: 'Pastoran' });
      const hasil = await Promise.allSettled([svc.terimaKunjungan(as(d1), id), svc.terimaKunjungan(as(d2), id)]);
      expect(hasil.filter((h) => h.status === 'fulfilled')).toHaveLength(1);
      const kalah = hasil.find((h) => h.status === 'rejected') as PromiseRejectedResult;
      expect(kalah.reason).toBeInstanceOf(ConflictException);
      await svc.batalkanKunjungan(as(romo), id);
    }
  });

  it('Romo Ordo: dokter satu kota (bukan paroki); keahlian tanpa dokter ditolak; hanya 1 permintaan belum selesai', async () => {
    const romo = await fx.user('ROMO_ORDO', { kotaId: t.kota2 });
    const dKota = await dokter(t.paroki1, umum, t.kota2);
    const dKotaLain = await dokter(t.paroki1, umum, t.kota1);
    const pKota = await fx.user('PENGURUS_LINGKUNGAN', { parokiId: t.paroki1, kotaId: t.kota2 });
    const pKotaLain = await fx.user('PENGURUS_LINGKUNGAN', { parokiId: t.paroki1, kotaId: t.kota1 });
    await ds.query(`UPDATE user_profiles SET pengurus_position = 'Sekretaris' WHERE user_id = ANY($1)`, [[pKota.id, pKotaLain.id]]);
    await expect(svc.buatKunjungan(as(romo), { keahlianId: gigi, keluhan: 'Sakit gigi', tanggal: besok(), jam: '10:00', alamat: 'Biara' })).rejects.toThrow(/Belum ada dokter/);
    const ids = [(await svc.buatKunjungan(as(romo), { keahlianId: umum, keluhan: 'Pusing berat', tanggal: besok(), jam: '11:00', alamat: 'Biara' })).id];
    expect(await notif(dKota.id, ids[0])).toHaveLength(1);
    expect(await notif(dKotaLain.id, ids[0])).toHaveLength(0);
    // Pengurus: Romo Ordo tanpa paroki → pengurus di kota yang sama ikut memantau, kota lain tidak.
    expect((await notif(pKota.id, ids[0])).map((n) => n.type)).toEqual(['HEALTH_VISIT_MONITOR']);
    expect(await notif(pKotaLain.id, ids[0])).toHaveLength(0);
    expect((await svc.detailKunjungan(as(pKota), ids[0])).data.keluhan).toBeNull();
    expect((await svc.daftarKunjungan(as(pKota))).data.map((v) => v.id)).toContain(ids[0]);
    await expect(svc.detailKunjungan(as(pKotaLain), ids[0])).rejects.toThrow();
    // Masih menunggu dokter = belum selesai: tidak bisa minta lagi, sampai dibatalkan.
    await expect(svc.buatKunjungan(as(romo), { keahlianId: umum, keluhan: 'Pusing berat', tanggal: besok(), jam: '11:00', alamat: 'Biara' })).rejects.toThrow(/masih menunggu dokter/);
    await expect(svc.keahlianTersedia(as(romo))).rejects.toThrow(/masih menunggu dokter/);
    await svc.batalkanKunjungan(as(romo), ids[0]);
    await svc.buatKunjungan(as(romo), { keahlianId: umum, keluhan: 'Pusing berat', tanggal: besok(), jam: '11:00', alamat: 'Biara' });
  });

  it('status otomatis: lewat jadwal tanpa dokter = Gagal; diterima H+1 berlangsung, H+2 ditutup', async () => {
    // Tiap Romo hanya boleh 1 permintaan belum selesai, jadi tiga kasus memakai tiga Romo.
    const romo = await fx.user('ROMO_PAROKI', { parokiId: t.paroki1 });
    const romoB = await fx.user('ROMO_PAROKI', { parokiId: t.paroki1 });
    const romoC = await fx.user('ROMO_PAROKI', { parokiId: t.paroki1 });
    const d = await dokter(t.paroki1);
    const a = (await svc.buatKunjungan(as(romo), { keahlianId: umum, keluhan: 'Lemas', tanggal: besok(), jam: '08:00', alamat: 'Pastoran' })).id;
    const b = (await svc.buatKunjungan(as(romoB), { keahlianId: umum, keluhan: 'Lemas', tanggal: besok(), jam: '08:00', alamat: 'Pastoran' })).id;
    const c = (await svc.buatKunjungan(as(romoC), { keahlianId: umum, keluhan: 'Lemas', tanggal: besok(), jam: '08:00', alamat: 'Pastoran' })).id;
    await svc.terimaKunjungan(as(d), b);
    await svc.terimaKunjungan(as(d), c);
    await ds.query(`UPDATE health_visit_requests SET visit_date = CURRENT_DATE - 1 WHERE id = ANY($1)`, [[a, b]]);
    await ds.query(`UPDATE health_visit_requests SET visit_date = CURRENT_DATE - 3 WHERE id = $1`, [c]);
    await svc.syncStatus(true);
    const st = async (id: number) => (await ds.query('SELECT status FROM health_visit_requests WHERE id = $1', [id]))[0].status;
    expect([await st(a), await st(b), await st(c)]).toEqual(['FAILED', 'IN_PROGRESS', 'AUTO_CLOSED']);
    expect((await notif(romo.id, a)).map((n) => n.type)).toContain('HEALTH_VISIT_FAILED');
    await expect(svc.hapusProfilDokter(d.id)).rejects.toThrow(/Masih ada 1 kunjungan/);
  });
});
