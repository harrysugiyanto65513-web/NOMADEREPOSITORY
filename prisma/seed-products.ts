import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function label(bbc: number): string {
  return bbc < 1000 ? String(bbc) : `${bbc / 1000}K`;
}

async function main() {
  for (let bbc = 500; bbc <= 100000; bbc += 500) {
    const code = label(bbc);
    await prisma.product.upsert({
      where: { code },
      update: {},
      create: { code, name: `${bbc.toLocaleString('id-ID')} BBC`, bbcQty: bbc, price: bbc * 3 },
    });
  }
  console.log('Produk siap');
}

main().finally(() => prisma.$disconnect());
