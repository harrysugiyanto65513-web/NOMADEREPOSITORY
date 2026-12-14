import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProductsService } from './products.service';
import type { ProductInput } from './products.service';

@Controller('products')
@UseGuards(JwtAuthGuard)
export class ProductsController {
  constructor(private products: ProductsService) {}

  @Get()
  list() {
    return this.products.list();
  }

  @Post()
  create(@Body() body: ProductInput) {
    return this.products.create(body);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: ProductInput) {
    return this.products.update(Number(id), body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.products.remove(Number(id));
  }
}
