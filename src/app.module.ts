import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { AccountsModule } from './accounts/accounts.module';
import { AiModule } from './ai/ai.module';
import { ProductsModule } from './products/products.module';
import { OrdersModule } from './orders/orders.module';
import { ForecastingModule } from './forecasting/forecasting.module';
import { LicenseModule } from './licenses/license.module';
import { HealthController } from './health.controller';

@Module({
  imports: [PrismaModule, AuthModule, AccountsModule, AiModule, ProductsModule, OrdersModule, ForecastingModule, LicenseModule],
  controllers: [HealthController],
})
export class AppModule {}
