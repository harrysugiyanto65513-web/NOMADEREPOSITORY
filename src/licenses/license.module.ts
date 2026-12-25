import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminLicensesController, ClientLicenseController } from './license.controller';
import { LicenseService } from './license.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminLicensesController, ClientLicenseController],
  providers: [LicenseService],
})
export class LicenseModule {}
