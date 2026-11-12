import gsap from 'gsap';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { CopyLine } from '../../components/ui/CopyLine';
import { DateField } from '../../components/ui/DateField';
import { ExportDropdown } from '../../components/ui/ExportDropdown';
import { FloatingSearchSelect } from '../../components/ui/FloatingSearchSelect';
import { ArchiveBoxOverlay, type ArchiveAnimPayload } from '../../components/ui/ArchiveBoxOverlay';
import { api } from '../../lib/api';
import { usePermission } from '../../permissions/PermissionContext';
import { useCustomersList } from '../customers/useCustomersList';
import { getDefaultFiltersOpen } from '../settings/defaultsStore';
import { DekontModal } from './DekontModal';
import { DeleteTransactionsMenu } from './DeleteTransactionsMenu';
import {
  formatMoneyTr, formatMoneyDisplay,
  formatTxDate,
  formatTxDateLong,
  isVoidWindowOpen,
  TX_STATUS_LABEL,
  type Transaction,
  type TxStatus,
} from './transactionTypes';
import { exportTransactionsCsv, exportTransactionsXlsx } from './transactionExports';
import { maskMoneyInput, parseTrMoney } from '../payments/mockBanks';

const PAGE_MIN = 5;
const PAGE_MAX = 50;

type ApiTx = Transaction;

type PanelUser = { id: number; name: string };
type BranchOpt = { id: number; name: string };
type BankOpt = { id: string; name: string; logo: string };

const STATUS_OPTIONS = (Object.keys(TX_STATUS_LABEL) as TxStatus[]).map((id) => ({
  value: id,
  label: TX_STATUS_LABEL[id],
}));

const ARCHIVE_OPTIONS = [
  { value: 'no', label: 'Hayır' },
  { value: 'yes', label: 'Evet' },
  { value: 'all', label: 'Tümü' },
];

function defaultFrom() {
  const d = new Date();
  d.setDate(d.getDate() - 90);
  return localYmd(d);
}

function defaultTo() {
  return localYmd(new Date());
}

function localYmd(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Hareketler — filtreler + liste + Dekont (DB).
 */
export default function TransactionsPage() {
  const { token } = useAuth();
  const { guard } = usePermission();
  const location = useLocation();
  const navigate = useNavigate();
  const { customers } = useCustomersList({ parentId: 'all' });
  const rootRef = useRef<HTMLDivElement>(null);

  const [rows, setRows] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [pageSizeText, setPageSizeText] = useState('10');
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState<string | null>(null);
  const [dekontTx, setDekontTx] = useState<Transaction | null>(null);
  const [reverseTx, setReverseTx] = useState<Transaction | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [archiveAnim, setArchiveAnim] = useState<ArchiveAnimPayload | null>(null);
  const archivePendingRef = useRef<{
    updated: Transaction;
    flash: string;
  } | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(() => getDefaultFiltersOpen('hareketler'));

  const [branch, setBranch] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(defaultTo);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [bankId, setBankId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>('paid');
  const [archive, setArchive] = useState<string | null>('no');

  const [userOptions, setUserOptions] = useState<{ value: string; label: string }[]>([]);
  const [branchOptions, setBranchOptions] = useState<{ value: string; label: string }[]>([]);
  const [bankOptions, setBankOptions] = useState<{ value: string; label: string }[]>([]);

  const customerOptions = useMemo(
    () => customers.map((c) => ({ value: c.id, label: c.title })),
    [customers],
  );

  const reload = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (branch) params.set('branchId', branch);
      if (userId) params.set('userId', userId);
      if (customerId) params.set('customerId', customerId);
      if (bankId) params.set('bankId', bankId);
      if (status) params.set('status', status);
      if (archive) params.set('archive', archive);
      if (dateFrom) params.set('from', dateFrom);
      if (dateTo) params.set('to', dateTo);
      const list = await api.get<ApiTx[]>(`/api/payments?${params.toString()}`, token);
      setRows(list);
    } catch (err) {
      setRows([]);
      setLoadError(err instanceof Error ? err.message : 'Hareketler yüklenemedi');
    } finally {
      setLoading(false);
    }
  }, [token, branch, userId, customerId, bankId, status, archive, dateFrom, dateTo]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!token) return;
    void (async () => {
      try {
        const [users, branches, banks] = await Promise.all([
          api.get<PanelUser[]>('/api/users', token),
          api.get<BranchOpt[]>('/api/users/branches', token),
          api.get<BankOpt[]>('/api/payments/banks', token),
        ]);
        setUserOptions(users.map((u) => ({ value: String(u.id), label: u.name })));
        setBranchOptions(branches.map((b) => ({ value: String(b.id), label: b.name })));
        setBankOptions(banks.map((b) => ({ value: b.id, label: b.name })));
      } catch {
        /* filtre opsiyonel */
      }
    })();
  }, [token]);

  useEffect(() => {
    const st = location.state as { flash?: string } | null;
    if (st?.flash) {
      setToast(st.flash);
      navigate('.', { replace: true, state: null });
      void reload();
      return;
    }
    const params = new URLSearchParams(location.search);
    const msg = params.get('msg');
    if (msg) {
      setToast(msg);
      navigate('/hareketler', { replace: true });
      void reload();
    }
  }, [location.state, location.search, navigate, reload]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr');
    if (!q) return rows;
    return rows.filter(
      (t) =>
        t.id.toLocaleLowerCase('tr').includes(q) ||
        t.customerTitle.toLocaleLowerCase('tr').includes(q) ||
        t.bankName.toLocaleLowerCase('tr').includes(q) ||
        t.dekont.cardHolderName.toLocaleLowerCase('tr').includes(q),
    );
  }, [rows, query]);
  const unfilteredTotal = rows.length;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const slice = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const fromIdx = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const toIdx = Math.min(safePage * pageSize, filtered.length);

  useEffect(() => {
    setPage(1);
  }, [query, pageSize, branch, userId, customerId, bankId, status, archive, dateFrom, dateTo]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    gsap.fromTo(
      el.querySelectorAll('[data-anim]'),
      { autoAlpha: 0, y: 10 },
      {
        autoAlpha: 1,
        y: 0,
        duration: 0.34,
        stagger: 0.04,
        ease: 'power3.out',
        clearProps: 'opacity,visibility,transform',
      },
    );
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.length > 60 ? 7000 : 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  function flash(msg: string) {
    setToast(msg);
  }

  function applyPageSize(raw: string) {
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) {
      setPageSizeText(String(pageSize));
      return;
    }
    const clamped = Math.min(PAGE_MAX, Math.max(PAGE_MIN, n));
    setPageSize(clamped);
    setPageSizeText(String(clamped));
  }

  function resetFilters() {
    setBranch(null);
    setUserId(null);
    setDateFrom(defaultFrom());
    setDateTo(defaultTo());
    setCustomerId(null);
    setBankId(null);
    setStatus('paid');
    setArchive('no');
    setQuery('');
  }

  function exportCsv() {
    exportTransactionsCsv(filtered);
  }

  function exportXlsx() {
    exportTransactionsXlsx(filtered);
  }

  function copyList() {
    const text = filtered
      .map(
        (t) =>
          `${t.id}\t${formatTxDate(t.at)}\t${TX_STATUS_LABEL[t.status]}\t${t.bankName}\t${t.customerTitle}\t${formatMoneyTr(t.amount - t.commission)}`,
      )
      .join('\n');
    void navigator.clipboard.writeText(text);
    flash('Liste panoya kopyalandı');
  }

  function askReverse(tx: Transaction) {
    if (!guard('m-hareketler', 'remove', 'Hareketler')) return;
    if (tx.status === 'cancelled' || tx.status === 'refunded') {
      flash(tx.status === 'cancelled' ? 'Bu hareket zaten iptal' : 'Bu hareket zaten iade');
      return;
    }
    if (tx.status !== 'paid') {
      flash('Yalnızca ödenmiş hareketler iptal/iade edilebilir');
      return;
    }
    setReverseTx(tx);
  }

  async function confirmReverse(amount: number) {
    if (!reverseTx || !token) return;
    if (!guard('m-hareketler', 'remove', 'Hareketler')) {
      setReverseTx(null);
      return;
    }
    setBusyId(reverseTx.dbId);
    try {
      const updated = await api.post<ApiTx>(
        `/api/payments/${reverseTx.dbId}/reverse`,
        { amount },
        token,
      );
      setRows((prev) => {
        const next = prev.map((r) => (r.dbId === updated.dbId ? updated : r));
        if (status === 'paid' && updated.status !== 'paid') {
          return next.filter((r) => r.dbId !== updated.dbId);
        }
        return next;
      });
      flash(
        updated.status === 'cancelled'
          ? `İptal bankaya iletildi, onaylandı — ${updated.id}. Karta yansıması bankaya göre 1-3 iş günü sürebilir.`
          : updated.status === 'paid'
            ? `Kısmi iade bankaya iletildi, onaylandı — ${updated.id} · ${formatMoneyDisplay(amount)}. Karta yansıması bankaya göre 1-7 iş günü sürebilir.`
            : `İade bankaya iletildi, onaylandı — ${updated.id}. Karta yansıması bankaya göre 1-7 iş günü sürebilir.`,
      );
    } catch (err) {
      flash(err instanceof Error ? err.message : 'İptal/iade yapılamadı');
    } finally {
      setBusyId(null);
      setReverseTx(null);
    }
  }

  async function onArchive(tx: Transaction) {
    if (!guard('m-hareketler', 'save', 'Hareketler') || !token || archiveAnim) return;
    const rowEl = document.querySelector(
      `[data-tx-id="${CSS.escape(String(tx.dbId))}"]`,
    ) as HTMLElement | null;
    const rect = rowEl?.getBoundingClientRect();
    const from = rect
      ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      : {
          left: window.innerWidth / 2 - 160,
          top: window.innerHeight * 0.35,
          width: 320,
          height: 64,
        };

    setBusyId(tx.dbId);
    try {
      const updated = await api.patch<ApiTx>(
        `/api/payments/${tx.dbId}/archive`,
        { archived: !tx.archived },
        token,
      );
      const flashMsg = updated.archived
        ? `Arşivlendi — ${updated.id}`
        : `Arşivden çıkarıldı — ${updated.id}`;
      archivePendingRef.current = { updated, flash: flashMsg };

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        applyArchiveResult(updated);
        flash(flashMsg);
        archivePendingRef.current = null;
        return;
      }

      if (rowEl) {
        gsap.set(rowEl, { autoAlpha: 0 });
      }

      setArchiveAnim({
        mode: updated.archived ? 'in' : 'out',
        id: updated.id,
        title: updated.customerTitle,
        amountLabel: `${formatMoneyDisplay(updated.amount + updated.commission)}`,
        from,
      });
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Arşiv güncellenemedi');
    } finally {
      setBusyId(null);
    }
  }

  function applyArchiveResult(updated: Transaction) {
    setRows((prev) => {
      const next = prev.map((r) => (r.dbId === updated.dbId ? updated : r));
      if (archive === 'no' && updated.archived) {
        return next.filter((r) => r.dbId !== updated.dbId);
      }
      if (archive === 'yes' && !updated.archived) {
        return next.filter((r) => r.dbId !== updated.dbId);
      }
      return next;
    });
    // Filtre satırı listede bırakıyorsa görünürlüğü geri ver
    window.requestAnimationFrame(() => {
      const el = document.querySelector(
        `[data-tx-id="${CSS.escape(String(updated.dbId))}"]`,
      ) as HTMLElement | null;
      if (el) gsap.set(el, { clearProps: 'opacity,visibility' });
    });
  }

  function onArchiveAnimDone() {
    const pending = archivePendingRef.current;
    setArchiveAnim(null);
    if (!pending) return;
    applyArchiveResult(pending.updated);
    flash(pending.flash);
    archivePendingRef.current = null;
  }

  function openDekont(tx: Transaction) {
    if (!guard('m-hareketler', 'view', 'Hareketler')) return;
    setDekontTx(tx);
  }

  const filtersActive =
    !!branch ||
    !!userId ||
    !!customerId ||
    !!bankId ||
    status !== 'paid' ||
    archive !== 'no' ||
    !!query.trim();

  return (
    <div ref={rootRef} className="w-full space-y-4 pb-8">
      {loadError ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700">
          {loadError}
        </div>
      ) : null}

      <div data-anim>
        <nav className="mb-1 text-sm text-[var(--panel-ink)]/65">
          <Link to="/" className="font-medium hover:text-[var(--color-brand-600)]">
            Anasayfa
          </Link>
          <span className="mx-1.5 opacity-50">›</span>
          <span className="font-semibold text-[var(--panel-ink)]">Hareketler</span>
        </nav>
      </div>

      <section
        data-anim
        className="rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] shadow-[var(--panel-shadow)] [--input-notch:var(--panel-elevated)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className="flex items-center gap-2 text-[var(--panel-ink)] transition hover:text-[var(--color-brand-600)]"
            aria-expanded={filtersOpen}
          >
            <FilterIcon />
            <h2 className="text-base font-bold">Filtreler</h2>
            <span
              className={[
                'ml-0.5 text-[var(--panel-muted)] transition',
                filtersOpen ? 'rotate-180' : '',
              ].join(' ')}
            >
              <ChevronSm />
            </span>
          </button>
          <button
            type="button"
            data-km-jump
            onClick={resetFilters}
            disabled={!filtersActive}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ResetIcon />
            Sıfırla
          </button>
        </div>

        {filtersOpen ? (
          <div className="border-t border-[var(--panel-line)] px-4 pb-4 pt-3 sm:px-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <FloatingSearchSelect
                label="Şube/Departman Seçin"
                options={branchOptions}
                value={branch}
                onChange={setBranch}
                placeholder="Şube seçiniz."
                kmJump
              />
              <FloatingSearchSelect
                label="Kullanıcı Seçin"
                options={userOptions}
                value={userId}
                onChange={setUserId}
                placeholder="Kullanıcı seçiniz."
                kmJump
              />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <DateField
                label="Başlangıç Tarihi"
                value={dateFrom}
                onChange={setDateFrom}
                kmJump
              />
              <DateField
                label="Bitiş Tarihi"
                value={dateTo}
                onChange={setDateTo}
                kmJump
              />
              <FloatingSearchSelect
                label="Müşteri"
                options={customerOptions}
                value={customerId}
                onChange={setCustomerId}
                placeholder="Müşteri seçiniz."
                kmJump
              />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <FloatingSearchSelect
                label="Banka"
                options={bankOptions}
                value={bankId}
                onChange={setBankId}
                placeholder="Banka seçiniz."
                kmJump
              />
              <FloatingSearchSelect
                label="Durum"
                options={STATUS_OPTIONS}
                value={status}
                onChange={setStatus}
                placeholder="Durum seçiniz."
                kmJump
              />
              <FloatingSearchSelect
                label="Arşiv"
                options={ARCHIVE_OPTIONS}
                value={archive}
                onChange={setArchive}
                placeholder="Seçiniz."
                kmJump
              />
            </div>
          </div>
        ) : null}
      </section>

      <section
        data-anim
        className="overflow-hidden rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] shadow-[var(--panel-shadow)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--panel-line)] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-4">
            <h2 className="text-lg font-bold text-[var(--panel-ink)]">Hareketler</h2>
            <label className="flex items-center gap-2 text-sm text-[var(--panel-muted)]">
              <input
                type="text"
                inputMode="numeric"
                data-km-jump
                value={pageSizeText}
                onChange={(e) => setPageSizeText(e.target.value.replace(/\D/g, '').slice(0, 2))}
                onBlur={() => applyPageSize(pageSizeText)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="w-11 border-0 border-b-2 border-[var(--panel-line)] bg-transparent px-0.5 py-0.5 text-center text-sm font-semibold tabular-nums text-[var(--panel-ink)] outline-none focus:border-[var(--color-brand-500)]"
              />
              veri göster
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--panel-muted)]">
                <SearchIcon />
              </span>
              <input
                data-km-jump
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ara…"
                className="w-44 rounded-xl border border-[var(--panel-line)] bg-[var(--panel-surface)] py-2 pl-9 pr-3 text-sm text-[var(--panel-ink)] outline-none focus:border-[var(--color-brand-500)] sm:w-56"
              />
            </div>
            <ExportDropdown onCsv={exportCsv} onExcel={exportXlsx} onCopy={copyList} />
            <DeleteTransactionsMenu
              token={token}
              onDeleted={(message) => {
                flash(message);
                void reload();
              }}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[1320px]">
            <div className="grid grid-cols-[minmax(170px,1.3fr)_minmax(130px,1fr)_minmax(150px,1.2fr)_minmax(150px,1.2fr)_minmax(80px,0.6fr)_minmax(100px,0.9fr)_minmax(100px,0.8fr)_minmax(110px,0.9fr)_120px] gap-3 border-b border-[var(--panel-line)] bg-[var(--panel-surface)]/40 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wide text-[var(--panel-ink)]/50">
              <span>Tarih</span>
              <span>İşlem numarası</span>
              <span>Müşteri adı</span>
              <span>Banka</span>
              <span>Taksit</span>
              <span className="text-right">Tutar</span>
              <span className="text-right">Komisyon</span>
              <span className="text-right">Kalan toplam</span>
              <span className="text-right">İşlem</span>
            </div>

            {slice.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-[var(--panel-muted)]">
                {loading ? 'Hareketler yükleniyor…' : 'Kayıt bulunamadı.'}
              </p>
            ) : (
              slice.map((tx) => (
                <div
                  key={tx.dbId}
                  data-tx-id={tx.dbId}
                  onDoubleClick={(event) => {
                    if ((event.target as HTMLElement).closest('button, input, a')) return;
                    navigate(`/hareketler/${tx.dbId}`);
                  }}
                  title="Detayı açmak için çift tıklayın"
                  className="grid cursor-pointer grid-cols-[minmax(170px,1.3fr)_minmax(130px,1fr)_minmax(150px,1.2fr)_minmax(150px,1.2fr)_minmax(80px,0.6fr)_minmax(100px,0.9fr)_minmax(100px,0.8fr)_minmax(110px,0.9fr)_120px] gap-3 border-b border-[var(--panel-line)] px-5 py-3.5 transition hover:bg-[var(--panel-hover)]/50"
                >
                  <div className="min-w-0">
                    <CopyLine
                      value={formatTxDateLong(tx.at)}
                      onCopied={flash}
                      className="text-[13px] font-medium tabular-nums text-[var(--panel-ink)]"
                    />
                    {tx.status !== 'paid' ? <StatusBadge status={tx.status} /> : null}
                    {tx.status === 'paid' && (tx.refundedAmount ?? 0) > 0 ? (
                      <span className="mt-0.5 inline-flex rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-400">
                        KISMİ İADE · {formatMoneyDisplay(tx.refundedAmount ?? 0)}
                      </span>
                    ) : null}
                  </div>

                  <div className="min-w-0">
                    <CopyLine
                      value={tx.id}
                      onCopied={flash}
                      className="font-mono text-[13px] font-semibold tabular-nums text-[var(--panel-ink)]"
                    />
                  </div>

                  <div className="min-w-0">
                    <CopyLine
                      value={tx.customerTitle}
                      onCopied={flash}
                      className="text-sm font-medium leading-snug text-[var(--panel-ink)]"
                    />
                  </div>

                  <div className="min-w-0">
                    <CopyLine
                      value={tx.bankName}
                      onCopied={flash}
                      className="text-[13px] font-semibold text-[var(--color-brand-600)]"
                    />
                  </div>

                  <div className="min-w-0 text-[13px] font-medium tabular-nums text-sky-600/90 dark:text-sky-400">
                    {tx.installments} Taksit
                  </div>

                  <div className="min-w-0 text-[13px] tabular-nums">
                    <CopyLine
                      value={`${formatMoneyDisplay(tx.amount)}`}
                      raw={formatMoneyTr(tx.amount)}
                      align="right"
                      onCopied={flash}
                      className="text-[var(--panel-ink)]"
                    />
                  </div>

                  <div className="min-w-0 text-[13px] tabular-nums text-[var(--panel-muted)]">
                    <CopyLine
                      value={`${formatMoneyDisplay(tx.commission)}`}
                      raw={formatMoneyTr(tx.commission)}
                      align="right"
                      onCopied={flash}
                    />
                  </div>

                  <div className="min-w-0 text-[13px] font-bold tabular-nums">
                    <CopyLine
                      value={`${formatMoneyDisplay(tx.amount - tx.commission)}`}
                      raw={formatMoneyTr(tx.amount - tx.commission)}
                      align="right"
                      onCopied={flash}
                      className="text-[var(--panel-ink)]"
                    />
                  </div>

                  <div className="flex items-start justify-end gap-1.5">
                    {tx.status === 'paid' ? (
                      isVoidWindowOpen(tx.at) && !(tx.refundedAmount && tx.refundedAmount > 0) ? (
                        <IconBtn
                          title="İptal Et"
                          bg="bg-rose-100 dark:bg-rose-500/20"
                          fg="text-rose-600 dark:text-rose-400"
                          onClick={() => askReverse(tx)}
                        >
                          <CancelIcon />
                        </IconBtn>
                      ) : (
                        <IconBtn
                          title="İade Et"
                          bg="bg-amber-100 dark:bg-amber-500/20"
                          fg="text-amber-800 dark:text-amber-400"
                          onClick={() => askReverse(tx)}
                        >
                          <RefundIcon />
                        </IconBtn>
                      )
                    ) : null}
                    <IconBtn
                      title="Dekont"
                      bg="bg-orange-100 dark:bg-orange-500/20"
                      fg="text-orange-700 dark:text-orange-400"
                      onClick={() => openDekont(tx)}
                    >
                      <ReceiptIcon />
                    </IconBtn>
                    <IconBtn
                      title={tx.archived ? 'Arşivden çıkar' : 'Arşivle'}
                      bg="bg-sky-100 dark:bg-sky-500/20"
                      fg="text-sky-600 dark:text-sky-400"
                      onClick={() => {
                        void onArchive(tx);
                      }}
                    >
                      <ArchiveIcon />
                    </IconBtn>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm text-[var(--panel-muted)]">
          <p>
            {fromIdx} ile {toIdx} arasında veri gösteriliyor. Toplam:{' '}
            <strong className="text-[var(--panel-ink)]">{filtered.length}</strong> (Filtrelenmemiş
            toplam: {unfilteredTotal})
          </p>
          <div className="flex items-center gap-1">
            <PagerBtn disabled={safePage <= 1} onClick={() => setPage(1)}>
              İlk
            </PagerBtn>
            <PagerBtn disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Geri
            </PagerBtn>
            <span className="rounded-lg bg-[var(--color-brand-600)] px-2.5 py-1 text-xs font-bold text-white">
              {safePage}
            </span>
            <PagerBtn
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              İleri
            </PagerBtn>
            <PagerBtn disabled={safePage >= totalPages} onClick={() => setPage(totalPages)}>
              Son
            </PagerBtn>
          </div>
        </div>
      </section>

      {dekontTx ? <DekontModal tx={dekontTx} onClose={() => setDekontTx(null)} /> : null}
      <ArchiveBoxOverlay payload={archiveAnim} onDone={onArchiveAnimDone} />
      {reverseTx ? (
        <ReverseTxModal
          id={reverseTx.id}
          title={reverseTx.customerTitle}
          total={reverseTx.amount}
          refunded={reverseTx.refundedAmount ?? 0}
          voidWindow={isVoidWindowOpen(reverseTx.at)}
          busy={busyId === reverseTx.dbId}
          onCancel={() => {
            if (busyId == null) setReverseTx(null);
          }}
          onConfirm={(amount) => {
            void confirmReverse(amount);
          }}
        />
      ) : null}

      {toast ? (
        <div className="fixed bottom-6 left-1/2 z-[10050] -translate-x-1/2 rounded-xl bg-[var(--panel-ink)] px-4 py-2.5 text-sm font-medium text-[var(--panel-elevated)] shadow-lg">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function ReverseTxModal({
  id,
  title,
  total,
  refunded,
  voidWindow,
  busy,
  onCancel,
  onConfirm,
}: {
  id: string;
  title: string;
  /** Müşteriden çekilen tutar */
  total: number;
  /** Daha önce iade edilen */
  refunded: number;
  /** Aynı gün (iptal penceresi açık) */
  voidWindow: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (amount: number) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const remaining = Math.max(0, Math.round((total - refunded) * 100) / 100);
  const [amountText, setAmountText] = useState(() => formatMoneyTr(remaining));
  const amount = parseTrMoney(amountText);
  const overMax = amount > remaining + 0.004;
  const invalid = !(amount > 0) || overMax;
  // Aynı gün + tüm tutar + daha önce iade yok → iptal; aksi halde iade
  const asVoid = voidWindow && refunded === 0 && Math.abs(amount - total) < 0.005;
  const partial = !invalid && amount < remaining - 0.004;

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    gsap.fromTo(
      el,
      { autoAlpha: 0, y: 12, scale: 0.95 },
      { autoAlpha: 1, y: 0, scale: 1, duration: 0.28, ease: 'power3.out' },
    );
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onCancel();
      }
    }
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onCancel, busy]);

  return createPortal(
    <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[3px]" aria-hidden />
      <div
        ref={panelRef}
        role="alertdialog"
        className="relative z-10 w-full max-w-sm rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] p-5 shadow-xl"
      >
        <button
          type="button"
          aria-label="Kapat"
          disabled={busy}
          onClick={onCancel}
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--panel-muted)] transition hover:bg-[var(--panel-hover)] hover:text-[var(--panel-ink)] disabled:opacity-40"
        >
          <XSm />
        </button>
        <div
          className={[
            'mb-3 flex justify-center',
            asVoid ? 'text-rose-500' : 'text-amber-600',
          ].join(' ')}
        >
          {asVoid ? <CancelIcon large /> : <RefundIcon large />}
        </div>
        <h2 className="text-center text-lg font-bold text-[var(--panel-ink)]">
          {asVoid ? 'Hareketi iptal et?' : partial ? 'Kısmi iade yap?' : 'Hareketi iade et?'}
        </h2>
        <p className="mt-2 text-center text-sm text-[var(--panel-muted)]">
          <span className="font-semibold text-[var(--panel-ink)]">{id}</span>
          <br />
          {title}
        </p>

        <div className="mt-4 rounded-xl border border-[var(--panel-line)] bg-[var(--panel-surface)]/60 p-3 text-[12px]">
          <div className="flex items-center justify-between text-[var(--panel-muted)]">
            <span>Ödenen tutar</span>
            <span className="font-semibold tabular-nums text-[var(--panel-ink)]">{formatMoneyDisplay(total)}</span>
          </div>
          {refunded > 0 ? (
            <div className="mt-1 flex items-center justify-between text-[var(--panel-muted)]">
              <span>Daha önce iade edilen</span>
              <span className="font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                {formatMoneyDisplay(refunded)}
              </span>
            </div>
          ) : null}
          <div className="mt-1 flex items-center justify-between text-[var(--panel-muted)]">
            <span>İade edilebilir en çok</span>
            <span className="font-semibold tabular-nums text-[var(--panel-ink)]">{formatMoneyDisplay(remaining)}</span>
          </div>
        </div>

        <label className="mt-4 block text-[12px] font-semibold text-[var(--panel-ink)]" htmlFor="reverse-amount">
          {asVoid ? 'İptal edilecek tutar' : 'İade edilecek tutar'}
        </label>
        <div className="mt-1.5 flex items-stretch gap-2">
          <div
            className={[
              'flex min-w-0 flex-1 items-center rounded-xl border bg-[var(--panel-bg)] px-3 transition',
              invalid ? 'border-rose-400' : 'border-[var(--panel-line)] focus-within:border-[var(--color-brand-500)]',
            ].join(' ')}
          >
            <input
              id="reverse-amount"
              autoFocus
              disabled={busy}
              inputMode="decimal"
              autoComplete="off"
              value={amountText}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setAmountText(maskMoneyInput(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !invalid && !busy) onConfirm(amount);
              }}
              className="w-full min-w-0 bg-transparent py-2.5 text-right text-lg font-bold tabular-nums text-[var(--panel-ink)] outline-none"
            />
            <span className="ml-2 text-sm font-semibold text-[var(--panel-muted)]">₺</span>
          </div>
          <button
            type="button"
            disabled={busy || Math.abs(amount - remaining) < 0.005}
            onClick={() => setAmountText(formatMoneyTr(remaining))}
            className="shrink-0 rounded-xl border border-[var(--panel-line)] px-3 text-xs font-semibold text-[var(--panel-ink)] transition hover:bg-[var(--panel-hover)] disabled:opacity-40"
          >
            Tamamı
          </button>
        </div>
        <p
          className={[
            'mt-1.5 min-h-[1.1rem] text-[11px]',
            invalid ? 'text-rose-500' : 'text-[var(--panel-muted)]',
          ].join(' ')}
        >
          {overMax
            ? `En fazla ${formatMoneyDisplay(remaining)} iade edilebilir.`
            : !(amount > 0)
              ? 'İade tutarını girin.'
              : partial
                ? `İadeden sonra iade edilebilir ${formatMoneyDisplay(Math.round((remaining - amount) * 100) / 100)} kalır; hareket "Ödendi" olarak kalır.`
                : ''}
        </p>

        <p className="mt-2 text-center text-[12px] leading-snug text-[var(--panel-muted)]">
          {asVoid
            ? 'Aynı gün (gün sonu öncesi) işlemler iptal edilir. Banka iptali anında onaylar; tutarın kartın limitine dönmesi kart bankasına göre birkaç saatten 1-3 iş gününe kadar sürebilir.'
            : voidWindow && refunded === 0
              ? 'Tutarın tamamı girilirse işlem iptal edilir; daha azı girilirse kısmi iade yapılır. Karta yansıması kart bankasına göre genellikle 1-7 iş günü sürer.'
              : 'Banka isteği anında kabul eder; tutarın karta yansıması kart bankasına göre genellikle 1-7 iş günü sürer.'}
        </p>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="flex-1 rounded-xl border border-[var(--panel-line)] py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            Vazgeç
          </button>
          <button
            type="button"
            disabled={busy || invalid}
            onClick={() => onConfirm(amount)}
            className={[
              'flex-1 rounded-xl py-2.5 text-sm font-semibold text-white disabled:opacity-50',
              asVoid ? 'bg-rose-600' : 'bg-amber-600',
            ].join(' ')}
          >
            {busy ? 'İşleniyor…' : asVoid ? 'İptal Et' : partial ? 'Kısmi İade Et' : 'İade Et'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function StatusBadge({ status }: { status: TxStatus }) {
  const map: Record<TxStatus, string> = {
    paid: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
    cancelled: 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
    refunded: 'bg-amber-500/15 text-amber-800 dark:text-amber-400',
    pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
    failed: 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300',
  };
  return (
    <span
      className={[
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold',
        map[status],
      ].join(' ')}
    >
      {status === 'paid' ? <CheckMini /> : null}
      {TX_STATUS_LABEL[status].toLocaleUpperCase('tr')}
    </span>
  );
}

function IconBtn({
  title,
  bg,
  fg,
  onClick,
  children,
}: {
  title: string;
  bg: string;
  fg: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={[
        'flex h-9 w-9 items-center justify-center rounded-full shadow-sm ring-1 ring-black/5 transition hover:scale-110 hover:shadow-md active:scale-95 dark:ring-white/10',
        bg,
        fg,
      ].join(' ')}
    >
      {children}
    </button>
  );
}

function PagerBtn({
  children,
  disabled,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-lg border border-[var(--panel-line)] px-2.5 py-1 text-xs font-semibold text-[var(--panel-ink)] transition hover:bg-[var(--panel-hover)] disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function FilterIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="text-[var(--color-brand-600)]" aria-hidden>
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8" />
      <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ChevronSm() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 12a8 8 0 0113.7-5.6M20 12a8 8 0 01-13.7 5.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M18 4v4h-4M6 20v-4h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function CancelIcon({ large }: { large?: boolean }) {
  const s = large ? 36 : 16;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M7 7l10 10M17 7L7 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function RefundIcon({ large }: { large?: boolean }) {
  const s = large ? 36 : 16;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect
        x="2"
        y="7"
        width="14"
        height="10"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="9" cy="12" r="2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M22 12H16.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M18.5 9l-3 3 3 3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ReceiptIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M7 3h8l4 4v14H7V3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M15 3v4h4M9 11h6M9 15h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function ArchiveIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 8h16v11a1 1 0 01-1 1H5a1 1 0 01-1-1V8z" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3 5h18v3H3V5z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M10 12h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function CheckMini() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function XSm() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
