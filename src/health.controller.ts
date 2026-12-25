import { Controller, Get } from '@nestjs/common';

@Controller()
export class HealthController {
  @Get('health')
  health() {
    return { status: 'ok', service: 'nomaden-license-api', timestamp: new Date().toISOString() };
  }
}
