import { InstallmentPlanCardBody } from '../payments/installmentDisplay';
import { InstallmentLayoutContext } from '../payments/installmentLayoutContext';
import { formatMoneyTr, type InstallmentRow } from '../payments/mockBanks';
import {
  COLUMN_OPTIONS,
  defaultInstallmentLayout,
  INSTALLMENT_TEXT_MAX,
  normalizeInstallmentLayout,
  type InstallmentLayout,
} from './installmentLayoutTypes';

type Props = {
  value: InstallmentLayout;
  onChange: (next: InstallmentLayout) => void;
};

const SAMPLE_BASE = 100000;
const SAMPLE_NORMAL: InstallmentRow = {
  n: 3,
  plusN: 0,
  commissionPct: 9.48,
  installmentAmount: 36493.33,
  totalAmount: 109480,
  minLimit: 0,
};
const SAMPLE_SELECTED: InstallmentRow = {
  n: 1,
  plusN: 0,
  commissionPct: 0,
  installmentAmount: 100000,
  totalAmount: 100000,
  minLimit: 0,
};

type Row = {
  label: string;
  hint: string;
  text: keyof InstallmentLayout['texts'];
  show?: keyof InstallmentLayout['show'];
};

const ROWS: Row[] = [
  { label: 'Şerit', hint: 'Komisyonsuz kutuların köşesindeki şerit', text: 'ribbon', show: 'ribbon' },
  { label: 'Seçili etiketi', hint: 'Seçilen kutudaki küçük etiket', text: 'selectedPill', show: 'selectedPill' },
  { label: 'Büyük taksit rakamı', hint: 'Rakamın yanındaki yazı', text: 'watermarkLabel', show: 'watermark' },
  { label: 'Vade farkı satırı', hint: 'Komisyonlu kutuların alt satırı', text: 'vade', show: 'vade' },
  { label: 'Toplam satırı', hint: 'Taksit tutarının altındaki toplam', text: 'total' },
];

/** Ayarlar › Varsayılanlar › Taksit Planı Düzeni — yalnızca görünüm */
export function InstallmentLayoutSection({ value, onChange }: Props) {
  const layout = normalizeInstallmentLayout(value);
  const isDefault = JSON.stringify(layout) === JSON.stringify(defaultInstallmentLayout());

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
      <div className="space-y-6">
        <div>
          <p className="mb-2 text-sm font-semibold text-[var(--panel-ink)]">Satırda kaç kutu</p>
          <div className="inline-flex rounded-xl border border-[var(--panel-line)] bg-[var(--panel-bg)] p-1">
            {COLUMN_OPTIONS.map((opt) => {
              const active = layout.columns === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-km-jump
                  aria-pressed={active}
                  onClick={() => onChange({ ...value, columns: opt.value })}
                  className={[
                    'rounded-lg px-5 py-1.5 text-sm font-semibold transition',
                    active
                      ? 'bg-[var(--color-brand-600)] text-white shadow-sm'
                      : 'text-[var(--panel-muted)] hover:text-[var(--panel-ink)]',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-[var(--panel-muted)]">
            4&apos;lü: 12 taksit 4-4-4 dizilir. 6&apos;lı: 6-6 dizilir. Ekran dar kalırsa sayı kendiliğinden azalır.
            Otomatik: ekrana sığdığı kadar kutu dizilir.
          </p>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold text-[var(--panel-ink)]">Kutu içeriği</p>
          <ul className="divide-y divide-[var(--panel-line)] rounded-xl border border-[var(--panel-line)] bg-[var(--panel-bg)]">
            {ROWS.map((row) => {
              const on = row.show ? layout.show[row.show] : true;
              return (
                <li key={row.text} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
                    {row.show ? (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={`${row.label} göster`}
                        data-km-jump
                        onClick={() =>
                          onChange({ ...value, show: { ...layout.show, [row.show as string]: !on } })
                        }
                        className={[
                          'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                          on ? 'bg-[var(--color-brand-600)]' : 'bg-[var(--panel-line)]',
                        ].join(' ')}
                      >
                        <span
                          className={[
                            'absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform',
                            on ? 'translate-x-5' : '',
                          ].join(' ')}
                        />
                      </button>
                    ) : (
                      <span className="w-11 shrink-0 text-center text-[10px] font-semibold uppercase tracking-wide text-[var(--panel-muted)]">
                        hep
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--panel-ink)]">{row.label}</p>
                      <p className="truncate text-xs text-[var(--panel-muted)]">{row.hint}</p>
                    </div>
                  </div>
                  <input
                    type="text"
                    data-km-jump
                    aria-label={`${row.label} yazısı`}
                    value={value.texts?.[row.text] ?? layout.texts[row.text]}
                    maxLength={INSTALLMENT_TEXT_MAX}
                    disabled={!on}
                    placeholder="(boş)"
                    onChange={(e) =>
                      onChange({
                        ...value,
                        texts: { ...layout.texts, ...value.texts, [row.text]: e.target.value.slice(0, INSTALLMENT_TEXT_MAX) },
                      })
                    }
                    className="w-full rounded-xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] px-3 py-2 text-sm text-[var(--panel-ink)] outline-none transition focus:border-[var(--input-border-focus)] disabled:opacity-40 sm:w-48"
                  />
                </li>
              );
            })}
          </ul>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--panel-muted)]">
              Taksit tutarı her zaman görünür. Yazıyı boş bırakırsan o yazı hiç görünmez.
            </p>
            <button
              type="button"
              data-km-jump
              disabled={isDefault}
              onClick={() => onChange(defaultInstallmentLayout())}
              className="rounded-lg border border-[var(--panel-line)] bg-[var(--panel-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--panel-ink)] transition hover:border-[var(--color-brand-500)]/40 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Varsayılana dön
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-dashed border-[var(--panel-line)] bg-[var(--panel-surface)]/60 p-4 lg:self-start">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--panel-muted)]">
          Önizleme
        </p>
        <InstallmentLayoutContext.Provider value={layout}>
          <div className="space-y-4">
            <div className="relative min-h-[148px] overflow-visible rounded-xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] p-4 text-left">
              <InstallmentPlanCardBody
                rate={SAMPLE_NORMAL}
                baseAmount={SAMPLE_BASE}
                commissionIncluded
                formatMoney={formatMoneyTr}
              />
            </div>
            <div className="install-card-selected relative min-h-[148px] overflow-visible rounded-xl border p-4 text-left">
              <InstallmentPlanCardBody
                rate={SAMPLE_SELECTED}
                baseAmount={SAMPLE_BASE}
                commissionIncluded
                formatMoney={formatMoneyTr}
                selected
              />
            </div>
          </div>
        </InstallmentLayoutContext.Provider>
        <p className="mt-3 text-xs text-[var(--panel-muted)]">
          Örnek değerlerle gösterilir. Kaydet&apos;e basınca Hızlı Ödeme, Ödeme Al ve ödeme linkine uygulanır.
        </p>
      </div>
    </div>
  );
}
