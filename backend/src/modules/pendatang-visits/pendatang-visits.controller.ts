import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { AuthUser } from '../../common/access/access.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PendatangVisitsService } from './pendatang-visits.service';

class PendatangVisitDto {
  @IsOptional() @IsString() @MaxLength(40) tanggal?: string;
  @IsOptional() @IsString() @MaxLength(150) provinsi?: string;
  @IsOptional() @IsString() @MaxLength(150) kota?: string;
  @IsOptional() @IsString() @MaxLength(500) alamat?: string;
}

@ApiTags('Umat Pendatang')
@ApiBearerAuth('JWT-auth')
@Controller('pendatang/kunjungan')
export class PendatangVisitsController {
  constructor(private readonly visits: PendatangVisitsService) {}

  @Get()
  @ApiOperation({
    summary: 'Riwayat Kunjungan milik akun ini (termasuk tanda terhapus)',
  })
  list(@CurrentUser() user: AuthUser) {
    return this.visits.list(Number(user.sub));
  }

  @Put(':clientId')
  @ApiOperation({ summary: 'Simpan / perbarui satu kunjungan' })
  upsert(
    @CurrentUser() user: AuthUser,
    @Param('clientId') clientId: string,
    @Body() dto: PendatangVisitDto,
  ) {
    return this.visits.upsert(Number(user.sub), clientId, dto);
  }

  @Delete(':clientId')
  @ApiOperation({ summary: 'Hapus satu kunjungan' })
  remove(@CurrentUser() user: AuthUser, @Param('clientId') clientId: string) {
    return this.visits.remove(Number(user.sub), clientId);
  }
}
