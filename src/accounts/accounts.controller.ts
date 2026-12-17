import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AccountsService } from './accounts.service';
import type { AccountInput } from './accounts.service';

@Controller('accounts')
@UseGuards(JwtAuthGuard)
export class AccountsController {
  constructor(private accounts: AccountsService) {}

  @Get()
  list(
    @Query('server') server?: string,
    @Query('mode') mode?: string,
  ) {
    return this.accounts.list(
      server ? Number(server) : undefined,
      mode,
    );
  }

  @Post()
  create(@Body() body: AccountInput, @Req() req: any) {
    return this.accounts.create(body, req.user.sub);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: AccountInput, @Req() req: any) {
    return this.accounts.update(Number(id), body, req.user.sub);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.accounts.remove(Number(id));
  }
}
