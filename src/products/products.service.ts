import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface ProductInput {
  code: string;
  name: string;
  bbcQty: number;
  price: number;
  isActive?: boolean;
}

function validate(dto: ProductInput) {
  if (!dto.code?.trim()) throw new BadRequestException('Kode produk wajib diisi');
  if (!dto.name?.trim()) throw new BadRequestException('Nama produk wajib diisi');
  if (!(dto.bbcQty > 0)) throw new BadRequestException('Jumlah BBC harus lebih dari 0');
  if (!(dto.price >= 0)) throw new BadRequestException('Harga tidak valid');
}

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService) {}

  list() {
    return this.prisma.product.findMany({ orderBy: { bbcQty: 'asc' } });
  }

  async create(dto: ProductInput) {
    validate(dto);
    return this.prisma.product.create({
      data: {
        code: dto.code.trim(),
        name: dto.name.trim(),
        bbcQty: dto.bbcQty,
        price: dto.price,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async update(id: number, dto: ProductInput) {
    validate(dto);
    await this.exists(id);
    return this.prisma.product.update({
      where: { id },
      data: {
        code: dto.code.trim(),
        name: dto.name.trim(),
        bbcQty: dto.bbcQty,
        price: dto.price,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async remove(id: number) {
    await this.exists(id);
    // Produk tidak dihapus permanen karena mungkin sudah dipakai di order lama
    await this.prisma.product.update({ where: { id }, data: { isActive: false } });
    return { ok: true };
  }

  private async exists(id: number) {
    const p = await this.prisma.product.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Produk tidak ditemukan');
    return p;
  }
}
