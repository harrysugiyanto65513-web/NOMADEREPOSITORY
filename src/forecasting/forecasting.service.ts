import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { calcTotalBbc } from '../accounts/calc';

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function toWib(date: Date): Date {
  return new Date(date.getTime() + WIB_OFFSET_MS);
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

@Injectable()
export class ForecastingService {
  constructor(private prisma: PrismaService) {}

  async getForecast() {
    const now = toWib(new Date());

    // Prediksi selalu untuk bulan kalender berikutnya.
    const targetDate = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() + 1,
      1,
    ));

    const targetYear = targetDate.getUTCFullYear();
    const targetMonth = targetDate.getUTCMonth();
    const targetMonthDays = daysInMonth(targetYear, targetMonth);

    // Mengambil 3 bulan kalender lengkap sebelum bulan prediksi.
    const historyMonths = Array.from({ length: 3 }, (_, index) => {
      const date = new Date(Date.UTC(
        targetYear,
        targetMonth - 4 + index,
        1,
      ));

      return {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth(),
        weight: index + 1,
        days: daysInMonth(date.getUTCFullYear(), date.getUTCMonth()),
      };
    });

    const firstHistory = historyMonths[0];
    const start = new Date(Date.UTC(
      firstHistory.year,
      firstHistory.month,
      1,
      -7,
    ));

    const endMonth = historyMonths[2];
    const end = new Date(Date.UTC(
      endMonth.year,
      endMonth.month + 1,
      1,
      -7,
    ));

    const [products, accounts, orders] = await Promise.all([
      this.prisma.product.findMany({
        where: { isActive: true },
        orderBy: { bbcQty: 'asc' },
      }),

      this.prisma.bbcAccount.findMany({
        select: {
          serverCode: true,
          dbValues: true,
          currentVg: true,
        },
      }),

      this.prisma.order.findMany({
        where: {
          status: 'Selesai',
          orderDate: {
            gte: start,
            lt: end,
          },
        },
        include: {
          items: {
            include: { product: true },
          },
        },
        orderBy: { orderDate: 'asc' },
      }),
    ]);

    const totalStockBbc = accounts.reduce(
      (total, account) =>
        total + calcTotalBbc(
          account.serverCode,
          account.dbValues,
          account.currentVg,
        ),
      0,
    );

    const weekRanges = [
      { week: 1, startDay: 1, endDay: 7 },
      { week: 2, startDay: 8, endDay: 14 },
      { week: 3, startDay: 15, endDay: 21 },
      { week: 4, startDay: 22, endDay: targetMonthDays },
    ];

    const results = products.map((product) => {
      const monthlyRates = historyMonths.map((history) => {
        const bucket = weekRanges.map((range) => {
          const startDay = range.startDay;
          const endDay = Math.min(range.endDay, history.days);
          let demand = 0;

          for (const order of orders) {
            const orderWib = toWib(order.orderDate);
            const orderYear = orderWib.getUTCFullYear();
            const orderMonth = orderWib.getUTCMonth();
            const orderDay = orderWib.getUTCDate();

            if (
              orderYear !== history.year ||
              orderMonth !== history.month ||
              orderDay < startDay ||
              orderDay > endDay
            ) {
              continue;
            }

            for (const item of order.items) {
              if (item.productId === product.id) {
                demand += item.qty * item.product.bbcQty;
              }
            }
          }

          const periodDays = endDay - startDay + 1;

          return {
            week: range.week,
            demand,
            days: periodDays,
            dailyAverage: periodDays > 0 ? demand / periodDays : 0,
          };
        });

        return {
          month: `${BULAN[history.month]} ${history.year}`,
          weight: history.weight,
          weeks: bucket,
        };
      });

      const weeklyForecast = weekRanges.map((range) => {
        const days = range.endDay - range.startDay + 1;

        const weightedDailyDemand = monthlyRates.reduce(
          (sum, history) => {
            const week = history.weeks.find(
              (item) => item.week === range.week,
            );

            return sum + (week ? week.dailyAverage * history.weight : 0);
          },
          0,
        );

        const totalWeight = monthlyRates.reduce(
          (sum, history) => sum + history.weight,
          0,
        );

        const dailyForecast = totalWeight > 0
          ? weightedDailyDemand / totalWeight
          : 0;

        return {
          week: range.week,
          label: `Minggu ${range.week}`,
          startDate: dateKey(targetYear, targetMonth, range.startDay),
          endDate: dateKey(targetYear, targetMonth, range.endDay),
          days,
          forecastBbc: Math.round(dailyForecast * days),
        };
      });

      const monthlyForecast = weeklyForecast.reduce(
        (sum, week) => sum + week.forecastBbc,
        0,
      );

      return {
        productId: product.id,
        code: product.code,
        name: product.name,
        bbcPerUnit: product.bbcQty,
        stockBbc: totalStockBbc,
        weeklyForecast,
        monthlyForecast,
      };
    });

    return {
      period: 'next_month',
      targetMonth: `${BULAN[targetMonth]} ${targetYear}`,
      targetYear,
      targetMonthNumber: targetMonth + 1,
      stockBbc: totalStockBbc,
      history: historyMonths.map((item) => ({
        month: `${BULAN[item.month]} ${item.year}`,
        weight: item.weight,
      })),
      products: results,
      totals: {
        products: results.length,
        monthlyForecastBbc: results.reduce(
          (sum, product) => sum + product.monthlyForecast,
          0,
        ),
      },
    };
  }
}
