import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

export interface RegisterInput {
  username: string;
  password: string;
  fullName: string;
  inviteCode: string;
}

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  async login(username: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { username } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Username atau password salah');
    }
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    return {
      accessToken,
      user: { id: user.id, username: user.username, fullName: user.fullName, role: user.role },
    };
  }

  async register(body: RegisterInput) {
    const code = body.inviteCode?.trim().toUpperCase();
    if (!code) throw new UnauthorizedException('Kode undangan wajib diisi');

    const invite = await this.prisma.inviteCode.findUnique({ where: { code } });
    if (!invite) throw new UnauthorizedException('Kode undangan salah');
    if (invite.usedById) throw new ConflictException('Kode undangan sudah dipakai');

    const username = body.username?.trim();
    if (!username) throw new BadRequestException('Username wajib diisi');
    if (!body.password || body.password.length < 6) {
      throw new BadRequestException('Password minimal 6 karakter');
    }
    const exists = await this.prisma.user.findUnique({ where: { username } });
    if (exists) throw new ConflictException('Username sudah dipakai');

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          username,
          passwordHash,
          fullName: body.fullName?.trim() || username,
          role: 'input',
        },
      });
      await tx.inviteCode.update({
        where: { id: invite.id },
        data: { usedById: created.id, usedAt: new Date() },
      });
      return created;
    });
    return { id: user.id, username: user.username };
  }

  async createInvite(label: string, role: string) {
    if (role !== 'admin') throw new ForbiddenException('Hanya admin');
    const code = randomBytes(4).toString('hex').toUpperCase();
    const invite = await this.prisma.inviteCode.create({
      data: { code: `NMD-${code}`, label: label?.trim() ?? '' },
    });
    return { code: invite.code, label: invite.label };
  }

  async listInvites(role: string) {
    if (role !== 'admin') throw new ForbiddenException('Hanya admin');
    const rows = await this.prisma.inviteCode.findMany({
      orderBy: { id: 'desc' },
      include: { usedBy: { select: { username: true } } },
    });
    return rows.map((r) => ({
      code: r.code,
      label: r.label,
      usedBy: r.usedBy?.username ?? null,
      usedAt: r.usedAt,
    }));
  }
}
