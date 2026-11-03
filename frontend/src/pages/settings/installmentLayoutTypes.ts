/** Taksit Planı Düzeni — yalnızca görünüm (kutu dizilimi + kutu içi yazılar). Tutar/komisyon hesabı etkilenmez. */

export type InstallmentColumns = 0 | 2 | 3 | 4 | 6; // 0 = otomatik (ekrana göre)

export type InstallmentLayout = {
  columns: InstallmentColumns;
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
  { value: 2, label: "2'li" },
  { value: 3, label: "3'lü" },
  { value: 4, label: "4'lü" },
  { value: 6, label: "6'lı" },
];

export function defaultInstallmentLayout(): InstallmentLayout {
  return {
    columns: 0,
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
  };
  const columns = ([0, 2, 3, 4, 6] as number[]).includes(Number(p.columns))
    ? (Number(p.columns) as InstallmentColumns)
    : 0;
  const show = { ...base.show };
  for (const k of Object.keys(show) as (keyof typeof show)[]) {
    if (typeof p.show?.[k] === 'boolean') show[k] = p.show[k] as boolean;
  }
  const texts = { ...base.texts };
  for (const k of Object.keys(texts) as (keyof typeof texts)[]) {
    const v = p.texts?.[k];
    if (typeof v === 'string') {
      const t = v.replace(/[<>]/g, '').trim().slice(0, INSTALLMENT_TEXT_MAX);
      if (t) texts[k] = t;
    }
  }
  return { columns, show, texts };
}
