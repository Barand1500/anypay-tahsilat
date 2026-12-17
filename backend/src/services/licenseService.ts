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
