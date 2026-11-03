import { useState } from 'react';
import { TextInput } from '../../components/ui/TextInput';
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

const SHOW_ITEMS: { key: keyof InstallmentLayout['show']; label: string }[] = [
  { key: 'ribbon', label: 'Komisyon yok şeridi' },
  { key: 'selectedPill', label: 'Seçili etiketi' },
  { key: 'watermark', label: 'Büyük taksit rakamı' },
  { key: 'vade', label: 'Vade farkı satırı' },
];

const TEXT_ITEMS: { key: keyof InstallmentLayout['texts']; label: string }[] = [
  { key: 'ribbon', label: 'Şerit yazısı' },
  { key: 'selectedPill', label: 'Seçili etiketi' },
  { key: 'watermarkLabel', label: 'Rakam yanındaki yazı' },
  { key: 'total', label: 'Toplam satırı' },
  { key: 'vade', label: 'Vade farkı satırı' },
];

/** Ayarlar › Varsayılanlar › Taksit Planı Düzeni (akordeon) — yalnızca görünüm */
export function InstallmentLayoutSection({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const layout = normalizeInstallmentLayout(value);
  const isDefault = JSON.stringify(layout) === JSON.stringify(defaultInstallmentLayout());

  return (
    <section
      data-anim
      className="rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] shadow-[var(--panel-shadow)]"
    >
      <button
        type="button"
        data-km-jump
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left sm:px-6"
      >
        <span>
          <span className="block text-base font-bold tracking-tight text-[var(--panel-ink)]">
            Taksit Planı Düzeni
          </span>
          <span className="mt-0.5 block text-xs text-[var(--panel-muted)]">
            Kutu dizilimi ve kutu içi yazılar (Hızlı Ödeme, Ödeme Al, ödeme linki)
          </span>
        </span>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden
          className={`shrink-0 text-[var(--panel-muted)] transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open ? (
        <div className="space-y-6 border-t border-[var(--panel-line)] px-5 py-5 sm:px-6">
          <div>
            <p className="mb-2 text-sm font-semibold text-[var(--panel-ink)]">Kutu dizilimi</p>
            <div className="flex flex-wrap gap-2">
              {COLUMN_OPTIONS.map((opt) => {
                const active = layout.columns === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-km-jump
                    aria-pressed={active}
                    onClick={() => onChange({ ...layout, columns: opt.value })}
                    className={[
                      'rounded-xl border px-4 py-2 text-sm font-semibold transition',
                      active
                        ? 'border-[var(--color-brand-500)] bg-[var(--color-brand-600)] text-white'
                        : 'border-[var(--panel-line)] bg-[var(--panel-bg)] text-[var(--panel-ink)] hover:border-[var(--color-brand-500)]/40',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-[var(--panel-muted)]">
              Seçilen sayı satır başına kutu sayısıdır (örn. 12 taksit için 6&apos;lı = 6-6, 4&apos;lü = 4-4-4). Ekran dar
              kalırsa sayı kendiliğinden azalır. Otomatik, ekrana sığdığı kadar kutu dizer.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-sm font-semibold text-[var(--panel-ink)]">Kutuda gösterilecekler</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {SHOW_ITEMS.map((item) => (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--panel-line)] bg-[var(--panel-bg)] px-3 py-2 text-sm text-[var(--panel-ink)]"
                    >
                      <input
                        type="checkbox"
                        data-km-jump
                        checked={layout.show[item.key]}
                        onChange={(e) =>
                          onChange({ ...layout, show: { ...layout.show, [item.key]: e.target.checked } })
                        }
                        className="size-4 accent-[var(--color-brand-600)]"
                      />
                      {item.label}
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-[var(--panel-muted)]">
                  Taksit tutarı ve toplam her zaman görünür; yalnızca etiket yazıları değişir.
                </p>
              </div>

              <div>
                <p className="mb-2 text-sm font-semibold text-[var(--panel-ink)]">Yazılar</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {TEXT_ITEMS.map((item) => (
                    <TextInput
                      key={item.key}
                      label={item.label}
                      name={`inst-text-${item.key}`}
                      value={value.texts?.[item.key] ?? layout.texts[item.key]}
                      maxLength={INSTALLMENT_TEXT_MAX}
                      data-km-jump
                      onChange={(e) =>
                        onChange({
                          ...layout,
                          texts: { ...layout.texts, [item.key]: e.target.value.slice(0, INSTALLMENT_TEXT_MAX) },
                        })
                      }
                    />
                  ))}
                </div>
                <p className="mt-2 text-xs text-[var(--panel-muted)]">
                  Boş bırakılan yazı varsayılana döner. En fazla {INSTALLMENT_TEXT_MAX} karakter.
                </p>
              </div>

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

            <div>
              <p className="mb-2 text-sm font-semibold text-[var(--panel-ink)]">Örnek kutu</p>
              <InstallmentLayoutContext.Provider value={layout}>
                <div className="grid max-w-[640px] gap-3 sm:grid-cols-2">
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
              <p className="mt-2 text-xs text-[var(--panel-muted)]">
                Örnek değerlerle gösterilir. Kaydet&apos;e basınca tüm ödeme sayfalarına uygulanır.
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
