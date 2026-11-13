import { prisma } from './prisma.js';

/**
 * BIN'deki banka adını ("FİNANSBANK A.Ş.", "T. GARANTİ BANKASI A.Ş." …) panelde tanımlı banka satırına eşleştirir.
 * Sıra: birebir ad → takma ad (Finansbank ↔ QNB) → içinde geçme.
 * Birden fazla aday kalırsa aktif sanal POS'u olan banka tercih edilir
 * (örn. "Enpara.com QNB Finansbank A.Ş." satırı ile "QNB Bank" satırı karışmasın).
 * Merkezi API (tenantPos) ile aynı kuraldır.
 */

const norm = (value: unknown) =>
  String(value || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');

const words = (value: unknown) =>
  ` ${String(value || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;

const BANK_ALIASES: Array<{ key: string; hints: string[] }> = [
  { key: 'akbank', hints: ['akbank'] },
  { key: 'garanti', hints: ['garanti'] },
  { key: 'isbank', hints: ['isbank', 'is bank', 'is bankasi'] },
  { key: 'yapikredi', hints: ['yapi kredi', 'yapikredi', 'yapi ve kredi'] },
  { key: 'turkiyefinans', hints: ['turkiye finans'] },
  { key: 'qnb', hints: ['qnb', 'finansbank'] },
  { key: 'ziraat', hints: ['ziraat'] },
  { key: 'halkbank', hints: ['halk'] },
  { key: 'vakifbank', hints: ['vakif'] },
  { key: 'denizbank', hints: ['deniz'] },
  { key: 'teb', hints: ['teb', 'turk ekonomi', 'ekonomi bank'] },
  { key: 'ing', hints: ['ing'] },
  { key: 'hsbc', hints: ['hsbc'] },
  { key: 'kuveytturk', hints: ['kuveyt'] },
  { key: 'fibabanka', hints: ['fiba'] },
  { key: 'odeabank', hints: ['odea'] },
  { key: 'sekerbank', hints: ['seker'] },
  { key: 'anadolubank', hints: ['anadolu'] },
  { key: 'alternatif', hints: ['alternatif'] },
  { key: 'albaraka', hints: ['albaraka'] },
  { key: 'tosla', hints: ['tosla'] },
];

function aliasKey(name: unknown): string | null {
  const text = words(name);
  let best: { key: string; length: number } | null = null;
  for (const alias of BANK_ALIASES) {
    for (const hint of alias.hints) {
      if (text.includes(` ${hint}`) && (!best || hint.length > best.length)) best = { key: alias.key, length: hint.length };
    }
  }
  return best?.key ?? null;
}

export type BankRow = { id: number; adi: string | null; kisaAdi: string | null };

/** Eşleşen banka satırı; bulunamaz veya belirsiz kalırsa null */
export function matchBankRow<T extends BankRow>(requestedName: string, rows: T[], activePosBankIds: Set<number>): T | null {
  const wanted = norm(requestedName);
  if (!wanted) return null;
  const prefer = (list: T[]) => {
    const withPos = list.filter((r) => activePosBankIds.has(r.id));
    return withPos.length ? withPos : list;
  };
  const pick = (list: T[]): T | null => {
    const l = prefer(list);
    return l.length === 1 ? l[0]! : null;
  };

  const exact = rows.filter((r) => norm(r.adi) === wanted || norm(r.kisaAdi) === wanted);
  if (exact.length) return pick(exact);

  const key = aliasKey(requestedName);
  if (key) {
    const byAlias = rows.filter((r) => aliasKey(r.adi) === key || aliasKey(r.kisaAdi) === key);
    if (byAlias.length) return pick(byAlias);
  }

  const partial = rows.filter((r) => {
    const n = norm(r.adi);
    const s = norm(r.kisaAdi);
    return (n && (n.includes(wanted) || wanted.includes(n))) || (s && (s.includes(wanted) || wanted.includes(s)));
  });
  return partial.length ? pick(partial) : null;
}

/** DB'den: banka adına göre banka id (aktif POS'u olan tercih edilir) */
export async function resolveBankIdByName(name: string): Promise<number | null> {
  const [banks, poses] = await Promise.all([
    prisma.banka.findMany({
      where: { OR: [{ remove: null }, { remove: false }] },
      select: { id: true, adi: true, kisaAdi: true },
    }),
    prisma.sanalPosTanim.findMany({
      where: { aktif: true, OR: [{ remove: null }, { remove: false }] },
      select: { bankaId: true },
    }),
  ]);
  const hit = matchBankRow(name, banks, new Set(poses.map((p) => p.bankaId)));
  return hit?.id ?? null;
}
