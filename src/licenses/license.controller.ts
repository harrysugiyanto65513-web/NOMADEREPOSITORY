import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { LicenseService } from './license.service';

function requestMeta(req: any) {
  return {
    ip: String(req.headers['x-forwarded-for'] ?? req.socket?.remoteAddress ?? '').split(',')[0].trim(),
    userAgent: String(req.headers['user-agent'] ?? ''),
  };
}

@Controller('admin/licenses')
@UseGuards(JwtAuthGuard)
export class AdminLicensesController {
  constructor(private readonly licenses: LicenseService) {}

  @Post()
  create(@Body() body: { label?: string; expiresAt?: string | null }, @Req() req: any) {
    return this.licenses.createLicense(req.user.role, body);
  }

  @Get()
  list(@Req() req: any) {
    return this.licenses.listLicenses(req.user.role);
  }

  @Post(':id/revoke')
  revoke(@Param('id') id: string, @Req() req: any) {
    return this.licenses.revokeLicense(req.user.role, id, requestMeta(req));
  }

  @Delete(':id/device')
  unbind(@Param('id') id: string, @Req() req: any) {
    return this.licenses.unbindDevice(req.user.role, id, requestMeta(req));
  }

  @Get('logs')
  logs(@Req() req: any, @Query('limit') limit?: string) {
    return this.licenses.listLogs(req.user.role, Number(limit));
  }
}

@Controller('license')
export class ClientLicenseController {
  constructor(private readonly licenses: LicenseService) {}

  @Post('activate')
  activate(
    @Body() body: { token: string; publicKey: string; deviceLabel?: string },
    @Req() req: any,
  ) {
    return this.licenses.activate(body, requestMeta(req));
  }

  @Post('challenge')
  challenge(@Body() body: { token: string }, @Req() req: any) {
    return this.licenses.createChallenge(body.token, requestMeta(req));
  }

  @Post('verify')
  verify(@Body() body: { token: string; challengeId: string; signature: string }, @Req() req: any) {
    return this.licenses.verifyChallenge(body, requestMeta(req));
  }
}
