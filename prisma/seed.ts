import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('nomaden123&', 10);
  await prisma.user.upsert({
    where: { username: 'nomaden' },
    update: {},
    create: { username: 'nomaden', passwordHash, fullName: 'Admin NOMADEN', role: 'admin' },
  });
  console.log('User admin siap');
}

main().finally(() => prisma.$disconnect());
