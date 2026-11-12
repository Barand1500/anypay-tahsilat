import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { usePermission } from '../../permissions/PermissionContext';
import { useTheme } from '../../theme/ThemeProvider';
import { dismissLogoutPortal, playLogoutPortal } from './logoutPortal';
import { NavIcon } from './NavIcon';
import { EXTRA_QUICK_ITEMS, NAV_ITEMS } from './navItems';

type Entry = { to: string; label: string; icon: string };

/**
 * Telefon gezintisi (<768px): altta yüzen dock + "Başlat menüsü".
 * Başlat menüsü: yay (kavis) üzerinde yuvarlak kategori düğmeleri + seçili kategorinin sayfaları (karolar).
 * Masaüstü ve tablette hiç render edilmez (AppShell md:hidden).
 */

const DOCK: { to: string; label: string; icon: string; end?: boolean }[] = [
  { to: '/', label: 'Özet', icon: 'home', end: true },
  { to: '/hareketler', label: 'Hareketler', icon: 'pulse' },
  { to: '/odeme-istekleri', label: 'İstekler', icon: 'pay' },
];

type Category = {
  id: string;
  label: string;
  icon: string;
  main: string;
  hint: string;
  /** Alt sayfaları bu yol ile başlayan öğeler */
  prefix?: string;
  /** İzin kontrolü yapılmaz (Hızlı Ödeme) */
  open?: boolean;
};

const CATEGORIES: Category[] = [
  { id: 'ozet', label: 'Özet', icon: 'home', main: '/', hint: 'Günün özeti' },
  { id: 'musteriler', label: 'Müşteriler', icon: 'briefcase', main: '/musteriler', hint: 'Cari ve müşteri kayıtları' },
  { id: 'hareketler', label: 'Hareketler', icon: 'pulse', main: '/hareketler', hint: 'Ödeme hareketleri' },
  { id: 'istekler', label: 'İstekler', icon: 'pay', main: '/odeme-istekleri', hint: 'Ödeme istekleri ve linkler' },
  { id: 'hizli', label: 'Hızlı Ödeme', icon: 'bolt', main: '/hizli-odeme', hint: 'Kart ile hemen tahsilat', open: true },
  { id: 'raporlar', label: 'Raporlar', icon: 'chart', main: '/raporlar', prefix: '/raporlar/', hint: 'Tahsilat ve istatistikler' },
  { id: 'tanimlamalar', label: 'Tanımlamalar', icon: 'sliders', main: '/tanimlamalar', prefix: '/tanimlamalar/', hint: 'Banka, POS ve kart' },
  { id: 'ayarlar', label: 'Ayarlar', icon: 'gear', main: '/ayarlar', prefix: '/ayarlar/', hint: 'Panel ve ödeme sayfası' },
];

const SEARCH_ID = 'ara';

function trLower(s: string) {
  return s.toLocaleLowerCase('tr');
}

export function MobileNav() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const { canViewNavItem, permPagesReady, rolesLoading } = usePermission();
  const ready = permPagesReady && !rolesLoading;
  const touchY = useRef<number | null>(null);

  // sayfa değişince menü kapansın
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // menü açıkken arka plan kaymasın
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const dock = ready ? DOCK.filter((d) => canViewNavItem(d.to)) : [];

  // Dock üzerinde yukarı kaydır → menüyü aç
  function onTouchStart(e: React.TouchEvent) {
    touchY.current = e.touches[0]?.clientY ?? null;
  }
  function onTouchMove(e: React.TouchEvent) {
    if (touchY.current == null) return;
    const dy = (e.touches[0]?.clientY ?? 0) - touchY.current;
    if (dy < -28) {
      touchY.current = null;
      setOpen(true);
    }
  }

  return (
    <>
      <nav
        aria-label="Ana gezinti"
        className="fixed inset-x-3 z-[60] md:hidden"
        style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <div
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          className="relative grid grid-cols-5 items-end rounded-[28px] border border-[var(--panel-line)] bg-[color-mix(in_srgb,var(--panel-elevated)_86%,transparent)] px-1.5 pb-1.5 pt-1.5 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.35)] backdrop-blur-xl"
        >
          {dock.slice(0, 2).map((d) => (
            <DockTab key={d.to} {...d} />
          ))}
          {dock.length < 2 ? Array.from({ length: 2 - dock.length }).map((_, i) => <span key={`s${i}`} />) : null}

          {/* Orta: Hızlı Ödeme */}
          <div className="flex justify-center">
            <NavLink
              to="/hizli-odeme"
              aria-label="Hızlı Ödeme"
              className={({ isActive }) =>
                [
                  'relative -mt-7 flex h-[58px] w-[58px] items-center justify-center rounded-full text-white transition active:scale-90',
                  'bg-[linear-gradient(145deg,var(--color-brand-500),var(--color-brand-700))]',
                  'shadow-[0_10px_24px_-6px_color-mix(in_srgb,var(--color-brand-600)_70%,transparent)]',
                  'ring-[5px] ring-[var(--panel-bg)]',
                  isActive ? 'scale-105' : '',
                ].join(' ')
              }
            >
              <BoltIcon />
            </NavLink>
          </div>

          {dock.slice(2, 3).map((d) => (
            <DockTab key={d.to} {...d} />
          ))}
          {dock.length < 3 ? <span /> : null}

          <button
            type="button"
            aria-label="Menü"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className={[
              'relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[10px] font-semibold transition active:scale-95',
              open ? 'text-[var(--color-brand-600)]' : 'text-[var(--panel-muted)]',
            ].join(' ')}
          >
            <span
              className={[
                'flex h-8 w-11 items-center justify-center rounded-full transition',
                open ? 'bg-[color-mix(in_srgb,var(--color-brand-500)_16%,transparent)]' : '',
              ].join(' ')}
            >
              <GridIcon />
            </span>
            Menü
          </button>
        </div>
      </nav>

      <StartMenu open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function DockTab({ to, label, icon, end }: { to: string; label: string; icon: string; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        [
          'relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[10px] font-semibold transition active:scale-95',
          isActive ? 'text-[var(--color-brand-600)]' : 'text-[var(--panel-muted)]',
        ].join(' ')
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={[
              'flex h-8 w-11 items-center justify-center rounded-full transition',
              isActive ? 'bg-[color-mix(in_srgb,var(--color-brand-500)_16%,transparent)]' : '',
            ].join(' ')}
          >
            <NavIcon name={icon} size={22} />
          </span>
          {label}
        </>
      )}
    </NavLink>
  );
}

const ARC_H = 250; // yay alanı yüksekliği
const BIG = 72; // ortadaki büyük daire
const ITEM = 46; // yay üzerindeki daire

function StartMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { canViewNavItem, permPagesReady, rolesLoading } = usePermission();
  const ready = permPagesReady && !rolesLoading;

  const [mounted, setMounted] = useState(false);
  const [entered, setEntered] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('ozet');
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 390 : window.innerWidth));
  const startY = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);

  // açılış / kapanış animasyonu
  useEffect(() => {
    if (open) {
      setMounted(true);
      setWidth(window.innerWidth);
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
      return () => cancelAnimationFrame(raf);
    }
    setEntered(false);
    setQuery('');
    setDrag(0);
    const t = window.setTimeout(() => setMounted(false), 360);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const cats = useMemo(
    () => (ready ? CATEGORIES.filter((c) => c.open || canViewNavItem(c.main)) : []),
    [ready, canViewNavItem],
  );

  // açılırken mevcut sayfanın kategorisini seç
  useEffect(() => {
    if (!open) return;
    const p = location.pathname;
    const hit =
      cats.find((c) => c.prefix && (p === c.main || p.startsWith(c.prefix))) ||
      cats.find((c) => c.main !== '/' && (p === c.main || p.startsWith(`${c.main}/`))) ||
      cats.find((c) => c.main === '/' && p === '/');
    setSelected(hit?.id ?? cats[0]?.id ?? 'ozet');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cats.length]);

  const extras = useMemo(
    () => (ready ? EXTRA_QUICK_ITEMS.filter((i) => canViewNavItem(i.to)) : []),
    [ready, canViewNavItem],
  );
  const allItems = useMemo<Entry[]>(
    () => [
      ...(ready ? NAV_ITEMS.filter((i) => canViewNavItem(i.to)) : []),
      { to: '/hizli-odeme', label: 'Hızlı Ödeme', icon: 'bolt' } as Entry,
      ...extras,
    ],
    [ready, canViewNavItem, extras],
  );

  const current = cats.find((c) => c.id === selected) ?? cats[0];
  const tiles: Entry[] = useMemo(() => {
    if (!current) return [];
    const subs = current.prefix ? extras.filter((i) => i.to.startsWith(current.prefix!)) : [];
    // alt sayfası olan kategorilerde ana sayfa karosu da başta
    const mainItem: Entry =
      allItems.find((i) => i.to === current.main) ?? { to: current.main, label: current.label, icon: current.icon };
    return current.prefix ? [mainItem, ...subs.filter((s) => s.to !== current.main)] : [mainItem];
  }, [current, extras, allItems]);

  const q = trLower(query.trim());
  const results = useMemo(() => (q ? allItems.filter((i) => trLower(i.label).includes(q)).slice(0, 40) : []), [q, allItems]);

  const name = user?.adsoyad || user?.email || 'Kullanıcı';

  function go(to: string) {
    navigate(to);
    onClose();
  }

  function pickCategory(id: string) {
    if (id === SEARCH_ID) {
      setSelected(SEARCH_ID);
      window.setTimeout(() => searchRef.current?.focus(), 60);
      return;
    }
    setQuery('');
    setSelected(id);
  }

  async function doLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await playLogoutPortal();
      await logout();
      navigate('/login', { replace: true });
      window.setTimeout(() => dismissLogoutPortal(), 80);
    } catch {
      dismissLogoutPortal();
      setLoggingOut(false);
    }
  }

  function onPointerDown(e: React.PointerEvent) {
    startY.current = e.clientY;
    setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!dragging) return;
    setDrag(Math.max(0, e.clientY - startY.current));
  }
  function onPointerUp() {
    setDragging(false);
    if (drag > 120) onClose();
    setDrag(0);
  }

  if (!mounted) return null;

  // yay geometrisi
  const arcItems = [...cats.map((c) => ({ id: c.id, label: c.label, icon: c.icon })), { id: SEARCH_ID, label: 'Ara', icon: 'search' }];
  const n = arcItems.length;
  const cx = width / 2;
  const cy = ARC_H - 58;
  const R = Math.max(96, Math.min(150, width / 2 - 34));
  const isActivePath = (to: string) =>
    to === '/' ? location.pathname === '/' : location.pathname === to || location.pathname.startsWith(`${to}/`);

  return createPortal(
    <div className="fixed inset-0 z-[10040] md:hidden" role="dialog" aria-modal="true" aria-label="Başlat menüsü">
      <button
        type="button"
        aria-label="Menüyü kapat"
        onClick={onClose}
        className={[
          'absolute inset-0 bg-black/50 backdrop-blur-[3px] transition-opacity duration-300',
          entered ? 'opacity-100' : 'opacity-0',
        ].join(' ')}
      />

      <div
        className="absolute inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-[32px] border-t border-[var(--panel-line)] bg-[var(--panel-bg)] shadow-[0_-24px_60px_-20px_rgba(0,0,0,0.5)]"
        style={{
          top: 'max(3.5rem, calc(env(safe-area-inset-top) + 2.75rem))',
          transform: entered ? `translateY(${drag}px)` : 'translateY(106%)',
          transition: dragging ? 'none' : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* tutamaç + arama satırı */}
        <div
          className="shrink-0 cursor-grab touch-none px-4 pt-3"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="flex justify-center pb-3">
            <span className="h-1.5 w-11 rounded-full bg-[var(--panel-line)]" />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 px-4 pb-3">
          <div className="relative min-w-0 flex-1">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--panel-muted)]">
              <SearchIcon />
            </span>
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Sayfa veya bölüm ara…"
              inputMode="search"
              enterKeyHint="search"
              className="h-12 w-full rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] pl-11 pr-3 text-base text-[var(--panel-ink)] outline-none focus:border-[var(--color-brand-500)]"
            />
          </div>
          {ready && canViewNavItem('/ayarlar') ? (
            <button
              type="button"
              aria-label="Ayarlar"
              onClick={() => go('/ayarlar')}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] text-[var(--panel-ink)] active:scale-95"
            >
              <NavIcon name="gear" size={20} />
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Kapat"
            onClick={onClose}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] text-[var(--panel-ink)] active:scale-95"
          >
            <CloseIcon />
          </button>
        </div>

        {/* içerik: seçili kategorinin sayfaları */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-[var(--panel-line)] px-4 pb-4 pt-4">
          {q ? (
            <div className="space-y-1.5">
              {results.length === 0 ? (
                <p className="py-10 text-center text-sm text-[var(--panel-muted)]">“{query}” için sonuç yok.</p>
              ) : (
                results.map((it) => (
                  <button
                    key={it.to}
                    type="button"
                    onClick={() => go(it.to)}
                    className="flex w-full items-center gap-3 rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] px-3.5 py-3 text-left active:scale-[0.99]"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--panel-surface)] text-[var(--panel-ink)]">
                      {it.icon === 'bolt' ? <BoltIcon small /> : <NavIcon name={it.icon} size={18} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--panel-ink)]">{it.label}</span>
                  </button>
                ))
              )}
            </div>
          ) : selected === SEARCH_ID ? (
            <p className="py-10 text-center text-sm text-[var(--panel-muted)]">Yukarıdaki kutuya bir sayfa adı yaz.</p>
          ) : current ? (
            <>
              <div className="mb-3 flex items-center gap-2">
                <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--panel-muted)]">
                  {current.label}
                </h3>
                <span className="rounded-full bg-[var(--panel-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--panel-ink)]">
                  {tiles.length}
                </span>
                <span className="truncate text-[11px] text-[var(--panel-muted)]">· {current.hint}</span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {tiles.map((it) => {
                  const active = isActivePath(it.to);
                  return (
                    <button
                      key={it.to}
                      type="button"
                      onClick={() => go(it.to)}
                      className={[
                        'flex min-h-[104px] flex-col items-center justify-center gap-2.5 rounded-[22px] border px-2 py-3 transition active:scale-95',
                        active
                          ? 'border-[var(--color-brand-500)] bg-[color-mix(in_srgb,var(--color-brand-500)_12%,var(--panel-elevated))] text-[var(--color-brand-700)]'
                          : 'border-[var(--panel-line)] bg-[var(--panel-elevated)] text-[var(--panel-ink)]',
                      ].join(' ')}
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--panel-surface)]">
                        {it.icon === 'bolt' ? <BoltIcon small /> : <NavIcon name={it.icon} size={21} />}
                      </span>
                      <span className="line-clamp-3 text-center text-[12.5px] font-semibold leading-tight">{it.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 flex gap-2.5">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] text-[13px] font-semibold text-[var(--panel-ink)] active:scale-95"
                >
                  {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
                  {theme === 'dark' ? 'Gündüz' : 'Gece'}
                </button>
                <button
                  type="button"
                  onClick={() => void doLogout()}
                  disabled={loggingOut}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-[13px] font-semibold text-rose-600 active:scale-95 disabled:opacity-60"
                >
                  <LogoutIcon />
                  {loggingOut ? 'Çıkılıyor…' : 'Çıkış'}
                </button>
              </div>
              <p className="mt-3 truncate text-center text-[11px] text-[var(--panel-muted)]">{name}</p>
            </>
          ) : null}
        </div>

        {/* yay: kategoriler */}
        <div
          className="relative shrink-0 border-t border-[var(--panel-line)] bg-[linear-gradient(180deg,var(--panel-surface),var(--panel-bg))]"
          style={{ height: ARC_H, paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox={`0 0 ${width} ${ARC_H}`}
            aria-hidden
          >
            <path
              d={`M ${cx - R} ${cy} A ${R} ${R} 0 0 1 ${cx + R} ${cy}`}
              fill="none"
              stroke="var(--panel-line)"
              strokeWidth="1.5"
              strokeDasharray="3 7"
              strokeLinecap="round"
            />
          </svg>

          {arcItems.map((it, i) => {
            const theta = Math.PI - (i * Math.PI) / Math.max(1, n - 1);
            const x = cx + R * Math.cos(theta);
            const y = cy - R * Math.sin(theta);
            const on = it.id === selected;
            const size = on ? ITEM + 8 : ITEM;
            return (
              <button
                key={it.id}
                type="button"
                aria-label={it.label}
                aria-pressed={on}
                onClick={() => pickCategory(it.id)}
                className={[
                  'absolute flex items-center justify-center rounded-full border transition-[transform,opacity,background] active:scale-90',
                  on
                    ? 'border-transparent bg-[linear-gradient(145deg,var(--color-brand-500),var(--color-brand-700))] text-white shadow-[0_10px_22px_-6px_color-mix(in_srgb,var(--color-brand-600)_70%,transparent)]'
                    : 'border-[var(--panel-line)] bg-[var(--panel-elevated)] text-[var(--panel-ink)] shadow-sm',
                ].join(' ')}
                style={{
                  width: size,
                  height: size,
                  left: x - size / 2,
                  top: y - size / 2,
                  opacity: entered ? 1 : 0,
                  transform: entered ? 'translate(0,0) scale(1)' : `translate(${cx - x}px, ${cy - y}px) scale(0.3)`,
                  transitionDuration: '460ms',
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  transitionDelay: entered ? `${i * 28}ms` : '0ms',
                }}
              >
                {it.icon === 'bolt' ? <BoltIcon small /> : it.icon === 'search' ? <SearchIcon big /> : <NavIcon name={it.icon} size={on ? 22 : 20} />}
              </button>
            );
          })}

          {/* ortadaki büyük daire = seçili kategori; dokununca ana sayfasına git */}
          <div className="absolute flex flex-col items-center" style={{ left: cx - BIG / 2 - 24, width: BIG + 48, top: cy - BIG / 2 }}>
            <button
              type="button"
              aria-label={current ? `${current.label} sayfasına git` : 'Seçili kategori'}
              onClick={() => current && go(current.main)}
              className="flex items-center justify-center rounded-full bg-[linear-gradient(145deg,var(--color-brand-500),var(--color-brand-700))] text-white ring-[5px] ring-[var(--panel-bg)] shadow-[0_14px_30px_-8px_color-mix(in_srgb,var(--color-brand-600)_75%,transparent)] transition active:scale-95"
              style={{ width: BIG, height: BIG }}
            >
              {selected === SEARCH_ID ? (
                <SearchIcon big />
              ) : current?.icon === 'bolt' ? (
                <BoltIcon />
              ) : (
                <NavIcon name={current?.icon ?? 'home'} size={28} />
              )}
            </button>
            <span className="mt-1.5 max-w-[120px] truncate text-[12px] font-bold text-[var(--panel-ink)]">
              {selected === SEARCH_ID ? 'Ara' : current?.label}
            </span>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function BoltIcon({ small }: { small?: boolean }) {
  const s = small ? 20 : 26;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M13.2 2.5 5 13.2h5.6l-1 8.3 8.4-11.2h-5.7l.9-7.8Z" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function SearchIcon({ big }: { big?: boolean }) {
  const s = big ? 22 : 18;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="m16 16 4.2 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
