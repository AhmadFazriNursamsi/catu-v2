import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { ApprovalsController } from './approvals.controller';
import { ApprovalPolicyService } from './approval-policy.service';
import { AuthService } from './auth.service';
import { KetuaRomoJabatanService } from './ketua-romo-jabatan.service';
import { PasswordService } from './password.service';
import { FcmModule } from '../fcm/fcm.module';
import { OtpModule } from '../otp/otp.module';
import { LoginLinkModule } from '../login-link/login-link.module';
import { RegionTransferModule } from '../region-transfer/region-transfer.module';

@Module({
  imports: [FcmModule, OtpModule, LoginLinkModule, RegionTransferModule],
  controllers: [AuthController, ApprovalsController],
  providers: [AuthService, PasswordService, ApprovalPolicyService, KetuaRomoJabatanService],
  exports: [AuthService, PasswordService],
})
export class AuthModule {}
