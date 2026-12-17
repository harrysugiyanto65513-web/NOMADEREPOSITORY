import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BbcAccount } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { calcTotalBbc } from './calc';

export const VNU_OFFSET = 130;

export interface AccountInput {
  account: string;
  mode?: string;
  keterangan?: string;
  serverCode: number;
  dbValues: number[];
  currentVg: number;
  vgNextUpdate?: number;
  devId: string;
  email: string;
  version?: number;
}

function validate(dto: AccountInput) {
  if (!dto.account?.trim()) throw new BadRequestException('NICK wajib diisi');
  if (!(dto.serverCode > 0)) throw new BadRequestException('JUMLAH SERVER harus lebih dari 0');
  if (!Array.isArray(dto.dbValues) || dto.dbValues.length !== 4) {
    throw new BadRequestException('Double VG harus berisi 4 nilai');
  }
  if (dto.mode !== undefined && !['on', 'off'].includes(dto.mode)) {
    throw new BadRequestException('Mode harus on atau off');
  }
}

function toDto(row: BbcAccount) {
  return {
    id: row.id,
    account: row.account,
    mode: row.mode,
    keterangan: row.keterangan,
    serverCode: row.serverCode,
    dbValues: row.dbValues,
    qs: row.serverCode,
    currentVg: row.currentVg,
    tbbc: calcTotalBbc(row.serverCode, row.dbValues, row.currentVg),
    vgNextUpdate: row.currentVg + VNU_OFFSET,
    devId: row.devId,
    email: row.email,
    version: row.version,
  };
}

@Injectable()
export class AccountsService {
  constructor(private prisma: PrismaService) {}

  async list(server?: number, mode?: string) {
    const rows = await this.prisma.bbcAccount.findMany({
      where: {
        ...(server ? { serverCode: server } : {}),
        ...(mode ? { mode } : {}),
      },
      orderBy: [{ serverCode: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toDto);
  }

  async create(dto: AccountInput, userId: number) {
    validate(dto);
    const mode = dto.mode ?? (dto.dbValues.some(value => value !== 0) ? 'on' : 'off');
    const dbValues = mode === 'off' ? [0, 0, 0, 0] : dto.dbValues;

    const row = await this.prisma.bbcAccount.create({
      data: {
        account: dto.account.trim(),
        mode,
        keterangan: dto.keterangan?.trim() ?? '',
        serverCode: dto.serverCode,
        dbValues,
        currentVg: dto.currentVg,
        vgNextUpdate: dto.currentVg + VNU_OFFSET,
        devId: dto.devId?.trim() ?? '',
        email: dto.email?.trim() ?? '',
        createdById: userId,
        updatedById: userId,
      },
    });
    return toDto(row);
  }

  async update(id: number, dto: AccountInput, userId: number) {
    validate(dto);
    if (dto.version === undefined) {
      throw new BadRequestException('version wajib dikirim');
    }

    const existing = await this.prisma.bbcAccount.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Akun tidak ditemukan');

    const allDoubleZero = dto.dbValues.every(value => value === 0);
    const autoOff = existing.mode === 'on' && allDoubleZero;
    const mode = autoOff ? 'off' : (dto.mode ?? existing.mode);
    const dbValues = mode === 'off' ? [0, 0, 0, 0] : dto.dbValues;

    const result = await this.prisma.bbcAccount.updateMany({
      where: { id, version: dto.version },
      data: {
        account: dto.account.trim(),
        mode,
        keterangan: dto.keterangan === undefined
          ? existing.keterangan
          : dto.keterangan.trim(),
        serverCode: dto.serverCode,
        dbValues,
        currentVg: dto.currentVg,
        vgNextUpdate: dto.currentVg + VNU_OFFSET,
        devId: dto.devId?.trim() ?? '',
        email: dto.email?.trim() ?? '',
        version: { increment: 1 },
        updatedById: userId,
      },
    });

    if (result.count === 0) {
      const exists = await this.prisma.bbcAccount.findUnique({ where: { id } });
      if (!exists) throw new NotFoundException('Akun tidak ditemukan');
      throw new ConflictException('Data sudah diubah pengguna lain, muat ulang lalu coba lagi');
    }

    const row = await this.prisma.bbcAccount.findUniqueOrThrow({ where: { id } });
    return toDto(row);
  }

  async remove(id: number) {
    const exists = await this.prisma.bbcAccount.findUnique({ where: { id } });
    if (!exists) throw new NotFoundException('Akun tidak ditemukan');
    await this.prisma.bbcAccount.delete({ where: { id } });
    return { ok: true };
  }
}
