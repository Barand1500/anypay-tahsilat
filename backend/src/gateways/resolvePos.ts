import { prisma } from '../lib/prisma.js';
import { readRefundPassword } from '../lib/posRefund.js';
import { looksLikeAkbankV2 } from './adapters/akbankV2.js';
import { looksLikeGaranti } from './adapters/garanti.js';
import { looksLikeHalkode } from './adapters/halkode.js';
import { looksLikeIyzico } from './adapters/iyzico.js';
import { looksLikeNestPay } from './adapters/nestpay.js';
import { looksLikePaytr } from './adapters/paytr.js';
import { looksLikeQnb } from './adapters/qnb.js';
import { looksLikeTosla } from './adapters/tosla.js';
import { looksLikeVakifBank } from './adapters/vakifbank.js';
import { looksLikeYapiKredi } from './adapters/yapikredi.js';
import { hintsForKey, matchBinKey, normalizeBankText } from './binCatalog.js';
import { lookupBinByCard } from '../services/binsService.js';
import { resolveBankIdByName } from '../lib/bankMatch.js';
import { resolveRedirectBankId } from '../services/commonVirtualPosService.js';
import type { PosCredentials } from './types.js';

export class PosResolveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PosResolveError';
  }
}

function notRemoved() {
  return { OR: [{ remove: null }, { remove: false }] };
}

/**
 * Banka › Güvenlik Tipleri virgüllü liste — ödeme tamamlayan modeli seç.
 * İlk değer çoğu bankada "3d" (sadece auth); bizde ayrıca provizyon yok → 3d_pay öncelikli.
 */
function pickPreferredSecurityType(rawParts: string[]): string {
  const parts = rawParts.map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return '';
  const norm = (s: string) => s.toUpperCase().replace(/[\s-]+/g, '_');
  const prefer = [
    '3D_PAY',
    '3DPAY',
    '3D_PAY_HOSTING',
    '3D_HOST',
    '3DHOST',
    '3D_OOS_PAY',
    '3D_OOSPAY',
    '3D_OOS',
    '3D_FULL',
    '3D_HALF',
    '3D',
    '3DMODEL',
    '3D_MODEL',
  ];
  for (const p of prefer) {
    const hit = parts.find((x) => {
      const n = norm(x);
      return n === p || n.replace(/_/g, '') === p.replace(/_/g, '');
    });
    if (hit) return hit;
  }
  return parts[0]!;
}

function mapPos(
  bank: {
    id: number;
    adi: string;
    kisaAdi: string;
    guvenlikTipleri: string | null;
    sanalPos3dUrl: string | null;
    sanalPosApiUrl: string | null;
    sanalPosXmlUrl: string | null;
  },
  pos: {
    id: number;
    posAdi: string;
    altyapiKodu: string;
    isyeriNo: string | null;
    terminalSafeId: string | null;
    guvenlikAnahtari: string | null;
    terminalSifresi: string | null;
    guvenlikTipi: string | null;
  },
): PosCredentials {
  const fromPos = (pos.guvenlikTipi || '').trim();
  const bankParts = (bank.guvenlikTipleri || '')
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const fromBank = pickPreferredSecurityType(bankParts);
  // Garanti: güvenlik tipi POS formunda yok → banka kaydı öncelikli (referans)
  const garantiLike =
    /garanti|gt3dengine|vpservlet/i.test(
      `${bank.sanalPos3dUrl || ''} ${pos.altyapiKodu} ${bank.adi} ${bank.kisaAdi}`,
    ) || pos.altyapiKodu === 'infra-garanti';
  const securityType = garantiLike
    ? fromBank || fromPos || ''
    : pickPreferredSecurityType(
        [fromPos, ...bankParts].filter(Boolean),
      ) || fromPos || fromBank || '';
  return {
    bankId: bank.id,
    bankName: (bank.adi || bank.kisaAdi || `Banka #${bank.id}`).trim(),
    posId: pos.id,
    posName: pos.posAdi,
    infrastructureId: pos.altyapiKodu,
    merchantId: (pos.isyeriNo || '').trim(),
    terminalSafeId: (pos.terminalSafeId || '').trim(),
    securityKey: (pos.guvenlikAnahtari || '').trim(),
    terminalPassword: (pos.terminalSifresi || '').trim(),
    securityType,
    gateway3dUrl: (bank.sanalPos3dUrl || '').trim(),
    apiUrl: (bank.sanalPosApiUrl || '').trim(),
    xmlUrl: (bank.sanalPosXmlUrl || '').trim(),
  };
}

function assertReady(c: PosCredentials): void {
  if (!c.merchantId) throw new PosResolveError('Sanal POS: işyeri numarası eksik');
  if (!c.securityKey) throw new PosResolveError('Sanal POS: mağaza / güvenlik anahtarı eksik');
  // Halkode / iyzico / PayTR / Tosla sabit API — banka 3D URL zorunlu değil
  const urlOptional =
    looksLikeTosla(c) || looksLikeHalkode(c) || looksLikeIyzico(c) || looksLikePaytr(c);
  if (!c.gateway3dUrl && !urlOptional) {
    throw new PosResolveError(
      `${c.bankName}: Sanal Pos 3D Geçit Url eksik (Banka Düzenle)`,
    );
  }

  if (looksLikePaytr(c) && !c.terminalPassword) {
    throw new PosResolveError('PayTR: Merchant Salt eksik (Terminal Şifresi alanı)');
  }

  if (looksLikeGaranti(c)) {
    if (!c.terminalSafeId) {
      throw new PosResolveError('Garanti: Terminal No eksik');
    }
    if (!c.terminalPassword) {
      throw new PosResolveError('Garanti: Terminal Şifresi eksik (Sanal POS Tanımı)');
    }
    // güvenlik tipi boşsa banka / 3D_OOS_PAY varsayılanı adapter’da
    return;
  }

  if (looksLikeVakifBank(c)) {
    if (!c.terminalSafeId) {
      throw new PosResolveError('VakıfBank: Terminal No eksik');
    }
    if (!c.securityKey && !c.terminalPassword) {
      throw new PosResolveError('VakıfBank: Merchant Password eksik (güvenlik anahtarı)');
    }
    return;
  }

  if (looksLikeQnb(c)) {
    if (!c.terminalSafeId || !c.terminalPassword) {
      throw new PosResolveError('QNB: API Kullanıcı Adı / Şifre eksik (Terminal alanları)');
    }
    return;
  }

  if (looksLikeYapiKredi(c)) {
    if (!c.terminalSafeId || !c.terminalPassword) {
      throw new PosResolveError('Yapı Kredi: Terminal No / Posnet ID eksik');
    }
    if (!c.xmlUrl && !c.apiUrl) {
      throw new PosResolveError('Yapı Kredi: XML servis URL eksik (Banka Düzenle)');
    }
    return;
  }

  if (looksLikeTosla(c)) {
    if (!c.terminalSafeId) {
      throw new PosResolveError('Tosla: Api User eksik (Terminal Safe ID)');
    }
    return;
  }

  if (looksLikeNestPay(c)) {
    // NestPay: terminal no çoğu kurulumda opsiyonel
    return;
  }

  if (looksLikeAkbankV2(c)) {
    if (!c.terminalSafeId) throw new PosResolveError('Sanal POS: Terminal Safe ID eksik');
    return;
  }

  if (!c.terminalSafeId) throw new PosResolveError('Sanal POS: Terminal No eksik');
}

/**
 * Bankanın aktif POS’unu yükler.
 * Yoksa: Ortak Sanal POS yönlendirmesi → global varsayılan POS (referans davranış).
 * Örn. VakıfBank POS’suz; Garanti varsayılan → Garanti ile çekilir, 3DS ACS yine kart bankası.
 */
async function loadDefaultPosBankId(excludeBankId?: number): Promise<number | null> {
  const defaultPos = await prisma.sanalPosTanim.findFirst({
    where: {
      aktif: true,
      varsayilan: true,
      ...(excludeBankId != null ? { NOT: { bankaId: excludeBankId } } : {}),
      ...notRemoved(),
    },
    orderBy: { id: 'asc' },
  });
  if (defaultPos) return defaultPos.bankaId;

  const anyPos = await prisma.sanalPosTanim.findFirst({
    where: {
      aktif: true,
      ...(excludeBankId != null ? { NOT: { bankaId: excludeBankId } } : {}),
      ...notRemoved(),
    },
    orderBy: [{ varsayilan: 'desc' }, { id: 'asc' }],
  });
  return anyPos?.bankaId ?? null;
}

async function loadPosForBank(
  bankId: number,
  opts?: { skipRedirect?: boolean },
): Promise<PosCredentials> {
  const bank = await prisma.banka.findFirst({
    where: { id: bankId, ...notRemoved() },
  });
  if (!bank) throw new PosResolveError('Banka bulunamadı');

  const pos =
    (await prisma.sanalPosTanim.findFirst({
      where: {
        bankaId: bankId,
        aktif: true,
        varsayilan: true,
        ...notRemoved(),
      },
      orderBy: { id: 'asc' },
    })) ||
    (await prisma.sanalPosTanim.findFirst({
      where: { bankaId: bankId, aktif: true, ...notRemoved() },
      orderBy: [{ varsayilan: 'desc' }, { id: 'asc' }],
    }));

  if (!pos) {
    if (!opts?.skipRedirect) {
      const redirectId = await resolveRedirectBankId(bankId);
      if (redirectId != null && redirectId !== bankId) {
        return loadPosForBank(redirectId, { skipRedirect: true });
      }
      // Ortak tanım yok → varsayılan aktif POS (Garanti vb.)
      const fallbackId = await loadDefaultPosBankId(bankId);
      if (fallbackId != null) {
        return loadPosForBank(fallbackId, { skipRedirect: true });
      }
    }
    throw new PosResolveError(
      `${(bank.adi || bank.kisaAdi).trim()}: aktif sanal POS tanımı yok`,
    );
  }

  const creds = mapPos(bank, pos);
  creds.refundPassword = await readRefundPassword(pos.id);
  assertReady(creds);
  return creds;
}

async function findBankIdByHints(hints: string[]): Promise<number | null> {
  const banks = await prisma.banka.findMany({
    where: notRemoved(),
    select: { id: true, adi: true, kisaAdi: true },
  });
  const norms = hints.map(normalizeBankText);
  for (const b of banks) {
    const blob = normalizeBankText(`${b.adi} ${b.kisaAdi}`);
    if (norms.some((h) => h && blob.includes(h))) return b.id;
  }
  return null;
}

/**
 * Kart BIN / banka id → dolu sanal POS + banka URL’leri.
 * Öncelik: bankId → DB BIN kaydı → sabit katalog → varsayılan POS.
 */
export async function resolvePosForPayment(opts: {
  cardDigits: string;
  bankId?: number | null;
}): Promise<PosCredentials> {
  const { isCentralRemoteActive } = await import('../services/binSourceSettingsService.js');
  const centralMode = await isCentralRemoteActive();
  if (opts.bankId != null && Number.isFinite(opts.bankId)) {
    return loadPosForBank(opts.bankId);
  }

  // Api Ayarları › BIN Kayıtları (DB)
  const dbHit = await lookupBinByCard(opts.cardDigits);
  if (dbHit?.bankId != null) {
    return loadPosForBank(dbHit.bankId);
  }
  if (dbHit?.bankName) {
    // Önce panel bankasına ad/takma ad eşleştirmesi (Finansbank → QNB; aktif POS'u olan tercih edilir), olmazsa eski ipucu araması
    const byName = (await resolveBankIdByName(dbHit.bankName)) ?? (await findBankIdByHints([dbHit.bankName]));
    if (byName != null) return loadPosForBank(byName);
  }

  // Merkezi modda yerel sabit BIN kataloğu ve yerel varsayılan POS kullanılmaz.
  if (centralMode) {
    throw new PosResolveError('Merkezi BIN kaydına karşılık gelen kullanılabilir POS bulunamadı');
  }

  const binKey = matchBinKey(opts.cardDigits);
  if (binKey) {
    const bankId = await findBankIdByHints(hintsForKey(binKey));
    if (bankId != null) return loadPosForBank(bankId);
  }

  // Varsayılan aktif POS (ortak / tek POS senaryosu)
  const defaultPos = await prisma.sanalPosTanim.findFirst({
    where: { aktif: true, varsayilan: true, ...notRemoved() },
    orderBy: { id: 'asc' },
  });
  if (defaultPos) return loadPosForBank(defaultPos.bankaId);

  const anyPos = await prisma.sanalPosTanim.findFirst({
    where: { aktif: true, ...notRemoved() },
    orderBy: { id: 'asc' },
  });
  if (anyPos) return loadPosForBank(anyPos.bankaId);

  throw new PosResolveError(
    'Ödeme için aktif sanal POS yok — Banka URL + Sanal POS bilgilerini doldurun',
  );
}
