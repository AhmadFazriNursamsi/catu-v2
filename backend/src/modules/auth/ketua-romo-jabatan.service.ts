import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { turunkanKetuaBerakhir } from './ketua-romo-history';

const TICK_MS = 60 * 60 * 1000; // tiap jam: pergantian tanggal (WIB) terjangkau paling lambat 1 jam
const FIRST_RUN_MS = 60 * 1000; // setelah aplikasi siap (migrasi sudah jalan)

/** Ketua Romo yang masa jabatannya habis otomatis menjadi Romo biasa; jabatan lamanya dicatat di riwayat. */
@Injectable()
export class KetuaRomoJabatanService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KetuaRomoJabatanService.name);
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
      const n = await turunkanKetuaBerakhir(this.dataSource);
      if (n > 0) this.logger.log(`${n} Ketua Romo yang masa jabatannya berakhir dijadikan Romo biasa (riwayat dicatat)`);
    } catch (e) {
      this.logger.error(`Gagal memproses akhir jabatan Ketua Romo: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
