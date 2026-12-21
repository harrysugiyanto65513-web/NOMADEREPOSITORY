import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ForecastingService } from './forecasting.service';

@Controller('forecasting')
@UseGuards(JwtAuthGuard)
export class ForecastingController {
  constructor(
    private readonly forecastingService: ForecastingService,
  ) {}

  @Get()
  async getForecast() {
    return this.forecastingService.getForecast();
  }
}
