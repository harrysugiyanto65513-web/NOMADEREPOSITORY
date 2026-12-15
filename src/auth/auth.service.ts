import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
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

  async login(username: string, password: string, ip = '') {
    const user = await this.prisma.user.findUnique({ where: { username } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      await this.logLogin(user?.id ?? null, String(username ?? '').slice(0, 100), false, ip);
      throw new UnauthorizedException('Username atau password salah');
    }
    await this.logLogin(user.id, user.username, true, ip);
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

  private async logLogin(userId: number | null, username: string, success: boolean, ip: string) {
    try {
      await this.prisma.loginLog.create({ data: { userId, username, success, ip } });
    } catch {
      // pencatatan tidak boleh menggagalkan login
    }
  }

  async listUsers(role: string) {
    if (role !== 'admin') throw new ForbiddenException('Hanya admin');
    const [users, lastLogins] = await Promise.all([
      this.prisma.user.findMany({
        orderBy: { id: 'asc' },
        include: { invite: { select: { code: true } } },
      }),
      this.prisma.loginLog.groupBy({
        by: ['userId'],
        where: { success: true, userId: { not: null } },
        _max: { createdAt: true },
      }),
    ]);
    const last = new Map(lastLogins.map((l) => [l.userId, l._max.createdAt]));
    return users.map((u) => ({
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      role: u.role,
      createdAt: u.createdAt,
      inviteCode: u.invite?.code ?? null,
      lastLoginAt: last.get(u.id) ?? null,
    }));
  }

  async listLogins(role: string, limit = 100) {
    if (role !== 'admin') throw new ForbiddenException('Hanya admin');
    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const rows = await this.prisma.loginLog.findMany({ orderBy: { id: 'desc' }, take });
    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      success: r.success,
      ip: r.ip,
      createdAt: r.createdAt,
    }));
  }

  async deleteUser(role: string, requesterId: number, id: number) {
    if (role !== 'admin') throw new ForbiddenException('Hanya admin');
    if (id === requesterId) throw new BadRequestException('Tidak bisa menghapus akun sendiri');
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('User tidak ditemukan');
    if (target.role === 'admin') {
      const admins = await this.prisma.user.count({ where: { role: 'admin' } });
      if (admins <= 1) throw new BadRequestException('Admin terakhir tidak bisa dihapus');
    }
    await this.prisma.user.delete({ where: { id } });
    return { id, username: target.username };
  }
}
