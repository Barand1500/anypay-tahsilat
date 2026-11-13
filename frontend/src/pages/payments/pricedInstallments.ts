import {
  getDefaultPosBrand,
  getAllBanks,
  getPosBanks,
  getPosRedirects,
  type DefaultPosBrand,
  type PosRedirect,
} from '../../lib/posRedirectStore';
import type { BankInfo, InstallmentRow } from './mockBanks';
import { digitsOnly, normalizeBankText, resolveBankFromName } from './mockBanks';

/**
 * Public / Ödeme Al / Hızlı Ödeme — tek taksit listesi mantığı.
 * Alt limit + izin dışı taksitler listeden çıkarılır (soluk gösterilmez).
 */
export function buildPricedInstallments(opts: {
  amount: number;
  rates: InstallmentRow[];
  /** null/[] = kısıt yok; dizi = yalnızca bunlar görünür/seçilir */
  allowedNs?: number[] | null;
}): InstallmentRow[] {
  const amount = opts.amount;
  if (!Number.isFinite(amount) || amount <= 0) return [];

  const allowed =
    opts.allowedNs != null && opts.allowedNs.length > 0
      ? new Set(opts.allowedNs)
      : null;

  const fromBank = opts.rates
    .filter((rate) => {
      if ((rate.minLimit ?? 0) > amount) return false;
      if (allowed && !allowed.has(rate.n)) return false;
      return true;
    })
    .slice()
    .sort((a, b) => a.n - b.n);

  if (fromBank.length) return fromBank;

  const allowTekCekim = !allowed || allowed.has(1);
  if (allowTekCekim) {
    return [
      {
        n: 1,
        plusN: 0,
        commissionPct: 0,
        installmentAmount: amount,
        totalAmount: amount,
        minLimit: 0,
      },
    ];
  }
  return [];
}

/** Rates / installments API sorgu alanları — üç ekranda aynı */
export function ratesBankQuery(
  bank: BankInfo | null | undefined,
  cardDigits: string,
): { bankName: string | null; bankId: string | null; bin: string | null } {
  const digits = digitsOnly(cardDigits);
  const numericId =
    bank?.numericId && /^\d+$/.test(bank.numericId)
      ? bank.numericId
      : bank?.id && /^\d+$/.test(bank.id)
        ? bank.id
        : null;
  return {
    bankName: bank?.name || bank?.fullName || null,
    bankId: numericId,
    // Sunucu en fazla 8 haneyi kullanır; her tuşta değişmesin diye 6 / 8 haneye sabitle (gereksiz yeniden sorgu ve titreme olmasın)
    bin: digits.length >= 8 ? digits.slice(0, 8) : digits.length >= 6 ? digits.slice(0, 6) : null,
  };
}

/**
 * Kaynak banka eşlemesi — yalnızca id veya marka ipucu.
 * "bankasi" gibi genel kelime YASAK (TEB→Garanti, Halkbank kartına yanlış yapışıyordu).
 */
function bankMatchesRedirectSource(bank: BankInfo, redirect: PosRedirect): boolean {
  const id = bank.numericId || (/^\d+$/.test(bank.id) ? bank.id : '');
  if (id && String(id) === String(redirect.sourceBankId)) return true;

  const sourceNorm = normalizeBankText(redirect.sourceBankName);
  const bankNorm = normalizeBankText(`${bank.id} ${bank.name} ${bank.fullName}`);
  if (!sourceNorm || !bankNorm) return false;

  // Uzun / spesifik markalar önce
  const brands = [
    'halkbank',
    'yapikredi',
    'finansbank',
    'kuveytturk',
    'vakifbank',
    'denizbank',
    'garanti',
    'akbank',
    'isbank',
    'ziraat',
    'qnb',
    'teb',
    'ing',
    'hsbc',
    'halk',
    'vakif',
    'deniz',
    'yapi',
    'kuveyt',
  ];
  for (const h of brands) {
    if (sourceNorm.includes(h) && bankNorm.includes(h)) return true;
  }
  // Katalog slug (halkbank) kaynak adda geçiyorsa
  const slug = normalizeBankText(bank.id);
  if (slug.length >= 3 && sourceNorm.includes(slug)) return true;
  return false;
}

function toDisplayBank(
  bankId: string,
  bankName: string,
  logoUrl: string,
): BankInfo {
  const catalog = resolveBankFromName(bankName, bankId);
  const logo = (logoUrl || catalog?.logo || '').trim();
  if (catalog) {
    return {
      ...catalog,
      numericId: bankId || catalog.numericId || null,
      name: catalog.name,
      fullName: bankName || catalog.fullName,
      logo: logo || catalog.logo,
    };
  }
  return {
    id: bankId || 'pos',
    numericId: bankId || null,
    name: bankName || 'Banka',
    fullName: bankName || 'Banka',
    logo,
    bins: [],
  };
}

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

/** Banka adındaki takma ad anahtarı (sunucudaki ile aynı liste) */
function aliasKey(name: string): string | null {
  const text = ` ${normalizeBankText(name)} `;
  let best: { key: string; length: number } | null = null;
  for (const alias of BANK_ALIASES) {
    for (const hint of alias.hints) {
      if (text.includes(` ${hint}`) && (!best || hint.length > best.length)) best = { key: alias.key, length: hint.length };
    }
  }
  return best?.key ?? null;
}

/** Sunucudaki gibi kısa/uzun ad karşılaştırması (boşluk ve noktalama yok sayılır) */
function normBankKey(v: string): string {
  return normalizeBankText(v).replace(/ /g, '');
}

/**
 * Ödeme sırasında sunucunun yaptığı eşleştirmeyi ekranda aynen uygular.
 * Banka bulunamazsa / birden fazla eşleşirse null (eski davranış).
 */
function resolvePaymentPosBank(
  cardBank: BankInfo,
  redirects: PosRedirect[],
  defaultPos: DefaultPosBrand | null,
): BankInfo | null {
  const banks = getAllBanks();
  if (!banks.length) return null;
  const wanted = normBankKey(cardBank.binName || cardBank.fullName || cardBank.name);
  if (!wanted) return null;
  const nameOf = (b: { name: string; shortName: string }) => [normBankKey(b.name), normBankKey(b.shortName)];
  // Sunucudaki sıra: birebir ad → takma ad (Finansbank ↔ QNB) → içinde geçme. Birden fazla aday kalırsa aktif POS'u olan banka tercih edilir.
  const prefer = (list: typeof banks) => {
    const withPos = list.filter((b) => b.hasPos);
    return withPos.length ? withPos : list;
  };
  let matches = banks.filter((b) => nameOf(b).includes(wanted));
  if (!matches.length) {
    const key = aliasKey(cardBank.binName || cardBank.fullName || cardBank.name);
    if (key) matches = banks.filter((b) => aliasKey(b.name) === key || aliasKey(b.shortName) === key);
  }
  if (!matches.length) {
    matches = banks.filter((b) => nameOf(b).some((n) => n && (n.includes(wanted) || wanted.includes(n))));
  }
  matches = prefer(matches);
  if (matches.length !== 1) return null;
  const bank = matches[0]!;
  const posBanks = getPosBanks();
  const show = (id: string) => {
    const p = posBanks.find((x) => x.bankId === id);
    return p ? toDisplayBank(p.bankId, p.bankName, p.bankLogoUrl) : null;
  };
  if (bank.hasPos) return show(bank.id);
  const redirect = redirects.find((r) => String(r.sourceBankId) === bank.id);
  if (redirect && banks.find((b) => b.id === String(redirect.targetBankId))?.hasPos) {
    return toDisplayBank(redirect.targetBankId, redirect.targetBankName, redirect.targetBankLogoUrl);
  }
  if (defaultPos?.bankName || defaultPos?.bankLogoUrl) {
    return toDisplayBank(defaultPos.bankId || '', defaultPos.bankName || '', defaultPos.bankLogoUrl || '');
  }
  return null;
}

export type PosDisplayOpts = {
  redirects?: PosRedirect[] | null;
  /** Sanal POS Tanımları › varsayılan — yönlendirme yoksa bu logo */
  defaultPos?: DefaultPosBrand | null;
};

/**
 * Banka & Taksit logosu:
 * 1) Ortak Sanal POS yönlendirmesi varsa → hedef (Halkbank→QNB)
 * 2) Yoksa → varsayılan Sanal POS (Garanti vb.)
 * Kart input BIN logosu değişmez.
 */
export function applyPosDisplayBank(
  cardBank: BankInfo | null,
  opts?: PosDisplayOpts | PosRedirect[] | null,
): BankInfo | null {
  if (!cardBank) return null;

  // Geriye uyum: eski imza applyPosDisplayBank(bank, redirects[])
  const normalized: PosDisplayOpts = Array.isArray(opts)
    ? { redirects: opts }
    : opts ?? {};

  const redirects =
    normalized.redirects && normalized.redirects.length > 0
      ? normalized.redirects
      : getPosRedirects();
  const defaultPos = normalized.defaultPos !== undefined
    ? normalized.defaultPos
    : getDefaultPosBrand();

  // Ödemedeki çözümleme sırası: kartın bankası (ad eşleşmesi) → kendi aktif POS'u → Ortak Sanal POS yönlendirmesi → varsayılan POS
  const resolved = resolvePaymentPosBank(cardBank, redirects, defaultPos);
  if (resolved) return resolved;

  const hit = redirects.find((r) => bankMatchesRedirectSource(cardBank, r));
  if (hit) {
    return toDisplayBank(hit.targetBankId, hit.targetBankName, hit.targetBankLogoUrl);
  }

  if (defaultPos?.bankName || defaultPos?.bankLogoUrl) {
    return toDisplayBank(
      defaultPos.bankId || '',
      defaultPos.bankName || '',
      defaultPos.bankLogoUrl || '',
    );
  }

  // Son çare: kart bankası (varsayılan POS yüklenene kadar)
  return cardBank;
}
