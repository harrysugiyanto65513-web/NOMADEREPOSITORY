import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface OrderInput {
  customerName: string;
  gameId?: string;
  city?: string;
  paymentMethod?: string;
  orderDate?: string;
  items: { productId: number; qty: number }[];
}

export interface OrderUpdateInput extends OrderInput {
  status: string;
}

const ORDER_COUNTER_START = 20401;
const STATUSES = ['Baru', 'Diproses', 'Dikirim', 'Selesai', 'Dibatalkan'];

const BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

// Menggeser waktu ke WIB (UTC+7)
function toWib(d: Date): Date {
  return new Date(d.getTime() + WIB_OFFSET_MS);
}

function fmtTanggal(d: Date): string {
  return `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

// Validasi tanggal input YYYY-MM-DD dan simpan sebagai tengah malam WIB.
function parseOrderDate(value?: string): Date {
  if (value === undefined || value === null || value === '') {
    const now = toWib(new Date());
    const year = now.getUTCFullYear();
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const day = String(now.getUTCDate()).padStart(2, '0');
    value = `${year}-${month}-${day}`;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException('Format tanggal harus YYYY-MM-DD');
  }

  const [year, month, day] = value.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));

  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new BadRequestException('Tanggal transaksi tidak valid');
  }

  return new Date(`${value}T00:00:00+07:00`);
}

// Harga selalu dihitung dari database, bukan dari HP.
function priceItems(
  products: { id: number; price: number }[],
  items: { productId: number; qty: number }[],
) {
  let total = 0;

  const itemsData = items.map((i) => {
    const p = products.find((x) => x.id === i.productId);

    if (!p) {
      throw new BadRequestException('Ada produk yang tidak valid atau nonaktif');
    }

    if (!(i.qty > 0)) {
      throw new BadRequestException('Jumlah item harus lebih dari 0');
    }

    const subtotal = p.price * i.qty;
    total += subtotal;

    return {
      productId: p.id,
      qty: i.qty,
      unitPrice: p.price,
      subtotal,
    };
  });

  return { itemsData, total };
}

// Membaca field dari format form WA.
function extractFormFields(text: string) {
  const pick = (re: RegExp) => {
    const m = text.match(re);
    return m ? m[1].trim() : '';
  };

  return {
    gameId: pick(/^\s*ID\s*:\s*(.+?)\s*$/im),
    customerName: pick(/^\s*NICK\s*:\s*(.+?)\s*$/im),
    paymentMethod: pick(/^\s*METODE PEMBAYARAN\s*:\s*(.+?)\s*$/im),
  };
}

@Injectable()
export class OrdersService {
  constructor(private prisma: PrismaService) {}

  list(status?: string) {
    return this.prisma.order.findMany({
      where: status && status !== 'Semua' ? { status } : undefined,
      include: { items: { include: { product: true } } },
      orderBy: { id: 'desc' },
    });
  }

  private loadProducts(items: { productId: number }[]) {
    return this.prisma.product.findMany({
      where: {
        id: { in: items.map((i) => i.productId) },
        isActive: true,
      },
    });
  }

  // MEMBUAT ORDER BARU
  async create(dto: OrderInput, userId: number) {
    if (!dto.customerName?.trim()) {
      throw new BadRequestException('Nama pelanggan wajib diisi');
    }

    if (!dto.items?.length) {
      throw new BadRequestException('Pesanan belum ada item');
    }

    const orderDate = parseOrderDate(dto.orderDate);
    const products = await this.loadProducts(dto.items);

    return this.prisma.$transaction(async (tx) => {
      const counter = await tx.counter.upsert({
        where: { key: 'order' },
        update: { value: { increment: 1 } },
        create: { key: 'order', value: ORDER_COUNTER_START },
      });

      const { itemsData, total } = priceItems(products, dto.items);

      return tx.order.create({
        data: {
          orderNo: `#ORD-${counter.value}`,
          customerName: dto.customerName.trim(),
          gameId: dto.gameId?.trim() ?? '',
          city: dto.city?.trim() ?? '',
          paymentMethod: dto.paymentMethod?.trim() ?? '',
          status: 'Baru',
          total,
          orderDate,
          createdById: userId,
          items: { create: itemsData },
        },
        include: { items: { include: { product: true } } },
      });
    });
  }

  // UPDATE ORDER DAN TANGGAL TRANSAKSI
  async update(id: number, dto: OrderUpdateInput) {
    if (!STATUSES.includes(dto.status)) {
      throw new BadRequestException('Status tidak valid');
    }

    if (!dto.customerName?.trim()) {
      throw new BadRequestException('Nama pelanggan wajib diisi');
    }

    const items = (dto.items ?? []).filter((i) => i.qty > 0);

    if (!items.length) {
      throw new BadRequestException(
        'Minimal satu item dengan qty lebih dari 0',
      );
    }

    const exists = await this.prisma.order.findUnique({
      where: { id },
    });

    if (!exists) {
      throw new NotFoundException('Orderan tidak ditemukan');
    }

    const products = await this.loadProducts(items);
    const { itemsData, total } = priceItems(products, items);

    // Jika tanggal tidak dikirim oleh APK lama, pertahankan tanggal lama.
    const orderDate =
      dto.orderDate !== undefined && dto.orderDate !== null && dto.orderDate !== ''
        ? parseOrderDate(dto.orderDate)
        : exists.orderDate;

    return this.prisma.$transaction(async (tx) => {
      await tx.orderItem.deleteMany({
        where: { orderId: id },
      });

      return tx.order.update({
        where: { id },
        data: {
          customerName: dto.customerName.trim(),
          gameId: dto.gameId?.trim() ?? '',
          city: dto.city?.trim() ?? '',
          paymentMethod: dto.paymentMethod?.trim() ?? '',
          status: dto.status,

          // Tanggal transaksi dapat diedit.
          orderDate,

          // Waktu selesai tetap otomatis dan tidak mengikuti orderDate.
          completedAt:
            dto.status === 'Selesai'
              ? (exists.completedAt ?? new Date())
              : null,

          total,
          items: { create: itemsData },
        },
        include: { items: { include: { product: true } } },
      });
    });
  }

  // HAPUS ORDER
  async remove(id: number) {
    const exists = await this.prisma.order.findUnique({
      where: { id },
    });

    if (!exists) {
      throw new NotFoundException('Orderan tidak ditemukan');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.deleteMany({
        where: { orderId: id },
      });

      await tx.order.delete({
        where: { id },
      });
    });

    return { ok: true };
  }

  // REKAP PENJUALAN BERDASARKAN TANGGAL TRANSAKSI (orderDate)
  async salesSummary(period: string, from: string, to: string) {
    if (!['day', 'week', 'month'].includes(period)) {
      throw new BadRequestException('Periode tidak valid');
    }

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(to)
    ) {
      throw new BadRequestException('Format tanggal harus YYYY-MM-DD');
    }

    const start = parseOrderDate(from);
    const end = new Date(`${to}T23:59:59.999+07:00`);

    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
      throw new BadRequestException('Rentang tanggal tidak valid');
    }

    // Hanya order selesai, tetapi periode ditentukan oleh orderDate.
    const found = await this.prisma.order.findMany({
      where: {
        status: 'Selesai',
        orderDate: {
          gte: start,
          lte: end,
        },
      },
      include: {
        items: { include: { product: true } },
      },
      orderBy: {
        orderDate: 'desc',
      },
    });

    type Detail = {
      orderNo: string;
      customerName: string;
      gameId: string;
      paymentMethod: string;
      bbc: number;
      total: number;
      completedAt: string;
      orderDate: string;
    };

    type Bucket = {
      sortKey: number;
      label: string;
      orders: number;
      revenue: number;
      bbc: number;
      list: Detail[];
    };

    const map = new Map<string, Bucket>();

    let totalOrders = 0;
    let totalRevenue = 0;
    let totalBbc = 0;

    for (const o of found) {
      // Pengelompokan berdasarkan tanggal transaksi, bukan tanggal selesai.
      const when = toWib(o.orderDate);
      const y = when.getUTCFullYear();
      const m = when.getUTCMonth();
      const day = when.getUTCDate();

      let d: Date;
      let label: string;

      if (period === 'day') {
        d = new Date(Date.UTC(y, m, day));
        label = fmtTanggal(d);
      } else if (period === 'week') {
        const weekNo = Math.min(4, Math.ceil(day / 7));
        const weekStartDay = [1, 8, 15, 22][weekNo - 1];

        d = new Date(Date.UTC(y, m, weekStartDay));
        label = `Minggu ke-${weekNo} ${BULAN[m]} ${y}`;
      } else {
        d = new Date(Date.UTC(y, m, 1));
        label = `${BULAN[m]} ${y}`;
      }

      const key = d.toISOString();

      const bucket: Bucket =
        map.get(key) ?? {
          sortKey: d.getTime(),
          label,
          orders: 0,
          revenue: 0,
          bbc: 0,
          list: [],
        };

      const bbc = o.items.reduce(
        (sum, i) => sum + (i.product?.bbcQty ?? 0) * i.qty,
        0,
      );

      const completedAt = o.completedAt ?? o.createdAt;

      bucket.orders += 1;
      bucket.revenue += o.total;
      bucket.bbc += bbc;

      bucket.list.push({
        orderNo: o.orderNo,
        customerName: o.customerName,
        gameId: o.gameId,
        paymentMethod: o.paymentMethod,
        bbc,
        total: o.total,
        completedAt: completedAt.toISOString(),
        orderDate: o.orderDate.toISOString(),
      });

      map.set(key, bucket);

      totalOrders += 1;
      totalRevenue += o.total;
      totalBbc += bbc;
    }

    const buckets = [...map.values()]
      .sort((a, b) => b.sortKey - a.sortKey)
      .map((b) => ({
        label: b.label,
        orders: b.orders,
        revenue: b.revenue,
        bbc: b.bbc,
        items: b.list.sort(
          (x, y) => y.orderDate.localeCompare(x.orderDate),
        ),
      }));

    return {
      period,
      from,
      to,
      buckets,
      totals: {
        orders: totalOrders,
        revenue: totalRevenue,
        bbc: totalBbc,
      },
    };
  }

  // GEMINI API DENGAN RETRY
  private async callGemini(
    url: string,
    apiKey: string,
    body: unknown,
  ): Promise<any> {
    const maxAttempts = 3;

    for (let attempt = 1; ; attempt++) {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
      });

      if (res.ok) return res.json();

      const detail = await res.text();
      const retryable = res.status === 503 || res.status === 429;

      if (!retryable) {
        throw new InternalServerErrorException(
          `Gemini error ${res.status}: ${detail}`,
        );
      }

      if (attempt === maxAttempts) {
        throw new ServiceUnavailableException(
          'Layanan AI sedang sibuk, coba lagi beberapa saat lagi',
        );
      }

      await new Promise((r) =>
        setTimeout(r, 1000 * 2 ** (attempt - 1)),
      );
    }
  }

  // PARSING PESAN WHATSAPP
  async parse(text: string) {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      throw new InternalServerErrorException(
        'GEMINI_API_KEY belum diisi di .env',
      );
    }

    if (!text?.trim()) {
      throw new BadRequestException('Teks pesanan kosong');
    }

    if (text.length > 2000) {
      throw new BadRequestException(
        'Teks terlalu panjang (maks 2000 karakter)',
      );
    }

    const products = await this.prisma.product.findMany({
      where: { isActive: true },
      orderBy: { bbcQty: 'asc' },
    });

    const catalog = products
      .map((p) => `${p.id} | ${p.name} | Rp ${p.price}`)
      .join('\n');

    const prompt =
      `Ekstrak data pesanan dari chat WhatsApp berikut.\n\n` +
      `Daftar produk (id | nama | harga):\n${catalog}\n\n` +
      `Chat:\n${text}\n\n` +
      `Balas HANYA JSON dengan format:\n` +
      `{"customerName":"","gameId":"","city":"","paymentMethod":"","items":[{"productId":0,"qty":0}],"notes":""}\n` +
      `Aturan: productId harus salah satu id dari daftar produk. ` +
      `customerName adalah nilai setelah "NICK" (atau nama pelanggan jika tidak ada NICK). ` +
      `gameId adalah nilai setelah "ID" (angka game). ` +
      `Jika nama, kota, pembayaran, atau ID tidak ada di chat, isi string kosong. ` +
      `qty harus angka bulat.`;

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url =
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    const data: any = await this.callGemini(url, apiKey, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 800,
        responseMimeType: 'application/json',
      },
    });

    const raw: string =
      data.candidates?.[0]?.content?.parts
        ?.map((p: any) => p.text)
        .join('') ?? '';

    let parsed: any;

    try {
      parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
    } catch {
      throw new BadRequestException(
        'AI tidak membalas JSON yang valid, coba lagi',
      );
    }

    const validIds = new Set(products.map((p) => p.id));
    const warnings: string[] = [];
    const items: { productId: number; qty: number }[] = [];

    for (const item of Array.isArray(parsed.items) ? parsed.items : []) {
      const productId = Number(item.productId);
      const qty = Math.floor(Number(item.qty));

      if (validIds.has(productId) && qty > 0) {
        items.push({ productId, qty });
      } else {
        warnings.push(`Item dilewati: ${JSON.stringify(item)}`);
      }
    }

    const form = extractFormFields(text);

    return {
      customerName: form.customerName || String(parsed.customerName ?? '').trim(),
      gameId: form.gameId || String(parsed.gameId ?? '').trim(),
      city: String(parsed.city ?? '').trim(),
      paymentMethod:
        form.paymentMethod || String(parsed.paymentMethod ?? '').trim(),
      items,
      notes: String(parsed.notes ?? ''),
      warnings,
    };
  }
}
