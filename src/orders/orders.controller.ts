import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OrdersService } from './orders.service';
import type { OrderInput, OrderUpdateInput } from './orders.service';

@Controller('orders')
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(private orders: OrdersService) {}

  @Get()
  list(@Query('status') status?: string) {
    return this.orders.list(status);
  }

  // Harus di atas @Get(':id') jika nanti ditambahkan, agar 'sales' tidak dibaca sebagai id
  @Get('sales')
  sales(
    @Query('period') period: string = 'day',
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.orders.salesSummary(period, from, to);
  }

  @Post()
  create(@Body() body: OrderInput, @Req() req: any) {
    return this.orders.create(body, req.user.sub);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: OrderUpdateInput) {
    return this.orders.update(Number(id), body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.orders.remove(Number(id));
  }

  @Post('parse')
  parse(@Body() body: { text: string }) {
    return this.orders.parse(body.text);
  }
}