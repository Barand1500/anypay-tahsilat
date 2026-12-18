import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { TextInput } from '../../components/ui/TextInput';
import { api } from '../../lib/api';
import {
  daysLeft,
  formatDateTime,
  formatLicenseDate,
  productPackageLabel,
  type LicenseAdminInfo,
} from '../../license/licenseTypes';

type Toast = { kind: 'ok' | 'err'; text: string } | null;

function StatusBadge({ info }: { info: LicenseAdminInfo }) {
  const [label, cls] = !info.enabled
    ? ['Kapalı', 'border-slate-500/30 bg-slate-500/10 text-slate-500']
    : info.valid
      ? [info.graceMode ? 'Çalışıyor (tolerans)' : 'Çalışıyor', 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600']
      : ['Geçersiz', 'border-rose-500/30 bg-rose-500/10 text-rose-500'];
  return (
    <span className={['inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold', cls].join(' ')}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

function remainingLabel(info: LicenseAdminInfo): string {
  if (info.unlimited) return 'Süresiz';
  if (!info.expiresAt) return '—';
  const d = daysLeft(info.expiresAt);
  const date = formatLicenseDate(info.expiresAt);
  if (d == null) return date;
  if (d < 0) return `Süresi doldu (${date})`;
  if (d === 0) return `Bugün bitiyor (${date})`;
  return `${d} gün (${date})`;
}

function securityItems(sec: NonNullable<LicenseAdminInfo['features']>['security']): string[] {
  const items: string[] = [];
  if (sec.ipRestriction) {
    items.push(sec.allowedIps.length ? `IP kısıtlaması (${sec.allowedIps.length} izinli IP)` : 'IP kısıtlaması (IP tanımlı değil)');
  }
  if (sec.onlineVerification) {
    items.push(
      sec.verificationPeriodDays != null
        ? `Online doğrulama — çevrimdışı tolerans ${sec.verificationPeriodDays} gün`
        : 'Online doğrulama',
    );
  }
  if (sec.macCheck) items.push('MAC kontrolü');
  if (sec.maxDevices != null) items.push(`En fazla ${sec.maxDevices} cihaz`);
  return items.length ? items : ['Güvenlik şablonu tanımlı'];
}

/** Yalnızca lic'te tanımlı şablon özellikleri — yoksa hiçbir şey render etmez */
function FeatureCards({ info }: { info: LicenseAdminInfo }) {
  const f = info.features;
  if (!f) return null;
  const showUsers = f.maxUsers != null;
  const showDemo = f.demo.active;
  const showSec = f.security.enabled;
  if (!showUsers && !showDemo && !showSec) return null;
  const used = info.usage?.activeStaffCount ?? null;
  const full = showUsers && used != null && used >= (f.maxUsers as number);
  const pct = showUsers && used != null ? Math.min(100, Math.round((used / Math.max(1, f.maxUsers as number)) * 100)) : 0;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {showUsers ? (
        <div className="rounded-xl border border-[var(--panel-line)] bg-[var(--panel-surface)] px-4 py-3">
          <p className="text-xs font-semibold text-[var(--panel-muted)]">Kullanıcı Limiti</p>
          <p className={['mt-1 text-sm font-bold', full ? 'text-rose-500' : 'text-[var(--panel-ink)]'].join(' ')}>
            {used ?? '—'} / {f.maxUsers} aktif personel
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--panel-line)]">
            <div
              className={['h-full rounded-full', full ? 'bg-rose-500' : 'bg-[var(--color-brand-600)]'].join(' ')}
              style={{ width: `${pct}%` }}
            />
          </div>
          {full ? <p className="mt-1.5 text-xs text-rose-500">Sınıra ulaşıldı; yeni personel aktif edilemez.</p> : null}
        </div>
      ) : null}
      {showDemo ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
          <p className="text-xs font-semibold text-amber-600">Lisans Türü</p>
          <p className="mt-1 text-sm font-bold text-[var(--panel-ink)]">Demo</p>
          <p className="mt-0.5 text-xs text-[var(--panel-muted)]">
            {[
              f.demo.days != null ? `${f.demo.days} günlük` : null,
              f.demo.remainingDays != null ? `${f.demo.remainingDays} gün kaldı` : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Demo süresi'}
          </p>
        </div>
      ) : null}
      {showSec ? (
        <div className="rounded-xl border border-[var(--panel-line)] bg-[var(--panel-surface)] px-4 py-3">
          <p className="text-xs font-semibold text-[var(--panel-muted)]">Güvenlik Politikası</p>
          <ul className="mt-1 space-y-0.5 text-sm font-semibold text-[var(--panel-ink)]">
            {securityItems(f.security).map((t) => (
              <li key={t}>• {t}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Ayarlar › Lisans — yalnızca yönetici. Sadece lisans anahtarı güncellenir;
 * alan adı sunucudan otomatik alınır, kaydetmeden önce lisans sunucusunda doğrulanır.
 */
export default function LicenseSettingsPage() {
  const { token } = useAuth();
  const [info, setInfo] = useState<LicenseAdminInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setInfo(await api.get<LicenseAdminInfo>('/api/license/info', token));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lisans bilgisi yüklenemedi');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const k = key.trim();
    if (!token || saving) return;
    if (!k) {
      setToast({ kind: 'err', text: 'Lisans anahtarını girin.' });
      return;
    }
    setSaving(true);
    try {
      const next = await api.put<LicenseAdminInfo>('/api/license/info', { expectedKey: k }, token);
      setInfo(next);
      setKey('');
      setToast({ kind: 'ok', text: 'Lisans doğrulandı ve kaydedildi.' });
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Lisans doğrulanamadı' });
    } finally {
      setSaving(false);
    }
  }

  const rows: Array<[string, string]> = info
    ? [
        ['Firma', info.companyName || '—'],
        ['Ürün / Paket', productPackageLabel(info)],
        ['Lisanslı Alan Adı', info.domain || '—'],
        ['Başlangıç', formatLicenseDate(info.startsAt)],
        ['Kalan Süre / Bitiş', remainingLabel(info)],
        ['Son Kontrol', formatDateTime(info.checkedAt)],
      ]
    : [];

  return (
    <div className="w-full">
      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--panel-ink)]">Lisans</h1>
        <p className="mt-1 text-sm text-[var(--panel-muted)]">
          Lisans durumu ve anahtarı. Alan adı sunucudan otomatik alınır.
        </p>
      </div>

      {error ? (
        <p className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-600">{error}</p>
      ) : null}

      <div className="space-y-5 rounded-2xl border border-[var(--panel-line)] bg-[var(--panel-elevated)] p-5 shadow-[var(--panel-shadow)] sm:p-6 [--input-notch:var(--panel-elevated)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--panel-ink)]">Durum</h2>
            {loading ? <p className="mt-0.5 text-xs text-[var(--panel-muted)]">Yükleniyor…</p> : null}
            {info && !info.valid && info.enabled ? (
              <p className="mt-0.5 text-xs text-rose-500">{info.message}</p>
            ) : null}
          </div>
          {info ? <StatusBadge info={info} /> : null}
        </div>

        {info ? (
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map(([k, v]) => (
              <div key={k} className="rounded-xl border border-[var(--panel-line)] bg-[var(--panel-surface)] px-4 py-3">
                <dt className="text-xs font-semibold text-[var(--panel-muted)]">{k}</dt>
                <dd className="mt-1 truncate text-sm font-bold text-[var(--panel-ink)]" title={v}>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        {info ? <FeatureCards info={info} /> : null}

        <form onSubmit={(e) => void save(e)} className="space-y-4 border-t border-[var(--panel-line)] pt-5">
          <TextInput
            data-km-jump
            label="Lisans Anahtarı"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            hintRight={
              info?.expectedKeyMasked ? (
                <span className="text-xs text-[var(--panel-muted)]">Kayıtlı: {info.expectedKeyMasked}</span>
              ) : undefined
            }
          />
          <div className="flex justify-end">
            <div className="w-full sm:w-auto sm:min-w-[220px]">
              <Button type="submit" loading={saving} loadingLabel="Doğrulanıyor…" disabled={!key.trim()}>
                Kaydet ve Doğrula
              </Button>
            </div>
          </div>
        </form>
      </div>

      {toast
        ? createPortal(
            <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[12000] flex justify-center px-4">
              <div
                className={[
                  'pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-lg',
                  toast.kind === 'ok'
                    ? 'border-emerald-600/30 bg-emerald-100 text-emerald-900'
                    : 'border-rose-600/30 bg-rose-100 text-rose-900',
                ].join(' ')}
              >
                <span className="flex-1">{toast.text}</span>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="rounded-lg px-2 py-1 text-xs opacity-70 hover:opacity-100"
                >
                  Kapat
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
