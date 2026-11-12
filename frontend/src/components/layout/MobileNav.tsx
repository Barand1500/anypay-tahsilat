import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { usePermission } from '../../permissions/PermissionContext';
import { useTheme } from '../../theme/ThemeProvider';
import { dismissLogoutPortal, playLogoutPortal } from './logoutPortal';
import { NavIcon } from './NavIcon';
import { EXTRA_QUICK_ITEMS, NAV_ITEMS, type NavItem } from './navItems';

/**
 * Telefon gezintisi (<768px): sol menü yerine altta yüzen dock + yukarı kaydırınca açılan menü çekmecesi.
 * Masaüstü ve tablette hiç render edilmez (AppShell md:hidden).
 */

const DOCK: { to: string; label: string; icon: string; end?: boolean; gate?: boolean }[] = [
  { to: '/', label: 'Özet', icon: 'home', end: true, gate: true },
  { to: '/hareketler', label: 'Hareketler', icon: 'pulse', gate: true },
  { to: '/odeme-istekleri', label: 'İstekler', icon: 'pay', gate: true },
];

type Group = { title: string; hint: string; prefix: string; icon: string };
const GROUPS: Group[] = [
  { title: 'Raporlar', hint: 'Tahsilat ve istatistikler', prefix: '/raporlar/', icon: 'chart' },
  { title: 'Tanımlamalar', hint: 'Banka, POS ve kart', prefix: '/tanimlamalar/', icon: 'sliders' },
  { title: 'Ayarlar', hint: 'Panel ve ödeme sayfası', prefix: '/ayarlar/', icon: 'gear' },
];

function trLower(s: string) {
  return s.toLocaleLowerCase('tr');
}

export function MobileNav() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const { canViewNavItem, permPagesReady, rolesLoading } = usePermission();
  const ready = permPagesReady && !rolesLoading;
  const dockRef = useRef<HTMLDivElement>(null);
  const touchY = useRef<number | null>(null);

  // sayfa değişince çekmece kapansın
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // çekmece açıkken arka plan kaymasın
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const dock = ready ? DOCK.filter((d) => !d.gate || canViewNavItem(d.to)) : [];
  const menuActive = open;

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
        className="mobile-dock fixed inset-x-3 z-[60] md:hidden"
        style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <div
          ref={dockRef}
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
              menuActive ? 'text-[var(--color-brand-600)]' : 'text-[var(--panel-muted)]',
            ].join(' ')}
          >
            <span
              className={[
                'flex h-8 w-11 items-center justify-center rounded-full transition',
                menuActive ? 'bg-[color-mix(in_srgb,var(--color-brand-500)_16%,transparent)]' : '',
              ].join(' ')}
            >
              <GridIcon open={open} />
            </span>
            Menü
          </button>
        </div>
      </nav>

      <MenuSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function DockTab({
  to,
  label,
  icon,
  end,
}: {
  to: string;
  label: string;
  icon: string;
  end?: boolean;
}) {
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

function MenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { canViewNavItem, permPagesReady, rolesLoading } = usePermission();
  const [query, setQuery] = useState('');
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startY = useRef(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [mounted, setMounted] = useState(false);

  // kapanış animasyonu için bir süre DOM'da kal
  useEffect(() => {
    if (open) setMounted(true);
    else {
      const t = window.setTimeout(() => setMounted(false), 320);
      setQuery('');
      setDrag(0);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  const ready = permPagesReady && !rolesLoading;
  const can = (it: NavItem) => ready && canViewNavItem(it.to);

  const mains = useMemo(() => NAV_ITEMS.filter(can), [ready, canViewNavItem]);
  const extras = useMemo(() => EXTRA_QUICK_ITEMS.filter(can), [ready, canViewNavItem]);

  const grouped = useMemo(
    () =>
      GROUPS.map((g) => ({
        ...g,
        items: extras.filter((i) => i.to.startsWith(g.prefix)),
      })).filter((g) => g.items.length > 0),
    [extras],
  );

  const q = trLower(query.trim());
  const results = useMemo(() => {
    if (!q) return [];
    const all = [...mains, ...extras];
    return all.filter((i) => trLower(i.label).includes(q)).slice(0, 30);
  }, [q, mains, extras]);

  const name = user?.adsoyad || user?.email || 'Kullanıcı';
  const firstName = name.split(' ')[0] ?? name;
  const initials = (name.match(/\p{L}/gu) ?? ['U']).slice(0, 2).join('').toLocaleUpperCase('tr');
  const hour = new Date().getHours();
  const greeting = hour < 6 ? 'İyi geceler' : hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';

  function go(to: string) {
    navigate(to);
    onClose();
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

  // Tutamaç / başlıktan aşağı çekerek kapat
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
    if (drag > 110) onClose();
    setDrag(0);
  }

  if (!mounted) return null;

  const active = (to: string) =>
    to === '/' ? location.pathname === '/' : location.pathname === to || location.pathname.startsWith(`${to}/`);

  return createPortal(
    <div className="fixed inset-0 z-[10040] md:hidden" role="dialog" aria-modal="true" aria-label="Menü">
      <button
        type="button"
        aria-label="Menüyü kapat"
        onClick={onClose}
        className={[
          'absolute inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity duration-300',
          open ? 'opacity-100' : 'opacity-0',
        ].join(' ')}
      />
      <div
        className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[30px] border-t border-[var(--panel-line)] bg-[var(--panel-bg)] shadow-[0_-24px_60px_-20px_rgba(0,0,0,0.45)]"
        style={{
          transform: open ? `translateY(${drag}px)` : 'translateY(105%)',
          transition: dragging ? 'none' : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        }}
      >
        {/* tutamaç */}
        <div
          className="flex shrink-0 cursor-grab touch-none justify-center pb-2 pt-3"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <span className="h-1.5 w-11 rounded-full bg-[var(--panel-line)]" />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-2">
          {/* karşılama */}
          <div className="flex items-center gap-3 py-1">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[color-mix(in_srgb,var(--color-brand-500)_16%,transparent)] text-sm font-bold text-[var(--color-brand-700)]">
              {user?.resimUrl ? <img src={user.resimUrl} alt="" className="h-full w-full object-cover" /> : initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-bold text-[var(--panel-ink)]">
                {greeting}, {firstName}
              </p>
              <p className="truncate text-xs text-[var(--panel-muted)]">Nereye gidelim?</p>
            </div>
            <button
              type="button"
              aria-label="Temayı değiştir"
              onClick={toggleTheme}
              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] text-[var(--panel-ink)] active:scale-95"
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>

          {/* arama */}
          <div className="relative mt-3">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--panel-muted)]">
              <SearchIcon />
            </span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Sayfa veya bölüm ara…"
              inputMode="search"
              enterKeyHint="search"
              className="h-12 w-full rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] pl-11 pr-4 text-base text-[var(--panel-ink)] outline-none focus:border-[var(--color-brand-500)]"
            />
          </div>

          {q ? (
            <div className="mt-4 space-y-1.5">
              {results.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--panel-muted)]">“{query}” için sonuç yok.</p>
              ) : (
                results.map((it) => (
                  <button
                    key={it.to}
                    type="button"
                    onClick={() => go(it.to)}
                    className="flex w-full items-center gap-3 rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] px-3.5 py-3 text-left active:scale-[0.99]"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--panel-surface)] text-[var(--panel-ink)]">
                      <NavIcon name={it.icon} size={18} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--panel-ink)]">{it.label}</span>
                    <ChevronIcon />
                  </button>
                ))
              )}
            </div>
          ) : (
            <>
              {/* ana sayfalar — büyük karolar */}
              <Section title="Ana menü">
                <div className="grid grid-cols-3 gap-2.5">
                  {mains.map((it) => (
                    <Tile key={it.to} item={it} active={active(it.to)} onGo={go} />
                  ))}
                  <button
                    type="button"
                    onClick={() => go('/hizli-odeme')}
                    className="flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-3xl bg-[linear-gradient(145deg,var(--color-brand-500),var(--color-brand-700))] px-2 text-white shadow-[0_10px_24px_-10px_color-mix(in_srgb,var(--color-brand-600)_80%,transparent)] active:scale-95"
                  >
                    <BoltIcon />
                    <span className="text-[12px] font-bold">Hızlı Ödeme</span>
                  </button>
                </div>
              </Section>

              {/* alt bölümler — yana kaydırılan şeritler */}
              {grouped.map((g) => (
                <Section key={g.title} title={g.title} hint={g.hint}>
                  <div className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {g.items.map((it) => (
                      <button
                        key={it.to}
                        type="button"
                        onClick={() => go(it.to)}
                        className={[
                          'flex w-[132px] shrink-0 snap-start flex-col items-start gap-2.5 rounded-3xl border p-3.5 text-left transition active:scale-95',
                          active(it.to)
                            ? 'border-[var(--color-brand-500)] bg-[color-mix(in_srgb,var(--color-brand-500)_12%,var(--panel-elevated))]'
                            : 'border-[var(--panel-line)] bg-[var(--panel-elevated)]',
                        ].join(' ')}
                      >
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--panel-surface)] text-[var(--panel-ink)]">
                          <NavIcon name={it.icon} size={18} />
                        </span>
                        <span className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-[var(--panel-ink)]">
                          {it.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </Section>
              ))}
            </>
          )}
        </div>

        {/* alt şerit: çıkış */}
        <div className="shrink-0 border-t border-[var(--panel-line)] px-4 pt-3">
          <button
            type="button"
            onClick={() => void doLogout()}
            disabled={loggingOut}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-sm font-semibold text-rose-600 active:scale-[0.99] disabled:opacity-60"
          >
            <LogoutIcon />
            {loggingOut ? 'Çıkış yapılıyor…' : 'Çıkış yap'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <div className="mb-2.5 flex items-baseline gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--panel-muted)]">{title}</h3>
        {hint ? <span className="truncate text-[11px] text-[var(--panel-muted)]/80">· {hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Tile({ item, active, onGo }: { item: NavItem; active: boolean; onGo: (to: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onGo(item.to)}
      className={[
        'flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-3xl border px-2 transition active:scale-95',
        active
          ? 'border-[var(--color-brand-500)] bg-[color-mix(in_srgb,var(--color-brand-500)_12%,var(--panel-elevated))] text-[var(--color-brand-700)]'
          : 'border-[var(--panel-line)] bg-[var(--panel-elevated)] text-[var(--panel-ink)]',
      ].join(' ')}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--panel-surface)]">
        <NavIcon name={item.icon} size={20} />
      </span>
      <span className="text-center text-[12px] font-semibold leading-tight">{item.label}</span>
    </button>
  );
}

function BoltIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M13.2 2.5 5 13.2h5.6l-1 8.3 8.4-11.2h-5.7l.9-7.8Z" />
    </svg>
  );
}

function GridIcon({ open }: { open: boolean }) {
  return open ? (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="m16 16 4.2 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="text-[var(--panel-muted)]" aria-hidden>
      <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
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
