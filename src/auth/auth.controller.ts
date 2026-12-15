import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import type { RegisterInput } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Post('login')
  login(@Body() body: { username: string; password: string }, @Req() req: any) {
    const ip = String(req.headers['x-forwarded-for'] ?? req.socket?.remoteAddress ?? '').split(',')[0].trim();
    return this.auth.login(body.username, body.password, ip);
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

  @Get('users')
  @UseGuards(JwtAuthGuard)
  listUsers(@Req() req: any) {
    return this.auth.listUsers(req.user.role);
  }

  @Get('logins')
  @UseGuards(JwtAuthGuard)
  listLogins(@Req() req: any, @Query('limit') limit?: string) {
    return this.auth.listLogins(req.user.role, Number(limit));
  }

  @Delete('users/:id')
  @UseGuards(JwtAuthGuard)
  deleteUser(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.auth.deleteUser(req.user.role, req.user.sub, id);
  }
}
