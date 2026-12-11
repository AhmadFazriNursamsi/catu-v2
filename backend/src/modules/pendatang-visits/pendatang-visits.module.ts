import { Module } from '@nestjs/common';
import { PendatangVisitsController } from './pendatang-visits.controller';
import { PendatangVisitsService } from './pendatang-visits.service';

@Module({
  controllers: [PendatangVisitsController],
  providers: [PendatangVisitsService],
})
export class PendatangVisitsModule {}
