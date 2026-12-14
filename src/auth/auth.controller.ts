import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import type { RegisterInput } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Post('login')
  login(@Body() body: { username: string; password: string }) {
    return this.auth.login(body.username, body.password);
  }

  @Post('register')
  register(@Body() body: RegisterInput) {
    return this.auth.register(body);
  }

  @Post('invites')
  @UseGuards(JwtAuthGuard)
  createInvite(@Body() body: { label?: string }, @Req() req: any) {
    return this.auth.createInvite(body.label ?? '', req.user.role);
  }

  @Get('invites')
  @UseGuards(JwtAuthGuard)
  listInvites(@Req() req: any) {
    return this.auth.listInvites(req.user.role);
  }
}
