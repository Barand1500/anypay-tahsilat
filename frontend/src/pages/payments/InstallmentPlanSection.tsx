import { useMemo, type Ref } from 'react';
import { formatMoneyTr, type InstallmentRow } from './mockBanks';
import { InstallmentPlanCardBody } from './installmentDisplay';
import { useInstallmentLayout } from './installmentLayoutContext';

type Props = {
  rows: InstallmentRow[];
  selectedN: number | null;
  onSelect: (n: number) => void;
  /** Ana tutar (komisyon hariç hesap için) */
  baseAmount: number;
  commissionIncluded: boolean;
  loading?: boolean;
  ratesError?: boolean;
  /** API boş döndü — sentetik tek çekim vb. */
  emptyRatesHint?: string | null;
  emptyMessage?: string | null;
  /** null = kısıt yok; dizi = yalnızca bunlar (diğerleri hiç gösterilmez) */
  allowedInstallments?: number[] | null;
  validationError?: string;
  /** denser grid (public fullscreen) */
  density?: 'default' | 'dense';
  sectionRef?: Ref<HTMLElement>;
  className?: string;
};

/**
 * Ortak taksit planı — Public / Ödeme Al / Hızlı Ödeme.
 * İzin dışı taksitler listeden çıkarılır (soluk gösterilmez).
 */
export function InstallmentPlanSection({
  rows,
  selectedN,
  onSelect,
  baseAmount,
  commissionIncluded,
  loading = false,
  ratesError = false,
  emptyRatesHint = null,
  emptyMessage = null,
  allowedInstallments = null,
  validationError,
  density = 'default',
  sectionRef,
  className = '',
}: Props) {
  const layout = useInstallmentLayout();
  // Sabit sütun sayısı: kutular satırı doldurur; ekran dar kalırsa sayı kendiliğinden azalır
  const fixedCols = density !== 'dense' && layout.columns > 0 ? layout.columns : 0;
  const visibleRows = useMemo(() => {
    if (!allowedInstallments?.length) return rows;
    const allow = new Set(allowedInstallments);
    return rows.filter((r) => allow.has(r.n));
  }, [rows, allowedInstallments]);

  return (
    <section ref={sectionRef} data-anim className={className || undefined}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[var(--panel-ink)]">Taksit Planı</h2>
        <p className="text-xs text-[var(--panel-muted)]">Tutara göre hesaplandı.</p>
      </div>

      {/* Yenilenirken mevcut kartlar yerinde kalır (kutu kaybolup geri gelmesin); yalnızca hiç satır yoksa "yükleniyor" yazılır */}
      {loading && !visibleRows.length ? (
        <p className="mb-3 text-xs text-[var(--panel-muted)]">Taksitler yükleniyor…</p>
      ) : null}
      {!loading && ratesError ? (
        <p className="mb-3 text-xs text-rose-500">
          Taksit fiyatları şu anda alınamadı. Lütfen biraz sonra tekrar deneyin.
        </p>
      ) : null}
      {!loading && !ratesError && emptyRatesHint ? (
        <p className="mb-3 text-xs text-[var(--panel-muted)]">{emptyRatesHint}</p>
      ) : null}
      {!loading && !ratesError && !visibleRows.length && emptyMessage ? (
        <p className="mb-3 text-xs text-[var(--panel-muted)]">{emptyMessage}</p>
      ) : null}

      {!ratesError && visibleRows.length > 0 ? (
        <div
          aria-busy={loading}
          className={[
            'grid gap-3 transition-opacity duration-200',
            loading ? 'opacity-60' : 'opacity-100',
            density === 'dense'
              ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
              : fixedCols
                ? ''
                : 'grid-cols-[repeat(auto-fill,minmax(min(100%,280px),300px))] justify-start',
          ].join(' ')}
          style={
            fixedCols
              ? {
                  gridTemplateColumns: `repeat(auto-fill, minmax(max(176px, calc((100% - ${(fixedCols - 1) * 0.75}rem) / ${fixedCols})), 1fr))`,
                }
              : undefined
          }
        >
          {visibleRows.map((rate) => {
            const n = rate.n;
            const active = selectedN === n;
            return (
              <button
                key={n}
                type="button"
                data-km-jump
                aria-pressed={active}
                onClick={() => onSelect(n)}
                className={[
                  'relative overflow-visible rounded-xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-500)]',
                  density === 'dense' ? 'min-h-[148px] max-w-none' : 'min-h-[176px] max-w-none',
                  active
                    ? 'install-card-selected'
                    : 'border-[var(--panel-line)] bg-[var(--panel-elevated)] hover:-translate-y-0.5 hover:border-[var(--color-brand-500)]/50 hover:shadow-md',
                ].join(' ')}
              >
                <InstallmentPlanCardBody
                  rate={rate}
                  baseAmount={baseAmount}
                  commissionIncluded={commissionIncluded}
                  formatMoney={formatMoneyTr}
                  selected={active}
                />
              </button>
            );
          })}
          {validationError ? (
            <p className="col-span-full text-xs text-rose-500">{validationError}</p>
          ) : null}
        </div>
      ) : null}

      {!loading && !ratesError && !visibleRows.length && validationError ? (
        <p className="text-xs text-rose-500">{validationError}</p>
      ) : null}
    </section>
  );
}
