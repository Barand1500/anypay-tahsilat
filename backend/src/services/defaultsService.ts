import { prisma } from '../lib/prisma.js';
import { getOrCreateAyarlarRow, SettingsError } from './settingsService.js';

/** Taksit planı kutuları — yalnızca görünüm (dizilim + yazılar) */
const STYLE_COLORS = ['#334155', '#1d4ed8', '#15803d', '#dc2626', '#ea580c', '#7e22ce'];
type StyleKey = 'amount' | 'total' | 'vade' | 'watermarkLabel';

export type InstallmentLayout = {
  columns: 0 | 4 | 6;
  styles: Record<StyleKey, { size: 'sm' | 'md' | 'lg'; color: string }>;
  show: { ribbon: boolean; selectedPill: boolean; watermark: boolean; vade: boolean };
  texts: { ribbon: string; selectedPill: string; watermarkLabel: string; total: string; vade: string };
};

export function defaultInstallmentLayout(): InstallmentLayout {
  return {
    columns: 0,
    styles: {
      amount: { size: 'md', color: '' },
      total: { size: 'md', color: '' },
      vade: { size: 'md', color: '' },
      watermarkLabel: { size: 'md', color: '' },
    },
    show: { ribbon: true, selectedPill: true, watermark: true, vade: true },
    texts: {
      ribbon: 'KOMİSYON YOK',
      selectedPill: 'Seçili',
      watermarkLabel: 'taksit',
      total: 'Toplam',
      vade: 'Vade Farkı',
    },
  };
}

export function normalizeInstallmentLayout(raw: unknown): InstallmentLayout {
  const base = defaultInstallmentLayout();
  if (!raw || typeof raw !== 'object') return base;
  const p = raw as {
    columns?: unknown;
    show?: Record<string, unknown>;
    texts?: Record<string, unknown>;
    styles?: Record<string, { size?: unknown; color?: unknown } | undefined>;
  };
  const columns = ([0, 4, 6] as number[]).includes(Number(p.columns))
    ? (Number(p.columns) as InstallmentLayout['columns'])
    : 0;
  const show = { ...base.show };
  for (const k of Object.keys(show) as (keyof typeof show)[]) {
    const v = p.show?.[k];
    if (typeof v === 'boolean') show[k] = v;
  }
  const texts = { ...base.texts };
  for (const k of Object.keys(texts) as (keyof typeof texts)[]) {
    const v = p.texts?.[k];
    if (typeof v === 'string') texts[k] = v.replace(/[<>]/g, '').trim().slice(0, 24);
  }
  const styles = { ...base.styles };
  for (const k of Object.keys(styles) as StyleKey[]) {
    const v = p.styles?.[k];
    const size = v?.size === 'sm' || v?.size === 'lg' ? v.size : 'md';
    const color = typeof v?.color === 'string' && STYLE_COLORS.includes(v.color) ? v.color : '';
    styles[k] = { size, color };
  }
  return { columns, styles, show, texts };
}

export type PublicAppDefaults = {
  panelTheme: 'light' | 'dark';
  landingPath: string;
  payType: 'ch' | 'fatura';
  /** Para birimi id (string) veya eski kısa kod */
  currency: string;
  /** Cari tipi adı (boş = belirtilmemiş) */
  accountType: string;
  customerKind: 'gercek' | 'tuzel' | 'yabanci';
  virtualPos: 'bank' | 'external';
  /** Vergi dairesi adı (boş = belirtilmemiş) */
  taxOffice: string;
  country: string;
  displayMode: 'window' | 'fullscreen';
  filterOpen: Record<string, boolean>;
  installmentLayout: InstallmentLayout;
};

const FILTER_KEYS = [
  'hareketler',
  'odeme-istekleri',
  'istatistikler',
  'tahsilat-raporu',
  'musteri-tahsilat',
  'kart-tahsilat',
  'banka-tahsilat',
  'gonderim-gecmisi',
] as const;

const LANDING_ALLOWED = new Set([
  '/',
  '/musteriler',
  '/hareketler',
  '/odeme-istekleri',
  '/raporlar/istatistikler',
  '/hizli-odeme',
]);

function defaultFilterOpen(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const k of FILTER_KEYS) out[k] = true;
  return out;
}

export function defaultAppDefaults(): PublicAppDefaults {
  return {
    panelTheme: 'light',
    landingPath: '/',
    payType: 'ch',
    currency: '',
    accountType: '',
    customerKind: 'gercek',
    virtualPos: 'bank',
    taxOffice: '',
    country: 'TR',
    displayMode: 'window',
    filterOpen: defaultFilterOpen(),
    installmentLayout: defaultInstallmentLayout(),
  };
}

function normalizeFilterOpen(raw: unknown): Record<string, boolean> {
  const base = defaultFilterOpen();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  for (const k of FILTER_KEYS) {
    if (typeof obj[k] === 'boolean') base[k] = obj[k];
  }
  return base;
}

export function normalizeDefaults(raw: unknown): PublicAppDefaults {
  const base = defaultAppDefaults();
  if (!raw || typeof raw !== 'object') return base;
  const p = raw as Partial<PublicAppDefaults> & { filterOpen?: unknown };

  const panelTheme = p.panelTheme === 'dark' ? 'dark' : 'light';
  const payType = p.payType === 'fatura' ? 'fatura' : 'ch';
  const customerKind =
    p.customerKind === 'tuzel' || p.customerKind === 'yabanci' ? p.customerKind : 'gercek';
  const virtualPos = p.virtualPos === 'external' ? 'external' : 'bank';
  const displayMode = p.displayMode === 'fullscreen' ? 'fullscreen' : 'window';
  const landingPath =
    typeof p.landingPath === 'string' && LANDING_ALLOWED.has(p.landingPath)
      ? p.landingPath
      : '/';

  return {
    panelTheme,
    landingPath,
    payType,
    currency: typeof p.currency === 'string' ? p.currency.slice(0, 64) : '',
    accountType: typeof p.accountType === 'string' ? p.accountType.slice(0, 255) : '',
    customerKind,
    virtualPos,
    taxOffice: typeof p.taxOffice === 'string' ? p.taxOffice.slice(0, 255) : '',
    country: typeof p.country === 'string' && p.country.trim() ? p.country.slice(0, 8) : 'TR',
    displayMode,
    filterOpen: normalizeFilterOpen(p.filterOpen),
    installmentLayout: normalizeInstallmentLayout((p as { installmentLayout?: unknown }).installmentLayout),
  };
}

async function getRow() {
  return getOrCreateAyarlarRow();
}

export async function getAppDefaultsSettings(): Promise<PublicAppDefaults> {
  const row = await getRow();
  const raw = row.varsayilanlar;
  if (!raw?.trim()) return defaultAppDefaults();
  try {
    return normalizeDefaults(JSON.parse(raw) as unknown);
  } catch {
    return defaultAppDefaults();
  }
}

export async function updateAppDefaultsSettings(
  input: unknown,
): Promise<PublicAppDefaults> {
  const row = await getRow();
  const incoming = (input && typeof input === 'object' ? { ...(input as Record<string, unknown>) } : {}) as Record<string, unknown>;
  if (incoming.installmentLayout === undefined) {
    incoming.installmentLayout = (await getAppDefaultsSettings()).installmentLayout;
  }
  const cleaned = normalizeDefaults(incoming);
  await prisma.ayarlar.update({
    where: { id: row.id },
    data: { varsayilanlar: JSON.stringify(cleaned) },
  });
  return cleaned;
}
