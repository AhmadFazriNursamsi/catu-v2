import { Module } from '@nestjs/common';
import { KesehatanController } from './kesehatan.controller';
import { KesehatanJadwalService } from './kesehatan-jadwal.service';
import { KesehatanService } from './kesehatan.service';
import { KonsultasiService } from './konsultasi.service';

@Module({
  controllers: [KesehatanController],
  providers: [KesehatanService, KonsultasiService, KesehatanJadwalService],
})
export class KesehatanModule {}
