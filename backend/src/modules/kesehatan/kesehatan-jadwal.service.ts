import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { KesehatanService } from './kesehatan.service';
import { KonsultasiService } from './konsultasi.service';

/** Konsultasi tanpa pesan 7 hari ditutup otomatis; status kunjungan otomatis (H+1 berlangsung, H+2 ditutup, lewat jadwal tanpa dokter = gagal) dijalankan tiap jam. */
@Injectable()
export class KesehatanJadwalService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KesehatanJadwalService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly svc: KesehatanService,
    private readonly konsultasi: KonsultasiService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.svc.syncStatus(true).catch((e) => this.logger.error(`Gagal memperbarui status kunjungan: ${(e as Error).message}`));
      this.konsultasi.syncStatus(true).catch((e) => this.logger.error(`Gagal menutup konsultasi lama: ${(e as Error).message}`));
    }, 60 * 60 * 1000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
