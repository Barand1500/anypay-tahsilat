/** Taksit Planı Düzeni — yalnızca görünüm (kutu dizilimi + kutu içi yazılar). Tutar/komisyon hesabı etkilenmez. */

export type InstallmentColumns = 0 | 4 | 6; // 0 = otomatik (ekrana göre)

export type InstallmentSize = 'sm' | 'md' | 'lg';
export type InstallmentStyleKey = 'amount' | 'total' | 'vade' | 'watermarkLabel';
export type InstallmentTextStyle = { size: InstallmentSize; color: string };

/** Renk paleti — '' = kutunun kendi rengi. Seçili (mavi) kutuda renk uygulanmaz. */
export const STYLE_COLORS: { value: string; label: string }[] = [
  { value: '', label: 'Varsayılan' },
  { value: '#334155', label: 'Koyu gri' },
  { value: '#1d4ed8', label: 'Mavi' },
  { value: '#15803d', label: 'Yeşil' },
  { value: '#dc2626', label: 'Kırmızı' },
  { value: '#ea580c', label: 'Turuncu' },
  { value: '#7e22ce', label: 'Mor' },
];

export const SIZE_OPTIONS: { value: InstallmentSize; label: string }[] = [
  { value: 'sm', label: 'Küçük' },
  { value: 'md', label: 'Normal' },
  { value: 'lg', label: 'Büyük' },
];

export type InstallmentLayout = {
  columns: InstallmentColumns;
  styles: Record<InstallmentStyleKey, InstallmentTextStyle>;
  show: {
    ribbon: boolean;
    selectedPill: boolean;
    watermark: boolean;
    vade: boolean;
  };
  texts: {
    ribbon: string;
    selectedPill: string;
    watermarkLabel: string;
    total: string;
    vade: string;
  };
};

export const INSTALLMENT_TEXT_MAX = 24;

export const COLUMN_OPTIONS: { value: InstallmentColumns; label: string }[] = [
  { value: 0, label: 'Otomatik' },
  { value: 4, label: "4'lü" },
  { value: 6, label: "6'lı" },
];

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
    ? (Number(p.columns) as InstallmentColumns)
    : 0;
  const show = { ...base.show };
  for (const k of Object.keys(show) as (keyof typeof show)[]) {
    if (typeof p.show?.[k] === 'boolean') show[k] = p.show[k] as boolean;
  }
  const texts = { ...base.texts };
  for (const k of Object.keys(texts) as (keyof typeof texts)[]) {
    const v = p.texts?.[k];
    if (typeof v === 'string') texts[k] = v.replace(/[<>]/g, '').slice(0, INSTALLMENT_TEXT_MAX);
  }
  const styles = { ...base.styles };
  for (const k of Object.keys(styles) as InstallmentStyleKey[]) {
    const v = p.styles?.[k];
    const size = v?.size === 'sm' || v?.size === 'lg' ? v.size : 'md';
    const color = STYLE_COLORS.some((c) => c.value && c.value === v?.color) ? (v?.color as string) : '';
    styles[k] = { size, color };
  }
  return { columns, styles, show, texts };
}
