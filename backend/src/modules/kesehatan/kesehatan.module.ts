import { Module } from '@nestjs/common';
import { KesehatanController } from './kesehatan.controller';
import { KesehatanJadwalService } from './kesehatan-jadwal.service';
import { KesehatanService } from './kesehatan.service';

@Module({
  controllers: [KesehatanController],
  providers: [KesehatanService, KesehatanJadwalService],
})
export class KesehatanModule {}
