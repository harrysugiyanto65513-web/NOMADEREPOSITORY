import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, createPublicKey, randomBytes, verify } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

type RequestMeta = { ip?: string; userAgent?: string };

@Injectable()
export class LicenseService {
  constructor(private readonly prisma: PrismaService) {}

  private hashToken(token: string) {
    return createHash('sha256').update(token.trim()).digest('hex');
  }

  private assertAdmin(role: string) {
    if (role !== 'admin') throw new ForbiddenException('Hanya admin');
  }

  private async getActiveLicense(token: string, meta: RequestMeta = {}, event = 'LICENSE_CHECK') {
    if (!token?.trim()) {
      await this.writeLog({ event, success: false, message: 'Token tidak dikirim' }, meta);
      throw new UnauthorizedException('Token wajib diisi');
    }
    const license = await this.prisma.license.findUnique({
      where: { tokenHash: this.hashToken(token) },
      include: { device: true },
    });
    if (!license) {
      await this.writeLog({ event, success: false, message: 'Token tidak ditemukan' }, meta);
      throw new UnauthorizedException('Token tidak valid');
    }
    if (license.status !== 'ACTIVE') {
      await this.writeLog({ licenseId: license.id, event, success: false, message: 'Token sudah dicabut' }, meta);
      throw new UnauthorizedException('Token sudah dicabut');
    }
    if (license.expiresAt && license.expiresAt.getTime() <= Date.now()) {
      await this.writeLog({ licenseId: license.id, event, success: false, message: 'Token sudah kedaluwarsa' }, meta);
      throw new UnauthorizedException('Token sudah kedaluwarsa');
    }
    return license;
  }

  private async writeLog(
    data: {
      licenseId?: string | null;
      deviceId?: string | null;
      event: string;
      success: boolean;
      message?: string;
    },
    meta: RequestMeta = {},
  ) {
    await this.prisma.licenseLog.create({
      data: {
        licenseId: data.licenseId ?? null,
        deviceId: data.deviceId ?? null,
        event: data.event,
        success: data.success,
        message: data.message ?? '',
        ip: (meta.ip ?? '').slice(0, 100),
        userAgent: (meta.userAgent ?? '').slice(0, 500),
      },
    });
  }

  private parsePublicKey(pem: string) {
    if (typeof pem !== 'string' || !pem.includes('BEGIN PUBLIC KEY')) {
      throw new BadRequestException('Public key PEM tidak valid');
    }
    try {
      const key = createPublicKey(pem);
      if (key.asymmetricKeyType !== 'ed25519') {
        throw new BadRequestException('Gunakan public key Ed25519');
      }
      return key;
    } catch {
      throw new BadRequestException('Public key Ed25519 tidak valid');
    }
  }

  async createLicense(role: string, input: { label?: string; expiresAt?: string | null }) {
    this.assertAdmin(role);
    let expiresAt: Date | null = null;
    if (input.expiresAt) {
      expiresAt = new Date(input.expiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
        throw new BadRequestException('Tanggal kedaluwarsa harus di masa depan');
      }
    }

    const token = `NMD-${randomBytes(24).toString('base64url')}`;
    const license = await this.prisma.license.create({
      data: {
        tokenHash: this.hashToken(token),
        tokenSuffix: token.slice(-6),
        label: (input.label ?? '').trim().slice(0, 120),
        expiresAt,
      },
    });
    return {
      id: license.id,
      token,
      label: license.label,
      status: license.status,
      expiresAt: license.expiresAt,
      createdAt: license.createdAt,
      warning: 'Token hanya ditampilkan sekali. Simpan di tempat aman.',
    };
  }

  async listLicenses(role: string) {
    this.assertAdmin(role);
    const rows = await this.prisma.license.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: { device: { select: { id: true, deviceLabel: true, boundAt: true, lastSeenAt: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      tokenHint: `••••••${row.tokenSuffix}`,
      label: row.label,
      status: row.expiresAt && row.expiresAt.getTime() <= Date.now() && row.status === 'ACTIVE'
        ? 'EXPIRED'
        : row.status,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
      revokedAt: row.revokedAt,
      device: row.device,
    }));
  }

  async revokeLicense(role: string, id: string, meta: RequestMeta) {
    this.assertAdmin(role);
    const license = await this.prisma.license.findUnique({ where: { id } });
    if (!license) throw new NotFoundException('Lisensi tidak ditemukan');
    const updated = await this.prisma.license.update({
      where: { id },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    await this.writeLog(
      { licenseId: id, event: 'ADMIN_REVOKE', success: true, message: 'Lisensi dicabut oleh admin' },
      meta,
    );
    return { id: updated.id, status: updated.status, revokedAt: updated.revokedAt };
  }

  async unbindDevice(role: string, id: string, meta: RequestMeta) {
    this.assertAdmin(role);
    const license = await this.prisma.license.findUnique({
      where: { id },
      include: { device: true },
    });
    if (!license) throw new NotFoundException('Lisensi tidak ditemukan');
    if (!license.device) throw new NotFoundException('Belum ada perangkat terikat');
    await this.prisma.licenseDevice.delete({ where: { id: license.device.id } });
    await this.writeLog(
      { licenseId: id, event: 'ADMIN_UNBIND', success: true, message: 'Ikatan perangkat dilepas oleh admin' },
      meta,
    );
    return { id, unbound: true };
  }

  async listLogs(role: string, limit = 100) {
    this.assertAdmin(role);
    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    return this.prisma.licenseLog.findMany({
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        id: true,
        licenseId: true,
        deviceId: true,
        event: true,
        success: true,
        ip: true,
        userAgent: true,
        message: true,
        createdAt: true,
      },
    });
  }

  async activate(
    input: { token: string; publicKey: string; deviceLabel?: string },
    meta: RequestMeta,
  ) {
    const license = await this.getActiveLicense(input.token, meta, 'ACTIVATE');
    if (license.device) {
      await this.writeLog(
        { licenseId: license.id, event: 'ACTIVATE', success: false, message: 'Token sudah terikat ke perangkat lain' },
        meta,
      );
      throw new ConflictException('Token sudah terikat ke perangkat. Hubungi admin untuk reset perangkat.');
    }
    this.parsePublicKey(input.publicKey);
    try {
      const device = await this.prisma.licenseDevice.create({
        data: {
          licenseId: license.id,
          publicKey: input.publicKey,
          deviceLabel: (input.deviceLabel ?? 'Android').trim().slice(0, 100),
          lastSeenAt: new Date(),
        },
      });
      await this.writeLog(
        { licenseId: license.id, deviceId: device.id, event: 'ACTIVATE', success: true, message: 'Perangkat berhasil diikat' },
        meta,
      );
      return { activated: true, deviceId: device.id, message: 'Perangkat berhasil diikat ke token' };
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException('Token baru saja diikat ke perangkat lain');
      }
      throw error;
    }
  }

  async createChallenge(token: string, meta: RequestMeta) {
    const license = await this.getActiveLicense(token, meta, 'CHALLENGE');
    if (!license.device) {
      throw new UnauthorizedException('Token belum diaktivasi pada perangkat');
    }
    const nonce = randomBytes(32).toString('base64url');
    const challenge = await this.prisma.licenseChallenge.create({
      data: {
        licenseId: license.id,
        deviceId: license.device.id,
        nonce,
        expiresAt: new Date(Date.now() + 2 * 60 * 1000),
      },
    });
    await this.writeLog(
      { licenseId: license.id, deviceId: license.device.id, event: 'CHALLENGE', success: true },
      meta,
    );
    return { challengeId: challenge.id, nonce, algorithm: 'Ed25519', expiresInSeconds: 120 };
  }

  async verifyChallenge(
    input: { token: string; challengeId: string; signature: string },
    meta: RequestMeta,
  ) {
    const license = await this.getActiveLicense(input.token, meta, 'VERIFY');
    const device = license.device;
    if (!device) throw new UnauthorizedException('Perangkat belum terikat');

    const challenge = await this.prisma.licenseChallenge.findFirst({
      where: {
        id: input.challengeId,
        licenseId: license.id,
        deviceId: device.id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!challenge) {
      await this.writeLog(
        { licenseId: license.id, deviceId: device.id, event: 'VERIFY', success: false, message: 'Challenge tidak valid atau kedaluwarsa' },
        meta,
      );
      throw new UnauthorizedException('Challenge tidak valid atau sudah kedaluwarsa');
    }

    let valid = false;
    try {
      const key = this.parsePublicKey(device.publicKey);
      const signature = Buffer.from(input.signature ?? '', 'base64url');
      valid = signature.length > 0 && verify(
        null,
        Buffer.from(challenge.nonce, 'base64url'),
        key,
        signature,
      );
    } catch {
      valid = false;
    }
    if (!valid) {
      await this.writeLog(
        { licenseId: license.id, deviceId: device.id, event: 'VERIFY', success: false, message: 'Bukti kepemilikan private key salah' },
        meta,
      );
      throw new UnauthorizedException('Tanda tangan perangkat tidak valid');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.licenseChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) throw new UnauthorizedException('Challenge sudah digunakan');
      await tx.licenseDevice.update({
        where: { id: device.id },
        data: { lastSeenAt: now },
      });
      await tx.licenseLog.create({
        data: {
          licenseId: license.id,
          deviceId: device.id,
          event: 'VERIFY',
          success: true,
          ip: (meta.ip ?? '').slice(0, 100),
          userAgent: (meta.userAgent ?? '').slice(0, 500),
          message: 'Validasi perangkat berhasil',
        },
      });
    });

    return { valid: true, expiresAt: license.expiresAt, serverTime: now.toISOString() };
  }
}
