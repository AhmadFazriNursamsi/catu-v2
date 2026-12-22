import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { KesehatanService } from '../../src/modules/kesehatan/kesehatan.service';
import { KonsultasiService } from '../../src/modules/kesehatan/konsultasi.service';
import { Fixture, connect, describeDb, disconnect } from './db-fixture';

describeDb('Konsultasi Kesehatan Romo v2 (PostgreSQL sungguhan)', () => {
  let ds: DataSource;
  let fx: Fixture;
  let kes: KesehatanService;
  let svc: KonsultasiService;
  let t: Awaited<ReturnType<Fixture['territory']>>;
  let umum: number;
  let gigi: number;
  const push = jest.fn().mockResolvedValue({ sent: 0, failed: 0 });
  const as = (u: { id: number; roleCode: string }) => ({ sub: u.id, roleCode: u.roleCode });
  const notif = async (userId: number, id: number) =>
    (await ds.query(`SELECT type, body FROM notifications WHERE user_id = $1 AND health_consultation_id = $2 ORDER BY id`, [userId, id])) as Array<{ type: string; body: string }>;

  beforeAll(async () => {
    ds = await connect();
    fx = new Fixture(ds);
    kes = new KesehatanService(ds, { sendPushToUsers: push } as any, { log: jest.fn() } as any);
    svc = new KonsultasiService(ds, { sendPushToUsers: push } as any, kes);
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

  async function dokter(parokiId: number, keahlianId = umum, kotaId?: number, setujui = true) {
    const u = await fx.user('UMAT', { parokiId, kotaId });
    await kes.simpanProfilDokter(as(u), { keahlianId, strNumber: `STR${u.id}000123`, lokasiDinas: 'RS Uji' });
    if (setujui) await kes.verifikasiDokter(as(await fx.user('ADMIN')), u.id, true);
    return u;
  }
  async function pengurus(parokiId: number, kotaId?: number) {
    const p = await fx.user('PENGURUS_LINGKUNGAN', { parokiId, kotaId });
    await ds.query(`UPDATE user_profiles SET pengurus_position = 'Sekretaris' WHERE user_id = $1`, [p.id]);
    return p;
  }

  it('Romo Paroki: semua dokter terverifikasi (paroki sendiri di atas); chat privat; pengurus status saja; diakhiri', async () => {
    const romo = await fx.user('ROMO_PAROKI', { parokiId: t.paroki1, kotaId: t.kota1 });
    const dSini = await dokter(t.paroki1, gigi);
    const dJauh = await dokter(t.paroki2, umum, t.kota2);
    const dBelum = await dokter(t.paroki1, umum, undefined, false);
    const p1 = await pengurus(t.paroki1);
    const p2 = await pengurus(t.paroki2);

    const daftar = (await svc.daftarDokter(as(romo))).data;
    const ids = daftar.map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining([dSini.id, dJauh.id]));
    expect(ids).not.toContain(dBelum.id);
    expect(ids.indexOf(dSini.id)).toBeLessThan(ids.indexOf(dJauh.id));
    expect(daftar.find((d) => d.id === dSini.id)!.dekat).toBe(true);
    expect((await svc.daftarDokter(as(romo), undefined, umum)).data.map((d) => d.id)).not.toContain(dSini.id);
    await expect(svc.daftarDokter(as(dSini))).rejects.toThrow(ForbiddenException);
    await expect(svc.mulai(as(romo), dBelum.id, 'Halo dok')).rejects.toThrow(NotFoundException);
    // Foto profil: null bila belum dipasang (aplikasi memakai gambar bawaan); dokter belum terverifikasi tidak diberikan.
    expect(daftar.find((d) => d.id === dSini.id)!.adaFoto).toBe(false);
    expect((await svc.fotoDokter(dSini.id)).foto).toBeNull();
    await ds.query(`UPDATE user_profiles SET avatar_url = 'data:image/png;base64,AAAA' WHERE user_id = ANY($1)`, [[dSini.id, dBelum.id]]);
    expect((await svc.fotoDokter(dSini.id)).foto).toBe('data:image/png;base64,AAAA');
    expect((await svc.fotoDokter(dBelum.id)).foto).toBeNull();
    expect((await svc.daftarDokter(as(romo))).data.find((d) => d.id === dSini.id)!.adaFoto).toBe(true);

    // Dokter paroki lain pun boleh dipilih.
    const m = await svc.mulai(as(romo), dJauh.id, 'Dok, saya pusing sejak kemarin.');
    const id = m.konsultasiId;
    expect(m.baru).toBe(true);
    expect((await notif(dJauh.id, id)).map((n) => n.type)).toEqual(['HEALTH_CONSULT_NEW']);
    expect((await notif(p1.id, id)).map((n) => n.type)).toEqual(['HEALTH_CONSULT_MONITOR']);
    expect(await notif(p2.id, id)).toHaveLength(0);
    // Pesan pengurus tidak memuat isi chat.
    expect((await notif(p1.id, id))[0].body).not.toContain('pusing');

    // Satu konsultasi terbuka per pasangan: mulai lagi = lanjut di konsultasi yang sama.
    const lagi = await svc.mulai(as(romo), dJauh.id, 'Tambahan: tensi 160/100.');
    expect(lagi).toMatchObject({ konsultasiId: id, baru: false });
    expect((await ds.query(`SELECT COUNT(*)::int AS n FROM health_consultations WHERE romo_id = $1`, [romo.id]))[0].n).toBe(1);

    // Chat: hanya Romo & dokter; pengurus dan dokter lain tidak.
    await svc.kirimPesan(as(dJauh), id, 'Ada nyeri dada atau sesak?');
    const chatRomo = await svc.daftarPesan(as(romo), id);
    expect(chatRomo.data.map((x: { pesan: string }) => x.pesan)).toEqual(['Dok, saya pusing sejak kemarin.', 'Tambahan: tensi 160/100.', 'Ada nyeri dada atau sesak?']);
    expect(chatRomo).toMatchObject({ bisaKirim: true, status: 'OPEN' });
    await expect(svc.daftarPesan(as(p1), id)).rejects.toThrow(ForbiddenException);
    await expect(svc.daftarPesan(as(dSini), id)).rejects.toThrow(ForbiddenException);
    await expect(svc.kirimPesan(as(p1), id, 'halo')).rejects.toThrow(ForbiddenException);

    // Pengurus melihat status saja.
    const lihat = (await svc.detail(as(p1), id)).data;
    expect(lihat).toMatchObject({ sebagai: 'PENGURUS', status: 'OPEN', pesanTerakhir: null, bisaKirim: false });
    expect((await svc.daftar(as(p1))).data.map((k) => k.id)).toContain(id);
    expect((await svc.daftar(as(p2))).data.map((k) => k.id)).not.toContain(id);
    await expect(svc.detail(as(p2), id)).rejects.toThrow(ForbiddenException);

    // Dokter: daftar memuat konsultasi + jumlah belum dibaca.
    const milikDokter = (await svc.daftar(as(dJauh))).data.find((k) => k.id === id)!;
    expect(milikDokter).toMatchObject({ sebagai: 'DOKTER', belumDibaca: 2, pesanTerakhir: 'Ada nyeri dada atau sesak?' });

    // Diakhiri dokter: chat hanya dibaca, Romo & pengurus diberi tahu.
    await svc.akhiri(as(dJauh), id);
    expect((await notif(romo.id, id)).map((n) => n.type)).toContain('HEALTH_CONSULT_CLOSED');
    expect((await notif(p1.id, id)).map((n) => n.type)).toEqual(['HEALTH_CONSULT_MONITOR', 'HEALTH_CONSULT_MONITOR']);
    await expect(svc.kirimPesan(as(romo), id, 'Dok?')).rejects.toThrow(ConflictException);
    expect((await svc.daftarPesan(as(romo), id))).toMatchObject({ bisaKirim: false, status: 'CLOSED' });
    // Setelah selesai, Romo boleh memulai konsultasi baru dengan dokter yang sama.
    const baru = await svc.mulai(as(romo), dJauh.id, 'Dok, kambuh lagi.');
    expect(baru.baru).toBe(true);
    expect(baru.konsultasiId).not.toBe(id);
  });

  it('Romo Ordo: dokter sekota di atas, pengurus sekota diberi tahu; 7 hari tanpa pesan = ditutup otomatis; dokter berhenti = ditutup', async () => {
    const romo = await fx.user('ROMO_ORDO', { kotaId: t.kota2 });
    const dKota = await dokter(t.paroki1, umum, t.kota2);
    const dLain = await dokter(t.paroki1, umum, t.kota1);
    const pKota = await pengurus(t.paroki1, t.kota2);
    const pLain = await pengurus(t.paroki1, t.kota1);
    const ids = (await svc.daftarDokter(as(romo))).data.map((d) => d.id);
    expect(ids.indexOf(dKota.id)).toBeLessThan(ids.indexOf(dLain.id));

    const a = (await svc.mulai(as(romo), dKota.id, 'Dok, batuk.')).konsultasiId;
    const b = (await svc.mulai(as(romo), dLain.id, 'Dok, mata merah.')).konsultasiId;
    expect((await notif(pKota.id, a)).map((n) => n.type)).toEqual(['HEALTH_CONSULT_MONITOR']);
    expect(await notif(pLain.id, a)).toHaveLength(0);

    await ds.query(`UPDATE health_consultations SET last_message_at = now() - interval '8 days' WHERE id = $1`, [a]);
    await svc.syncStatus(true);
    expect((await svc.detail(as(romo), a)).data.status).toBe('AUTO_CLOSED');
    expect((await notif(dKota.id, a)).map((n) => n.type)).toContain('HEALTH_CONSULT_CLOSED');
    expect((await svc.detail(as(romo), b)).data.status).toBe('OPEN');

    await kes.hapusProfilDokter(dLain.id);
    await svc.tutupMilikDokter(dLain.id);
    expect((await svc.detail(as(romo), b)).data.status).toBe('CLOSED');
    expect((await svc.daftarDokter(as(romo))).data.map((d) => d.id)).not.toContain(dLain.id);
  });
});
