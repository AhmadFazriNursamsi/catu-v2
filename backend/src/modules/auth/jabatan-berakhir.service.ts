import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { turunkanKetuaBerakhir } from './ketua-romo-history';
import { turunkanPengurusBerakhir } from './pengurus-jabatan-history';

const TICK_MS = 60 * 60 * 1000; // tiap jam: pergantian tanggal (WIB) terjangkau paling lambat 1 jam
const FIRST_RUN_MS = 60 * 1000; // setelah aplikasi siap (migrasi sudah jalan)

/**
 * Jabatan yang masanya habis (atau dinonaktifkan) ditutup otomatis dan dicatat di riwayat:
 * Ketua Romo -> Romo biasa; Pengurus Lingkungan & Koordinator -> Umat biasa.
 */
@Injectable()
export class JabatanBerakhirService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JabatanBerakhirService.name);
  private timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const first = setTimeout(() => void this.tick(), FIRST_RUN_MS);
    const every = setInterval(() => void this.tick(), TICK_MS);
    first.unref();
    every.unref();
    this.timers = [first, every];
  }

  onModuleDestroy() {
    this.timers.forEach((t) => clearTimeout(t));
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const romo = await turunkanKetuaBerakhir(this.dataSource);
      if (romo > 0) this.logger.log(`${romo} Ketua Romo yang masa jabatannya berakhir dijadikan Romo biasa (riwayat dicatat)`);
      const pengurus = await turunkanPengurusBerakhir(this.dataSource);
      if (pengurus > 0) this.logger.log(`${pengurus} Pengurus/Koordinator yang masa jabatannya berakhir dijadikan Umat (riwayat dicatat)`);
    } catch (e) {
      this.logger.error(`Gagal memproses akhir masa jabatan: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
