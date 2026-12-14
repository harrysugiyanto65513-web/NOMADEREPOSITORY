import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { calcTotalBbc } from '../accounts/calc';

const SYSTEM_PROMPT = `Kamu adalah asisten untuk aplikasi ERP NOMADEN.
Jawab dalam bahasa Indonesia, singkat, dan jelas.
Jawab hanya berdasarkan data akun yang diberikan. Jika jawabannya tidak ada di data, katakan dengan jujur.
Jangan menghitung ulang TBBC. Gunakan nilai TBBC yang sudah tertulis di data.`;

@Injectable()
export class AiService {
  constructor(private prisma: PrismaService) {}

  async ask(question: string) {
    const apiKey = process.env.GEMINI_API_KEY;
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

    if (!apiKey) throw new InternalServerErrorException('GEMINI_API_KEY belum diisi di .env');
    if (!question?.trim()) throw new BadRequestException('Pertanyaan tidak boleh kosong');
    if (question.length > 500) throw new BadRequestException('Pertanyaan maksimal 500 karakter');

    const rows = await this.prisma.bbcAccount.findMany({
      orderBy: [{ serverCode: 'asc' }, { id: 'asc' }],
    });

    const context = rows
      .map((r) => {
        const tbbc = calcTotalBbc(r.serverCode, r.dbValues, r.currentVg);
        return `${r.account} | server ${r.serverCode} | DB ${r.dbValues.join('/')} | CV ${r.currentVg} | TBBC ${tbbc} | VNU ${r.vgNextUpdate} | DEV ID ${r.devId || '-'}`;
      })
      .join('\n');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [
          {
            role: 'user',
            parts: [{ text: `Data akun:\n${context || '(belum ada data)'}\n\nPertanyaan: ${question}` }],
          },
        ],
        generationConfig: { temperature: 0.2, maxOutputTokens: 800 },
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      throw new InternalServerErrorException(`Gemini error ${res.status}: ${detail}`);
    }

    const data: any = await res.json();
    const answer =
      data.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') ??
      'Tidak ada jawaban dari AI';

    return { answer };
  }
}
