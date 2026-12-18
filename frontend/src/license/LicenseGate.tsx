import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { TextInput } from '../components/ui/TextInput';
import { LICENSE_INVALID_EVENT } from '../lib/api';
import {
  CalendarClockIcon,
  CalendarXIcon,
  ClockIcon,
  KeyRoundIcon,
  PauseCircleIcon,
  ShieldAlertIcon,
  WifiOffIcon,
  XCircleIcon,
} from './LicenseIcons';
import {
  formatLicenseDate,
  isLicenseStatus,
  licenseApi,
  productPackageLabel,
  type LicenseReason,
  type LicenseStatus,
} from './licenseTypes';

type GateState = 'loading' | 'open' | 'locked';

/** Müşteriye açık sayfalar: anahtar kutusu yerine sade mesaj */
function isPublicCustomerPath(pathname: string): boolean {
  return pathname === '/pay' || pathname.startsWith('/pay/');
}

/**
 * Tüm uygulamayı sarar. Lisans geçersizse (açılışta veya herhangi bir API 403 LICENSE_INVALID
 * döndüğünde) panel yerine kilit ekranı gösterilir.
 */
export function LicenseGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [state, setState] = useState<GateState>('loading');
  const [status, setStatus] = useState<LicenseStatus | null>(null);

  useEffect(() => {
    let alive = true;
    void licenseApi.status().then((r) => {
      if (!alive) return;
      if (r.ok) {
        setStatus(r.status);
        setState(r.status.valid ? 'open' : 'locked');
      } else {
        // Durum ucu okunamadıysa arayüzü kilitleme; API koruması sunucuda zaten çalışır.
        setState('open');
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    function onInvalid(e: Event) {
      const detail = (e as CustomEvent<unknown>).detail;
      if (isLicenseStatus(detail)) {
        setStatus(detail);
      } else {
        void licenseApi.status().then((r) => {
          if (r.ok) setStatus(r.status);
        });
      }
      setState('locked');
    }
    window.addEventListener(LICENSE_INVALID_EVENT, onInvalid);
    return () => window.removeEventListener(LICENSE_INVALID_EVENT, onInvalid);
  }, []);

  const unlock = useCallback((next: LicenseStatus) => {
    setStatus(next);
    setState('open');
  }, []);

  if (state === 'open') {
    const demo = status?.valid ? status.features?.demo : undefined;
    if (!demo?.active || isPublicCustomerPath(location.pathname)) return <>{children}</>;
    return (
      <>
        <DemoBanner remainingDays={demo.remainingDays} />
        {children}
      </>
    );
  }

  if (state === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--panel-bg)] text-[var(--panel-muted)]">
        Yükleniyor…
      </div>
    );
  }

  if (isPublicCustomerPath(location.pathname)) return <ServiceUnavailable />;

  return <LicenseLockScreen status={status} onUnlocked={unlock} onStatus={setStatus} />;
}

/* ------------------------------------------------------------------ */

const DEMO_BANNER_KEY = 'license-demo-banner-closed';

/** Yalnızca demo lisansta: üstte ince, kapatılabilir bant (oturum boyunca kapalı kalır) */
function DemoBanner({ remainingDays }: { remainingDays: number | null }) {
  const [closed, setClosed] = useState(() => {
    try {
      return sessionStorage.getItem(DEMO_BANNER_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (closed) return null;
  const text =
    remainingDays == null
      ? 'Demo Lisans'
      : remainingDays <= 0
        ? 'Demo Lisans — bugün sona eriyor'
        : `Demo Lisans — ${remainingDays} gün kaldı`;
  function close() {
    try {
      sessionStorage.setItem(DEMO_BANNER_KEY, '1');
    } catch {
      /* yok say */
    }
    setClosed(true);
  }
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[13000] flex h-7 items-center justify-center gap-3 bg-amber-500 px-10 text-xs font-semibold text-white shadow-sm"
    >
      <span>{text}</span>
      <button
        type="button"
        onClick={close}
        aria-label="Bandı kapat"
        className="absolute right-2 flex h-5 w-5 items-center justify-center rounded-full text-white/85 hover:bg-white/20 hover:text-white"
      >
        ✕
      </button>
    </div>
  );
}

function ServiceUnavailable() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--panel-bg)] px-4">
      <div className="w-full max-w-md rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] p-8 text-center shadow-[var(--panel-shadow)]">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-500/10 text-[var(--panel-muted)]">
          <ClockIcon />
        </div>
        <h1 className="text-lg font-bold text-[var(--panel-ink)]">Hizmet geçici olarak kullanılamıyor</h1>
        <p className="mt-2 text-sm text-[var(--panel-muted)]">Lütfen daha sonra tekrar deneyin.</p>
      </div>
    </div>
  );
}

type Variant = 'info' | 'check' | 'key';

type ReasonView = {
  title: string;
  icon: () => ReactNode;
  /** ikon dairesi + rozet tonu (açık/koyu temada okunur) */
  tone: string;
  variant: Variant;
  allowOtherKey?: boolean;
};

const VIEWS: Record<Exclude<LicenseReason, 'OK'>, ReasonView> = {
  PAUSED: {
    title: 'Lisans Durduruldu',
    icon: PauseCircleIcon,
    tone: 'bg-amber-500/15 text-amber-500 ring-amber-500/30',
    variant: 'info',
    allowOtherKey: true,
  },
  SUSPENDED: {
    title: 'Lisans Askıya Alındı',
    icon: ClockIcon,
    tone: 'bg-orange-500/15 text-orange-500 ring-orange-500/30',
    variant: 'info',
    allowOtherKey: true,
  },
  NOT_STARTED: {
    title: 'Lisans Henüz Başlamadı',
    icon: CalendarClockIcon,
    tone: 'bg-blue-500/15 text-blue-500 ring-blue-500/30',
    variant: 'info',
  },
  SERVER_UNREACHABLE: {
    title: 'Lisans Sunucusuna Ulaşılamıyor',
    icon: WifiOffIcon,
    tone: 'bg-slate-500/15 text-slate-500 ring-slate-500/30',
    variant: 'check',
  },
  SERVICE_DISABLED: {
    title: 'Lisans Hizmeti Kapalı',
    icon: ShieldAlertIcon,
    tone: 'bg-slate-500/15 text-slate-500 ring-slate-500/30',
    variant: 'check',
  },
  IP_NOT_ALLOWED: {
    title: 'IP Erişim Kısıtlaması',
    icon: ShieldAlertIcon,
    tone: 'bg-rose-500/15 text-rose-500 ring-rose-500/30',
    variant: 'check',
  },
  API_KEY_INVALID: {
    title: 'Lisans Bağlantısı Geçersiz',
    icon: ShieldAlertIcon,
    tone: 'bg-rose-500/15 text-rose-500 ring-rose-500/30',
    variant: 'check',
  },
  EXPIRED: {
    title: 'Lisans Süresi Doldu',
    icon: CalendarXIcon,
    tone: 'bg-rose-500/15 text-rose-500 ring-rose-500/30',
    variant: 'key',
  },
  CANCELLED: {
    title: 'Lisans İptal Edildi',
    icon: XCircleIcon,
    tone: 'bg-rose-500/15 text-rose-500 ring-rose-500/30',
    variant: 'key',
  },
  KEY_MISMATCH: {
    title: 'Lisans Anahtarı Geçersiz',
    icon: KeyRoundIcon,
    tone: 'bg-rose-500/15 text-rose-500 ring-rose-500/30',
    variant: 'key',
  },
  NOT_CONFIGURED: {
    title: 'Lisans Etkinleştirme',
    icon: KeyRoundIcon,
    tone: 'bg-[var(--color-brand-600)]/15 text-[var(--color-brand-600)] ring-[var(--color-brand-600)]/30',
    variant: 'key',
  },
  NO_ACTIVE_LICENSE: {
    title: 'Aktif Lisans Bulunamadı',
    icon: KeyRoundIcon,
    tone: 'bg-[var(--color-brand-600)]/15 text-[var(--color-brand-600)] ring-[var(--color-brand-600)]/30',
    variant: 'key',
  },
};

function viewFor(status: LicenseStatus | null): ReasonView {
  const reason = status?.reason;
  if (!reason || reason === 'OK') return VIEWS.NO_ACTIVE_LICENSE;
  return VIEWS[reason] ?? VIEWS.NO_ACTIVE_LICENSE;
}

function InfoCard({ status }: { status: LicenseStatus }) {
  const rows: Array<[string, string]> = [
    ['Firma', status.companyName || '—'],
    ['Ürün / Paket', productPackageLabel(status)],
    ['Alan Adı', status.domain || '—'],
  ];
  if (status.startsAt) rows.push(['Başlangıç', formatLicenseDate(status.startsAt)]);
  if (status.unlimited) rows.push(['Bitiş', 'Süresiz']);
  else if (status.expiresAt) rows.push(['Bitiş', formatLicenseDate(status.expiresAt)]);
  return (
    <dl className="divide-y divide-[var(--panel-line)] rounded-xl border border-[var(--panel-line)] bg-[var(--panel-surface)] text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between gap-4 px-4 py-2.5">
          <dt className="text-[var(--panel-muted)]">{k}</dt>
          <dd className="truncate text-right font-semibold text-[var(--panel-ink)]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function hasInfo(s: LicenseStatus | null): s is LicenseStatus {
  return Boolean(s && (s.companyName || s.productName || s.packageName || s.startsAt || s.expiresAt));
}

function LicenseLockScreen({
  status,
  onUnlocked,
  onStatus,
}: {
  status: LicenseStatus | null;
  onUnlocked: (s: LicenseStatus) => void;
  onStatus: (s: LicenseStatus) => void;
}) {
  const view = viewFor(status);
  const [showKey, setShowKey] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<'check' | 'activate' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setShowKey(false);
    setError(null);
  }, [status?.reason]);

  const keyVisible = view.variant === 'key' || showKey;

  async function check() {
    setBusy('check');
    setError(null);
    setNote(null);
    const r = await licenseApi.refresh();
    setBusy(null);
    if (r.ok) {
      if (r.status.valid) return onUnlocked(r.status);
      onStatus(r.status);
      setNote('Durum güncellendi.');
      return;
    }
    setError(r.message);
  }

  async function activate(e: FormEvent) {
    e.preventDefault();
    const k = key.trim();
    if (!k) {
      setError('Lisans anahtarını girin.');
      return;
    }
    setBusy('activate');
    setError(null);
    setNote(null);
    const r = await licenseApi.activate(k);
    setBusy(null);
    if (r.ok) return onUnlocked(r.status);
    if (r.code === 'LICENSE_ALREADY_ACTIVE' && r.status?.valid) return onUnlocked(r.status);
    setError(r.message);
  }

  const Icon = view.icon;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--panel-bg)] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] p-6 shadow-[var(--panel-shadow)] sm:p-8 [--input-notch:var(--panel-elevated)]">
        <div className="text-center">
          <div className={['mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ring-1', view.tone].join(' ')}>
            <Icon />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--panel-ink)]">{view.title}</h1>
          <p className="mt-2 text-sm text-[var(--panel-muted)]">
            {status?.message || 'Bu kurulum için geçerli bir lisans bulunamadı.'}
          </p>
          {status?.reason === 'NOT_STARTED' && status.startsAt ? (
            <p className="mt-2 text-sm font-semibold text-blue-500">
              Başlangıç tarihi: {formatLicenseDate(status.startsAt)}
            </p>
          ) : null}
        </div>

        {view.variant !== 'check' && hasInfo(status) ? (
          <div className="mt-6">
            <InfoCard status={status} />
          </div>
        ) : null}

        {error ? (
          <p className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-500">{error}</p>
        ) : null}
        {note && !error ? (
          <p className="mt-5 rounded-xl border border-[var(--panel-line)] bg-[var(--panel-surface)] px-4 py-2 text-sm text-[var(--panel-muted)]">
            {note}
          </p>
        ) : null}

        {keyVisible ? (
          <form onSubmit={(e) => void activate(e)} className="mt-6 space-y-4">
            <TextInput
              label="Lisans Anahtarı *"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
            <Button type="submit" loading={busy === 'activate'} loadingLabel="Doğrulanıyor…" disabled={busy !== null}>
              Doğrula ve Aktif Et
            </Button>
            {view.variant !== 'key' ? (
              <button
                type="button"
                onClick={() => setShowKey(false)}
                className="block w-full text-center text-xs font-semibold text-[var(--panel-muted)] hover:text-[var(--panel-ink)]"
              >
                Vazgeç
              </button>
            ) : null}
          </form>
        ) : (
          <div className="mt-6 space-y-3">
            <Button onClick={() => void check()} loading={busy === 'check'} loadingLabel="Kontrol ediliyor…" disabled={busy !== null}>
              Durumu Kontrol Et
            </Button>
            {view.allowOtherKey ? (
              <button
                type="button"
                onClick={() => setShowKey(true)}
                className="block w-full text-center text-xs font-semibold text-[var(--panel-muted)] underline-offset-2 hover:text-[var(--panel-ink)] hover:underline"
              >
                Farklı bir lisans anahtarı gir
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
