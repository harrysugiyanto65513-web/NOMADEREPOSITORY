import 'dotenv/config';
// Membuat SATU akun admin baru. Tidak mengubah/menghapus user lain.
// Jalankan di server: node prisma/create-admin.mjs  (DATABASE_URL dari environment)
import pkg from '@prisma/client';
import bcrypt from 'bcryptjs';
import readline from 'readline';

const { PrismaClient } = pkg;

function ask(q, hidden = false) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.includes(q)) process.stdout.write(s);
      };
    }
    rl.question(q, (a) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(a);
    });
  });
}

const prisma = new PrismaClient();
try {
  const username = (await ask('Username: ')).trim();
  const fullName = (await ask('Nama lengkap: ')).trim() || username;
  const pw = await ask('Password (min 6 karakter): ', true);
  const pw2 = await ask('Ulangi password: ', true);
  if (!username) throw new Error('Username wajib diisi');
  if (pw.length < 6) throw new Error('Password minimal 6 karakter');
  if (pw !== pw2) throw new Error('Password tidak sama');
  if (await prisma.user.findUnique({ where: { username } })) {
    throw new Error('Username sudah dipakai; tidak ada yang diubah');
  }
  const passwordHash = await bcrypt.hash(pw, 10);
  const u = await prisma.user.create({ data: { username, passwordHash, fullName, role: 'admin' } });
  const check = await prisma.user.findUnique({ where: { id: u.id } });
  const ok = !!check && check.role === 'admin' && (await bcrypt.compare(pw, check.passwordHash));
  console.log(`Dibuat: id=${u.id} username=${u.username} fullName=${u.fullName} role=${check?.role}`);
  console.log(`Verifikasi role admin + hash cocok: ${ok ? 'OK' : 'GAGAL'}`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
