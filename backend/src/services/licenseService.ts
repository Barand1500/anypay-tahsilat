import { prisma } from '../lib/prisma.js';
import {
  LicenseManager,
  readLicenseConfig,
  type LicenseConfig,
  type LicenseStore,
  type StoredLicenseState,
} from '../lib/license/licenseCore.js';
import { getOrCreateAyarlarRow } from './settingsService.js';

/**
 * Lisans durumu mevcut `ayarlar` tablosunda JSON olarak saklanır (ayarlar.lisans_ayarlari).
 * Sütun yoksa diğer JSON ayarlarında olduğu gibi çalışma anında eklenir (nullable, veri kaybı yok).
 */
let columnReady: Promise<void> | null = null;

function ensureLisansAyarlariColumn(): Promise<void> {
  if (!columnReady) {
    columnReady = (async () => {
      const rows = await prisma.$queryRaw<{ COLUMN_NAME: string }[]>`
        SELECT COLUMN_NAME
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'ayarlar'
          AND COLUMN_NAME = 'lisans_ayarlari'
        LIMIT 1
      `;
      if (rows[0]) return;
      await prisma.$executeRawUnsafe('ALTER TABLE `ayarlar` ADD COLUMN `lisans_ayarlari` LONGTEXT NULL');
      console.log('[schema] ayarlar.lisans_ayarlari eklendi');
    })().catch((err) => {
      columnReady = null;
      throw err;
    });
  }
  return columnReady;
}

const ayarlarLicenseStore: LicenseStore = {
  async load(): Promise<StoredLicenseState | null> {
    await ensureLisansAyarlariColumn();
    const row = await getOrCreateAyarlarRow();
    const rows = await prisma.$queryRaw<{ lisans_ayarlari: string | null }[]>`
      SELECT lisans_ayarlari FROM ayarlar WHERE id = ${row.id} LIMIT 1
    `;
    const raw = rows[0]?.lisans_ayarlari;
    if (!raw?.trim()) return null;
    try {
      return JSON.parse(raw) as StoredLicenseState;
    } catch {
      return null;
    }
  },
  async save(state: StoredLicenseState): Promise<void> {
    await ensureLisansAyarlariColumn();
    const row = await getOrCreateAyarlarRow();
    const json = JSON.stringify(state);
    await prisma.$executeRaw`UPDATE ayarlar SET lisans_ayarlari = ${json} WHERE id = ${row.id}`;
  },
};

let config: LicenseConfig | null = null;

function licenseConfig(): LicenseConfig {
  if (!config) {
    config = readLicenseConfig(process.env, {
      extraDomainFallbacks: [process.env.PUBLIC_APP_URL],
    });
  }
  return config;
}

export const licenseManager = new LicenseManager({
  config: licenseConfig,
  store: ayarlarLicenseStore,
});

/** Aktif panel personeli: silinmemiş, aktif (isVerified) ve müşteri hesabı olmayan kullanıcılar */
export async function countActiveStaff(): Promise<number> {
  return prisma.user.count({
    where: { OR: [{ remove: null }, { remove: false }], isVerified: true, musteriId: null },
  });
}

export async function licenseAdminInfo() {
  const info = await licenseManager.adminInfo();
  let activeStaffCount: number | null = null;
  try {
    activeStaffCount = await countActiveStaff();
  } catch (err) {
    console.warn('[license] aktif personel sayılamadı', err);
  }
  return { ...info, usage: { activeStaffCount } };
}

export class LicenseUserLimitError extends Error {
  readonly code = 'LICENSE_USER_LIMIT_REACHED';
  constructor(readonly maxUsers: number) {
    super(`Lisans paketinizin maksimum kullanıcı sınırına (${maxUsers}) ulaştınız.`);
    this.name = 'LicenseUserLimitError';
  }
}

/**
 * Yeni aktif personel eklenmeden / pasif personel aktif edilmeden önce çağrılır.
 * Lisans kapalıysa veya şablonda kullanıcı sayısı özelliği yoksa (maxUsers = null) hiçbir şey yapmaz.
 * Mevcut kullanıcıların girişini etkilemez.
 */
export async function assertStaffSeatAvailable(): Promise<void> {
  const status = await licenseManager.getStatus();
  const max = status.enabled ? status.features?.maxUsers ?? null : null;
  if (max == null) return;
  if ((await countActiveStaff()) >= max) throw new LicenseUserLimitError(max);
}
