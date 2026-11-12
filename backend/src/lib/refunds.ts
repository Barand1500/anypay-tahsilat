/** Hareket iade kayıtları (odemeler.iptal_iade_hareket) — kısmi iade toplamı */

type ReverseEntry = { tip?: string; tutar?: number; bankSuccess?: boolean };

function parseReverseEntries(raw: string | null | undefined): ReverseEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ReverseEntry[]) : [];
  } catch {
    return [];
  }
}

/** Bankaca onaylanan iadelerin toplamı (tip "2"; iptal sayılmaz) */
export function refundedTotalOf(raw: string | null | undefined): number {
  let sum = 0;
  for (const e of parseReverseEntries(raw)) {
    if (String(e.tip ?? '1') !== '2' || e.bankSuccess === false) continue;
    const t = Number(e.tutar);
    if (Number.isFinite(t) && t > 0) sum += t;
  }
  return Math.round(sum * 100) / 100;
}

/** Ödenmiş hareketin iade düşülmüş (net) tutarı — raporlar için */
export function netOfRefunds(gross: number, raw: string | null | undefined): number {
  const g = Number.isFinite(gross) ? gross : 0;
  const refunded = refundedTotalOf(raw);
  if (refunded <= 0) return g;
  return Math.max(0, Math.round((g - refunded) * 100) / 100);
}
