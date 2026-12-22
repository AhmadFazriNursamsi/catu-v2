import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import type { AuthUser } from '../../common/access/access.service';
import { ADMIN_ROLES } from '../../common/access/role-groups';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { KesehatanService } from './kesehatan.service';
import { KonsultasiService } from './konsultasi.service';

class ProfilDokterDto {
  @IsInt() @Min(1) keahlianId!: number;
  @IsString() @MaxLength(60) strNumber!: string;
  @IsString() @MaxLength(255) lokasiDinas!: string;
}

class KunjunganDto {
  @IsInt() @Min(1) keahlianId!: number;
  @IsString() @MaxLength(1000) keluhan!: string;
  @IsString() @MaxLength(10) tanggal!: string;
  @IsString() @MaxLength(5) jam!: string;
  @IsString() @MaxLength(500) alamat!: string;
}

class PesanDto {
  @IsOptional() @IsString() @MaxLength(2000) pesan?: string;
  @IsOptional() @IsString() @MaxLength(3_000_000) foto?: string;
}

class MulaiKonsultasiDto {
  @IsInt() @Min(1) dokterId!: number;
  @IsOptional() @IsString() @MaxLength(2000) pesan?: string;
  @IsOptional() @IsString() @MaxLength(3_000_000) foto?: string;
}

class TolakDto {
  @IsOptional() @IsString() @MaxLength(500) alasan?: string;
}

class KeahlianBaruDto {
  @IsString() @MaxLength(100) nama!: string;
  @IsIn(['UMUM', 'GIGI', 'SPESIALIS']) jenis!: string;
}

class KeahlianUbahDto {
  @IsOptional() @IsString() @MaxLength(100) nama?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

const pelaku = (u: AuthUser) => ({ sub: Number(u.sub), roleCode: u.roleCode });

@ApiTags('Layanan Kesehatan Romo')
@ApiBearerAuth('JWT-auth')
@Controller('kesehatan')
export class KesehatanController {
  constructor(
    private readonly svc: KesehatanService,
    private readonly konsultasi: KonsultasiService,
  ) {}

  @Get('keahlian')
  @ApiOperation({ summary: 'Daftar keahlian dokter yang aktif' })
  keahlian() {
    return this.svc.keahlian();
  }

  // ── Dokter Relawan (umat) ──
  @Get('dokter/saya')
  @ApiOperation({ summary: 'Profil Dokter Relawan milik saya (null bila belum)' })
  dokterSaya(@CurrentUser() u: AuthUser) {
    return this.svc.profilDokterSaya(Number(u.sub));
  }

  @Put('dokter/saya')
  @ApiOperation({ summary: 'Ajukan / perbarui data Dokter Relawan (diverifikasi Admin)' })
  simpanDokter(@CurrentUser() u: AuthUser, @Body() dto: ProfilDokterDto) {
    return this.svc.simpanProfilDokter(pelaku(u), dto);
  }

  @Delete('dokter/saya')
  @ApiOperation({ summary: 'Berhenti menjadi Dokter Relawan' })
  async hapusDokter(@CurrentUser() u: AuthUser) {
    const r = await this.svc.hapusProfilDokter(Number(u.sub));
    await this.konsultasi.tutupMilikDokter(Number(u.sub));
    return r;
  }

  // ── Permintaan Kunjungan ──
  @Get('kunjungan/keahlian-tersedia')
  @ApiOperation({ summary: 'Romo: keahlian yang punya dokter relawan aktif di paroki / kotanya' })
  keahlianTersedia(@CurrentUser() u: AuthUser) {
    return this.svc.keahlianTersedia(pelaku(u));
  }

  @Get('kunjungan')
  @ApiOperation({ summary: 'Daftar permintaan kunjungan sesuai peran (Romo, dokter, pengurus)' })
  daftar(@CurrentUser() u: AuthUser) {
    return this.svc.daftarKunjungan(pelaku(u));
  }

  @Post('kunjungan')
  @ApiOperation({ summary: 'Romo meminta kunjungan dokter' })
  buat(@CurrentUser() u: AuthUser, @Body() dto: KunjunganDto) {
    return this.svc.buatKunjungan(pelaku(u), dto);
  }

  @Get('kunjungan/:id')
  @ApiOperation({ summary: 'Detail permintaan (keluhan hanya untuk Romo & dokter penerima)' })
  detail(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.detailKunjungan(pelaku(u), id);
  }

  @Post('kunjungan/:id/terima')
  @HttpCode(200)
  @ApiOperation({ summary: 'Dokter menerima permintaan (dokter pertama yang menangani)' })
  terima(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.terimaKunjungan(pelaku(u), id);
  }

  @Post('kunjungan/:id/selesai')
  @HttpCode(200)
  @ApiOperation({ summary: 'Dokter penerima menandai kunjungan selesai' })
  selesai(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.selesaikanKunjungan(pelaku(u), id);
  }

  @Post('kunjungan/:id/batal')
  @HttpCode(200)
  @ApiOperation({ summary: 'Romo membatalkan permintaannya' })
  batal(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.batalkanKunjungan(pelaku(u), id);
  }

  @Get('kunjungan/:id/pesan')
  @ApiOperation({ summary: 'Chat kunjungan: pesan Romo <-> dokter penerima (setelah = id pesan terakhir)' })
  pesan(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Query('setelah') setelah?: string) {
    return this.svc.daftarPesan(pelaku(u), id, Math.max(0, parseInt(setelah ?? '0', 10) || 0));
  }

  @Post('kunjungan/:id/pesan')
  @ApiOperation({ summary: 'Chat kunjungan: kirim pesan (selama kunjungan belum selesai)' })
  kirimPesan(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: PesanDto) {
    return this.svc.kirimPesan(pelaku(u), id, dto.pesan ?? '', dto.foto);
  }

  // ── Konsultasi Kesehatan ──
  @Get('konsultasi/dokter')
  @ApiOperation({ summary: 'Romo: semua dokter relawan terverifikasi (satu paroki / kota di atas); cari & filter keahlian' })
  dokterKonsultasi(@CurrentUser() u: AuthUser, @Query('cari') cari?: string, @Query('keahlianId') keahlianId?: string) {
    return this.konsultasi.daftarDokter(pelaku(u), cari, parseInt(keahlianId ?? '', 10) || undefined);
  }

  @Get('dokter/:userId/foto')
  @ApiOperation({ summary: 'Foto profil dokter relawan terverifikasi (null bila belum dipasang; aplikasi memakai gambar bawaan)' })
  fotoDokter(@Param('userId', ParseIntPipe) userId: number) {
    return this.konsultasi.fotoDokter(userId);
  }

  @Get('konsultasi')
  @ApiOperation({ summary: 'Daftar konsultasi sesuai peran (Romo, dokter, pengurus: status saja)' })
  daftarKonsultasi(@CurrentUser() u: AuthUser) {
    return this.konsultasi.daftar(pelaku(u));
  }

  @Post('konsultasi')
  @ApiOperation({ summary: 'Romo memulai konsultasi dengan pesan pertama (lanjut ke konsultasi terbuka bila sudah ada)' })
  mulaiKonsultasi(@CurrentUser() u: AuthUser, @Body() dto: MulaiKonsultasiDto) {
    return this.konsultasi.mulai(pelaku(u), dto.dokterId, dto.pesan ?? '', dto.foto);
  }

  @Get('konsultasi/:id')
  @ApiOperation({ summary: 'Detail konsultasi (pengurus: status saja, tanpa isi chat)' })
  detailKonsultasi(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.konsultasi.detail(pelaku(u), id);
  }

  @Get('konsultasi/:id/pesan')
  @ApiOperation({ summary: 'Chat konsultasi: pesan Romo <-> dokter (setelah = id pesan terakhir)' })
  pesanKonsultasi(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Query('setelah') setelah?: string) {
    return this.konsultasi.daftarPesan(pelaku(u), id, Math.max(0, parseInt(setelah ?? '0', 10) || 0));
  }

  @Post('konsultasi/:id/pesan')
  @ApiOperation({ summary: 'Chat konsultasi: kirim pesan (selama konsultasi belum selesai)' })
  kirimPesanKonsultasi(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: PesanDto) {
    return this.konsultasi.kirimPesan(pelaku(u), id, dto.pesan ?? '', dto.foto);
  }

  @Post('konsultasi/:id/akhiri')
  @HttpCode(200)
  @ApiOperation({ summary: 'Romo / dokter mengakhiri konsultasi' })
  akhiriKonsultasi(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.konsultasi.akhiri(pelaku(u), id);
  }

  // ── Admin ──
  @Roles(...ADMIN_ROLES)
  @Get('admin/dokter')
  @ApiOperation({ summary: 'Admin: daftar Dokter Relawan (filter status PENDING / APPROVED / REJECTED)' })
  daftarDokter(@Query('status') status?: string) {
    return this.svc.daftarDokter(status);
  }

  @Roles(...ADMIN_ROLES)
  @Post('admin/dokter/:userId/setujui')
  @HttpCode(200)
  @ApiOperation({ summary: 'Admin: setujui Dokter Relawan (STR terverifikasi)' })
  setujui(@CurrentUser() u: AuthUser, @Param('userId', ParseIntPipe) userId: number) {
    return this.svc.verifikasiDokter(pelaku(u), userId, true);
  }

  @Roles(...ADMIN_ROLES)
  @Post('admin/dokter/:userId/tolak')
  @HttpCode(200)
  @ApiOperation({ summary: 'Admin: tolak Dokter Relawan (alasan wajib)' })
  tolak(@CurrentUser() u: AuthUser, @Param('userId', ParseIntPipe) userId: number, @Body() dto: TolakDto) {
    return this.svc.verifikasiDokter(pelaku(u), userId, false, dto.alasan);
  }

  @Roles(...ADMIN_ROLES)
  @Get('admin/keahlian')
  @ApiOperation({ summary: 'Admin: semua keahlian (termasuk nonaktif)' })
  semuaKeahlian() {
    return this.svc.keahlian(true);
  }

  @Roles(...ADMIN_ROLES)
  @Post('admin/keahlian')
  @ApiOperation({ summary: 'Admin: tambah keahlian dokter' })
  tambahKeahlian(@Body() dto: KeahlianBaruDto) {
    return this.svc.tambahKeahlian(dto.nama, dto.jenis);
  }

  @Roles(...ADMIN_ROLES)
  @Put('admin/keahlian/:id')
  @ApiOperation({ summary: 'Admin: ubah nama / aktifkan / nonaktifkan keahlian' })
  ubahKeahlian(@Param('id', ParseIntPipe) id: number, @Body() dto: KeahlianUbahDto) {
    return this.svc.ubahKeahlian(id, dto);
  }

  @Roles(...ADMIN_ROLES)
  @Get('admin/ringkasan')
  @ApiOperation({ summary: 'Admin: jumlah dokter & kunjungan per status (tanpa data keluhan)' })
  ringkasan() {
    return this.svc.ringkasan();
  }
}
