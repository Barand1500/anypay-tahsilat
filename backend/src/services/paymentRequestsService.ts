import { randomBytes } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { CurrenciesError, resolveCurrencyId } from './currenciesService.js';
import { createPayment, listPaymentBanks, PaymentsError } from './paymentsService.js';
import {
  getCustomerAgreementCode,
  resolveAgreementRates,
  type AgreementRateRow,
  type AgreementSegment,
} from './cardAgreementsService.js';
import { lookupBinByCard } from './binsService.js';
import { getDefaultVirtualPosBrand } from './virtualPosService.js';
import { defaultInstallmentLayout, getAppDefaultsSettings, type InstallmentLayout } from './defaultsService.js';
import { resolveAllowedInstallments } from './installmentPriorityService.js';
import { assertInstallmentsAllowed, UsersError } from './usersService.js';
import {
  parsePayRequestFiles,
  type PayRequestFile,
} from './payRequestFilesService.js';

export class PaymentRequestsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentRequestsError';
  }
}

export type CreatePaymentRequestInput = {
  musteriId: number;
  payType: 'ch' | 'fatura' | 'sabit' | 'serbest';
  amount: number;
  commissionIncluded: boolean;
  installments: number[];
  description: string;
  faturaNo?: string;
  dosya?: string | null;
  kullaniciId: number;
  parabirimiId?: number | null;
};

export type PublicPayView = {
  token: string;
  type: 'ch' | 'fatura' | 'sabit' | 'serbest' | 'diger';
  status: 'pending' | 'paid';
  customerTitle: string;
  /** Sözleşme #musteri*# değişkenleri */
  customerCode: string;
  customerTaxNo: string;
  customerTaxOffice: string;
  customerAddress: string;
  customerPhone: string;
  customerEmail: string;
  amount: number;
  commissionIncluded: boolean;
  description: string;
  installments: number[];
  merchantTitle: string;
  paidAt: string | null;
  files: PayRequestFile[];
  currencyId: string;
  currencySymbol: string;
  currencyShortName: string;
  /** 1 birim = kaç TL (TL için 1) */
  currencyRate: number;
  /** Taksit planı kutu düzeni (yalnızca görünüm) */
  installmentLayout: InstallmentLayout;
  /** Varsayılan Sanal POS banka logosu (kart yokken yer tutucu) */
  posBankName: string | null;
  posBankLogo: string | null;
  posName: string | null;
  /** Ortak Sanal POS — Banka&Taksit logosu için (Halkbank → QNB) */
  posRedirects: Array<{
    sourceBankId: string;
    sourceBankName: string;
    targetBankId: string;
    targetBankName: string;
    targetBankLogoUrl: string;
  }>;
};

export type PayByTokenInput = {
  holder: string;
  tc?: string;
  phone: string;
  cardDigits: string;
  expiry: string;
  cvc: string;
  installment: number;
  amount?: number;
  note?: string;
  clientIp?: string;
};

export type PublicPaymentRequest = {
  id: number;
  token: string;
  type: 'ch' | 'fatura' | 'sabit' | 'serbest' | 'diger';
  status: 'pending' | 'paid';
  customerId: string | null;
  customerTitle: string;
  amount: number;
  commissionIncluded: boolean;
  createdAt: string;
  paidAt: string | null;
  branch: string;
  userId: string;
  userName: string;
  phone: string;
  email: string;
  whatsapp: string;
  description: string;
  installments: number[];
  files: PayRequestFile[];
  currencyId: string;
  currencySymbol: string;
  currencyShortName: string;
  accountTypeId: number | null;
};

function tipFromPayType(payType: 'ch' | 'fatura' | 'sabit' | 'serbest'): number {
  return payType === 'fatura' ? 2 : payType === 'sabit' ? 3 : payType === 'serbest' ? 1 : 0;
}

function payTypeFromTip(tip: number): 'ch' | 'fatura' | 'sabit' | 'serbest' | 'diger' {
  if (tip === 3) return 'sabit';
  if (tip === 2) return 'fatura';
  if (tip === 1) return 'serbest';
  if (tip === 0) return 'ch';
  return 'diger';
}

function makeIstekNo(): string {
  return randomBytes(6).toString('hex');
}

function parseTaksitler(raw: string | null | undefined): number[] {
  if (!raw) return [];
  return raw
    .split(/[,;]+/)
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 12);
}

function notRemoved(): { OR: [{ remove: null }, { remove: false }] } {
  return { OR: [{ remove: null }, { remove: false }] };
}

type Row = {
  id: number;
  parabirimiId: number;
  odemeTipi: number;
  tutar: number;
  komisyonDahil: boolean;
  taksitler: string | null;
  aciklama: string | null;
  dosya: string | null;
  musteriId: number | null;
  tarih: Date;
  odemeZamani: Date | null;
  durum: boolean;
  istekNo: string;
  kullaniciId: number | null;
  subeDepartmanId: number | null;
};

async function hydrate(rows: Row[]): Promise<PublicPaymentRequest[]> {
  const musteriIds = [...new Set(rows.map((r) => r.musteriId).filter((x): x is number => x != null))];
  const userIds = [...new Set(rows.map((r) => r.kullaniciId).filter((x): x is number => x != null))];
  const branchIds = [
    ...new Set(rows.map((r) => r.subeDepartmanId).filter((x): x is number => x != null)),
  ];
  const currencyIds = [...new Set(rows.map((r) => r.parabirimiId).filter((x) => Number.isFinite(x)))];

  const [musteriler, users, branches, currencies] = await Promise.all([
    musteriIds.length
      ? prisma.musteri.findMany({
          where: { id: { in: musteriIds } },
          select: { id: true, unvan: true, telefon: true, eposta: true, cariTipiId: true },
        })
      : Promise.resolve([]),
    userIds.length
      ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, adsoyad: true, email: true },
        })
      : Promise.resolve([]),
    branchIds.length
      ? prisma.subeDepartman.findMany({
          where: { id: { in: branchIds } },
          select: { id: true, adi: true },
        })
      : Promise.resolve([]),
    currencyIds.length
      ? prisma.parabirimi.findMany({
          where: { id: { in: currencyIds } },
          select: { id: true, sembol: true, kisaAdi: true },
        })
      : Promise.resolve([]),
  ]);

  const mMap = new Map(musteriler.map((m) => [m.id, m]));
  const uMap = new Map(users.map((u) => [u.id, u]));
  const bMap = new Map(branches.map((b) => [b.id, b]));
  const cMap = new Map(currencies.map((c) => [c.id, c]));

  return rows.map((r) => {
    const m = r.musteriId != null ? mMap.get(r.musteriId) : undefined;
    const u = r.kullaniciId != null ? uMap.get(r.kullaniciId) : undefined;
    const b = r.subeDepartmanId != null ? bMap.get(r.subeDepartmanId) : undefined;
    const c = cMap.get(r.parabirimiId);
    const phone = (m?.telefon || '').replace(/\D/g, '').slice(-10);
    return {
      id: r.id,
      token: r.istekNo,
      type: payTypeFromTip(r.odemeTipi),
      status: r.durum ? 'paid' : 'pending',
      customerId: r.musteriId != null ? String(r.musteriId) : null,
      customerTitle: (m?.unvan || '—').trim() || '—',
      amount: r.tutar,
      commissionIncluded: r.komisyonDahil,
      createdAt: r.tarih.toISOString(),
      paidAt: r.odemeZamani ? r.odemeZamani.toISOString() : null,
      branch: b?.adi || '—',
      userId: r.kullaniciId != null ? String(r.kullaniciId) : '',
      userName: (u?.adsoyad || u?.email || '—').trim(),
      phone,
      email: (m?.eposta || '').trim().toLowerCase(),
      whatsapp: phone,
      description: (r.aciklama || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      installments: parseTaksitler(r.taksitler),
      files: parsePayRequestFiles(r.dosya),
      currencyId: String(r.parabirimiId),
      currencySymbol: c?.sembol || '₺',
      currencyShortName: c?.kisaAdi || 'TL',
      accountTypeId: m?.cariTipiId ?? null,
    };
  });
}

export async function listPaymentRequests(): Promise<PublicPaymentRequest[]> {
  const rows = await prisma.odemeIstegi.findMany({
    where: notRemoved(),
    orderBy: { tarih: 'desc' },
    take: 2000,
  });
  return hydrate(rows);
}

async function merchantTitle(): Promise<string> {
  const [ayar, iletisim] = await Promise.all([
    prisma.ayarlar.findFirst({ orderBy: { id: 'asc' } }),
    prisma.iletisimBilgileri.findFirst({ orderBy: { id: 'asc' } }),
  ]);
  return (iletisim?.unvan || ayar?.sistemAdi || '').trim() || '—';
}

export async function createPaymentRequest(
  input: CreatePaymentRequestInput,
): Promise<PublicPaymentRequest> {
  if (!Number.isFinite(input.amount) || (input.payType === 'serbest' ? input.amount < 0 : input.amount <= 0)) {
    throw new PaymentRequestsError('Geçerli tutar gerekli');
  }
  if (!input.installments.length) {
    throw new PaymentRequestsError('En az bir taksit seçin');
  }
  if (!Number.isFinite(input.musteriId) || input.musteriId <= 0) {
    throw new PaymentRequestsError('Müşteri seçin');
  }
  const m = await prisma.musteri.findFirst({
    where: { id: input.musteriId, ...notRemoved() },
    select: { id: true },
  });
  if (!m) throw new PaymentRequestsError('Müşteri bulunamadı');

  const user = await prisma.user.findFirst({
    where: { id: input.kullaniciId },
    select: { subeDepartmanId: true },
  });

  let currency;
  try {
    currency = await resolveCurrencyId(input.parabirimiId ?? null);
  } catch (err) {
    if (err instanceof CurrenciesError) throw new PaymentRequestsError(err.message);
    throw err;
  }

  try {
    const allowed = await resolveAllowedInstallments({
      kullaniciId: input.kullaniciId,
      musteriId: input.musteriId,
    });
    assertInstallmentsAllowed(allowed, input.installments);
  } catch (err) {
    if (err instanceof UsersError) throw new PaymentRequestsError(err.message);
    throw err;
  }

  const istekNo = makeIstekNo();
  const now = new Date();
  const row = await prisma.odemeIstegi.create({
    data: {
      parabirimiId: currency.id,
      odemeTipi: tipFromPayType(input.payType),
      tutar: input.amount,
      faturaNo: (input.faturaNo || '').trim() || null,
      komisyonDahil: input.commissionIncluded,
      taksitler: [...new Set(input.installments)].sort((a, b) => a - b).join(','),
      aciklama: input.description.trim() || null,
      dosya: input.dosya ?? null,
      musteriId: input.musteriId,
      tarih: now,
      durum: false,
      istekNo,
      kullaniciId: input.kullaniciId,
      subeDepartmanId: user?.subeDepartmanId ?? null,
      remove: false,
    },
  });

  const [pub] = await hydrate([row]);
  return pub!;
}

export async function getPaymentRequestByToken(token: string): Promise<PublicPayView> {
  const row = await prisma.odemeIstegi.findFirst({
    where: { istekNo: token, ...notRemoved() },
  });
  if (!row) throw new PaymentRequestsError('Ödeme isteği bulunamadı');

  let customerTitle = '—';
  let customerCode = '';
  let customerTaxNo = '';
  let customerTaxOffice = '';
  let customerAddress = '';
  let customerPhone = '';
  let customerEmail = '';

  if (row.musteriId != null) {
    const m = await prisma.musteri.findFirst({
      where: { id: row.musteriId },
      select: {
        unvan: true,
        firmaKodu: true,
        vn: true,
        tc: true,
        pasaportNo: true,
        musteriTipi: true,
        vd: true,
        adres: true,
        telefon: true,
        eposta: true,
      },
    });
    if (m) {
      customerTitle = (m.unvan || '').trim() || '—';
      customerCode = (m.firmaKodu || String(row.musteriId)).trim();
      const tip = m.musteriTipi;
      // 0=gerçek, 1=tüzel, 2=yabancı
      if (tip === 1) {
        customerTaxNo = (m.vn || '').replace(/\D/g, '');
      } else if (tip === 2) {
        customerTaxNo = (m.pasaportNo || m.vn || '').trim();
      } else {
        customerTaxNo = (m.tc || m.vn || '').replace(/\D/g, '') || (m.tc || '').trim();
      }
      if (m.vd != null) {
        const vd = await prisma.vergiDairesi.findFirst({
          where: { id: m.vd },
          select: { adi: true },
        });
        customerTaxOffice = (vd?.adi || '').trim();
      }
      customerAddress = (m.adres || '').trim();
      customerPhone = (m.telefon || '').replace(/\D/g, '').slice(-10);
      customerEmail = (m.eposta || '').trim().toLowerCase();
    }
  }

  const currency = await prisma.parabirimi.findFirst({
    where: { id: row.parabirimiId },
    select: { id: true, sembol: true, kisaAdi: true, kur: true },
  });

  const posBrand = await getDefaultVirtualPosBrand();
  const { listActivePosRedirects } = await import('./commonVirtualPosService.js');
  const posRedirects = await listActivePosRedirects();

  return {
    token: row.istekNo,
    type: payTypeFromTip(row.odemeTipi),
    status: row.durum ? 'paid' : 'pending',
    customerTitle,
    customerCode,
    customerTaxNo,
    customerTaxOffice,
    customerAddress,
    customerPhone,
    customerEmail,
    amount: row.tutar,
    commissionIncluded: row.komisyonDahil,
    description: (row.aciklama || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    installments: parseTaksitler(row.taksitler),
    merchantTitle: await merchantTitle(),
    paidAt: row.odemeZamani ? row.odemeZamani.toISOString() : null,
    files: parsePayRequestFiles(row.dosya),
    currencyId: String(row.parabirimiId),
    currencySymbol: currency?.sembol || '₺',
    currencyShortName: currency?.kisaAdi || 'TL',
    currencyRate: Number(currency?.kur) || 1,
    installmentLayout: await getAppDefaultsSettings()
      .then((d) => d.installmentLayout)
      .catch(() => defaultInstallmentLayout()),
    posBankName: posBrand?.bankName ?? null,
    posBankLogo: posBrand?.bankLogoUrl || null,
    posName: posBrand?.posName ?? null,
    posRedirects,
  };
}

/**
 * Public payment link — taksit planı oranları.
 * Ödeme Al / Taksit Seçenekleri ile aynı: kart BIN bankası (POS değil).
 * POS yalnızca tahsilat geçidi; vade farkı müşteri kart anlaşmasındaki kart bankasına aittir.
 */
export async function getPaymentRequestInstallmentRates(
  token: string,
  input: {
    bin: string;
    amount?: number;
    /** Frontend detectBank — BIN eşleşmezse yedek */
    bankId?: number | null;
    bankName?: string | null;
  },
): Promise<AgreementRateRow[]> {
  const row = await prisma.odemeIstegi.findFirst({
    where: { istekNo: token, ...notRemoved() },
  });
  if (!row) throw new PaymentRequestsError('Ödeme isteği bulunamadı');
  if (row.durum) throw new PaymentRequestsError('Bu ödeme isteği zaten ödendi');
  if (row.musteriId == null) throw new PaymentRequestsError('Ödeme isteğine müşteri bağlı değil');

  const tip = payTypeFromTip(row.odemeTipi);
  const variableAmount = tip === 'serbest' && row.tutar <= 0;
  const amount = variableAmount ? input.amount : row.tutar;
  if (!Number.isFinite(amount) || amount == null || amount <= 0 || amount > 999999999.99 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
    throw new PaymentRequestsError('Geçerli bir tutar girin');
  }

  const cardBank = await lookupBinByCard(input.bin);
  const bankId =
    cardBank?.bankId ??
    (input.bankId != null && Number.isFinite(input.bankId) ? input.bankId : null);
  const bankName =
    (cardBank?.bankName || '').trim() ||
    (input.bankName || '').trim() ||
    null;

  if (bankId == null && !bankName) {
    return [];
  }

  const agreementCode = await getCustomerAgreementCode(row.musteriId);
  // Ödeme Al ile aynı: BIN Tür (bireysel/ticari); sabit tutar serbest pakete zorlanmaz
  const segment = cardBank?.segment ?? 'bireysel';
  const rates = await resolveAgreementRates({
    agreementCode,
    bankId,
    bankName,
    segment,
    amount,
  });

  const configured = parseTaksitler(row.taksitler);
  const allowed = configured.length ? configured : [1];
  const rows = rates.rows.filter((rate) => allowed.includes(rate.n));
  if (allowed.includes(1) && !rows.some((rate) => rate.n === 1)) {
    rows.unshift({
      n: 1,
      plusN: 0,
      commissionPct: 0,
      installmentAmount: amount,
      totalAmount: amount,
      minLimit: 0,
      collectionDay: '0',
      blockDay: '0',
    });
  }
  return rows;
}

/**
 * Public — Ödeme Al / Hızlı Ödeme ile aynı mantık:
 * müşteri kart anlaşması oranları, banka bazlı tam tablo.
 * İzinli taksit filtresi frontend’de (allowedInstallments) yapılır.
 */
export async function getPaymentRequestInstallmentCompare(
  token: string,
  input: { amount?: number },
): Promise<{
  banks: { id: string; name: string; logo: string }[];
  rowsBySegment: Record<AgreementSegment, Record<string, AgreementRateRow[]>>;
  availableSegments: AgreementSegment[];
}> {
  const row = await prisma.odemeIstegi.findFirst({
    where: { istekNo: token, ...notRemoved() },
  });
  if (!row) throw new PaymentRequestsError('Ödeme isteği bulunamadı');
  if (row.durum) throw new PaymentRequestsError('Bu ödeme isteği zaten ödendi');
  if (row.musteriId == null) throw new PaymentRequestsError('Ödeme isteğine müşteri bağlı değil');

  const tip = payTypeFromTip(row.odemeTipi);
  const variableAmount = tip === 'serbest' && row.tutar <= 0;
  const amount = variableAmount ? input.amount : row.tutar;
  if (
    !Number.isFinite(amount) ||
    amount == null ||
    amount <= 0 ||
    amount > 999999999.99 ||
    Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001
  ) {
    throw new PaymentRequestsError('Geçerli bir tutar girin');
  }

  const agreementCode = await getCustomerAgreementCode(row.musteriId);
  // Yönlendirilen kaynak bankalar (DenizBank/TEB → Garanti) listede görünmez
  const banks = await listPaymentBanks({ excludeRedirectedSources: true });

  const rowsBySegment: Record<AgreementSegment, Record<string, AgreementRateRow[]>> = {
    tumu: {},
    bireysel: {},
    ticari: {},
  };
  const segmentSet = new Set<AgreementSegment>();

  await Promise.all(
    banks.map(async (bank) => {
      const bankId = Number(bank.id);
      try {
        const data = await resolveAgreementRates({
          agreementCode,
          bankId: Number.isFinite(bankId) ? bankId : null,
          bankName: bank.name,
          segment: 'tumu',
          amount,
          allowAllFallback: false,
          defaultPosFallback: false,
        });
        for (const key of ['tumu', 'bireysel', 'ticari'] as const) {
          const src = data.rowsBySegment?.[key] ?? (key === 'tumu' ? data.rows ?? [] : []);
          rowsBySegment[key][bank.id] = src;
        }
        data.availableSegments?.forEach((s) => segmentSet.add(s));
      } catch {
        for (const key of ['tumu', 'bireysel', 'ticari'] as const) {
          rowsBySegment[key][bank.id] = [];
        }
      }
    }),
  );

  // Oranı olmayan bankaları listeden çıkar (panel modal ile aynı görünüm)
  const banksWithRows = banks.filter((bank) =>
    (['tumu', 'bireysel', 'ticari'] as const).some(
      (key) => (rowsBySegment[key][bank.id] ?? []).length > 0,
    ),
  );

  const availableSegments = (['tumu', 'bireysel', 'ticari'] as const).filter((k) =>
    segmentSet.has(k),
  );
  return { banks: banksWithRows, rowsBySegment, availableSegments };
}

export async function payPaymentRequestByToken(
  token: string,
  input: PayByTokenInput,
): Promise<{
  odemeNo: string;
  amount: number;
  status?: string;
  threeD?: { actionUrl: string; method: 'POST'; fields: Record<string, string> };
}> {
  const row = await prisma.odemeIstegi.findFirst({
    where: { istekNo: token, ...notRemoved() },
  });
  if (!row) throw new PaymentRequestsError('Ödeme isteği bulunamadı');
  if (row.durum) throw new PaymentRequestsError('Bu ödeme isteği zaten ödendi');
  if (row.musteriId == null) {
    throw new PaymentRequestsError('Ödeme isteğine müşteri bağlı değil');
  }

  const allowed = parseTaksitler(row.taksitler);
  const taksitOpts = allowed.length ? allowed : [1];
  if (!taksitOpts.includes(input.installment)) {
    throw new PaymentRequestsError('Geçersiz taksit seçimi');
  }

  const tip = payTypeFromTip(row.odemeTipi);
  const payType = tip === 'fatura' ? 'fatura' : tip === 'serbest' || tip === 'sabit' ? 'serbest' : 'ch';
  const variableAmount = tip === 'serbest' && row.tutar <= 0;
  const amount = variableAmount ? input.amount : row.tutar;
  if (!Number.isFinite(amount) || amount == null || amount <= 0 || amount > 999999999.99 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
    throw new PaymentRequestsError('Geçerli bir tutar girin');
  }
  const kullaniciId = row.kullaniciId ?? 0;
  if (!kullaniciId) throw new PaymentRequestsError('Ödeme isteği kullanıcı bilgisi eksik');

  let payment;
  try {
    payment = await createPayment({
      musteriId: row.musteriId,
      payType,
      amount,
      commissionIncluded: row.komisyonDahil,
      holder: input.holder,
      tc: input.tc,
      phone: input.phone,
      cardDigits: input.cardDigits,
      expiry: input.expiry,
      cvc: input.cvc,
      installment: input.installment,
      note: input.note || (row.aciklama || '').replace(/<[^>]+>/g, ' ').trim() || undefined,
      kullaniciId,
      parabirimiId: row.parabirimiId,
      istekNo: row.istekNo,
      clientIp: input.clientIp,
    });
  } catch (err) {
    if (err instanceof PaymentsError) throw err;
    throw err;
  }

  // 3DS beklerken istek henüz “ödendi” değil — handleThreeDCallback işaretler
  if (payment.status !== 'pending_3d') {
    const now = new Date();
    await prisma.odemeIstegi.update({
      where: { id: row.id },
      data: { durum: true, odemeZamani: now, tutar: amount },
    });
  } else if (variableAmount) {
    await prisma.odemeIstegi.update({ where: { id: row.id }, data: { tutar: amount } });
  }

  return {
    odemeNo: payment.odemeNo,
    amount: payment.amount,
    status: payment.status,
    threeD: payment.threeD,
  };
}

export async function softDeletePaymentRequest(id: number): Promise<void> {
  const row = await prisma.odemeIstegi.findFirst({
    where: { id, ...notRemoved() },
    select: { id: true },
  });
  if (!row) throw new PaymentRequestsError('Ödeme isteği bulunamadı');
  await prisma.odemeIstegi.update({
    where: { id },
    data: { remove: true },
  });
}

export async function getPaymentRequest(id: number): Promise<PublicPaymentRequest> {
  const row = await prisma.odemeIstegi.findFirst({
    where: { id, ...notRemoved() },
  });
  if (!row) throw new PaymentRequestsError('Ödeme isteği bulunamadı');
  const [pub] = await hydrate([row]);
  return pub!;
}

export type UpdatePaymentRequestInput = {
  payType: 'ch' | 'fatura' | 'sabit' | 'serbest';
  amount: number;
  commissionIncluded: boolean;
  installments: number[];
  description: string;
  faturaNo?: string;
  dosya?: string | null;
  parabirimiId?: number | null;
};

export async function updatePaymentRequest(
  id: number,
  input: UpdatePaymentRequestInput,
): Promise<PublicPaymentRequest> {
  if (!Number.isFinite(input.amount) || (input.payType === 'serbest' ? input.amount < 0 : input.amount <= 0)) {
    throw new PaymentRequestsError('Geçerli tutar gerekli');
  }
  if (!input.installments.length) {
    throw new PaymentRequestsError('En az bir taksit seçin');
  }
  const existing = await prisma.odemeIstegi.findFirst({
    where: { id, ...notRemoved() },
    select: { id: true, durum: true, kullaniciId: true, musteriId: true },
  });
  if (!existing) throw new PaymentRequestsError('Ödeme isteği bulunamadı');
  if (existing.durum) throw new PaymentRequestsError('Ödenmiş istek düzenlenemez');

  if (existing.kullaniciId != null) {
    try {
      const allowed = await resolveAllowedInstallments({
        kullaniciId: existing.kullaniciId,
        musteriId: existing.musteriId,
      });
      assertInstallmentsAllowed(allowed, input.installments);
    } catch (err) {
      if (err instanceof UsersError) throw new PaymentRequestsError(err.message);
      throw err;
    }
  }

  let currencyId: number | undefined;
  if (input.parabirimiId != null) {
    try {
      const currency = await resolveCurrencyId(input.parabirimiId);
      currencyId = currency.id;
    } catch (err) {
      if (err instanceof CurrenciesError) throw new PaymentRequestsError(err.message);
      throw err;
    }
  }

  await prisma.odemeIstegi.update({
    where: { id },
    data: {
      ...(currencyId != null ? { parabirimiId: currencyId } : {}),
      odemeTipi: tipFromPayType(input.payType),
      tutar: input.amount,
      faturaNo: (input.faturaNo || '').trim() || null,
      komisyonDahil: input.commissionIncluded,
      taksitler: [...new Set(input.installments)].sort((a, b) => a - b).join(','),
      aciklama: input.description.trim() || null,
      dosya: input.dosya ?? null,
    },
  });

  return getPaymentRequest(id);
}

export async function emailPaymentRequest(
  id: number,
): Promise<{ to: string; emailSent: boolean }> {
  const pub = await getPaymentRequest(id);
  const to = pub.email.trim();
  if (!to) throw new PaymentRequestsError('Müşteri e-postası yok');
  if (pub.status === 'paid') throw new PaymentRequestsError('Bu istek zaten ödenmiş');

  const { sendPaymentRequestMail } = await import('../lib/mail.js');
  const { absolutePayRequestFile } = await import('./payRequestFilesService.js');
  const base =
    process.env.PUBLIC_APP_URL?.replace(/\/$/, '') || 'https://tahsilat.anypay.com.tr';
  const payUrl = `${base}/pay/${encodeURIComponent(pub.token)}`;

  const fileLinks = pub.files.map((f) => ({
    name: f.name,
    url: f.url.startsWith('http') ? f.url : `${base}${f.url.startsWith('/') ? '' : '/'}${f.url}`,
  }));
  const attachments = pub.files
    .map((f) => {
      try {
        return { filename: f.name, path: absolutePayRequestFile(f.path) };
      } catch {
        return null;
      }
    })
    .filter((x): x is { filename: string; path: string } => x != null);

  try {
    await sendPaymentRequestMail({
      to,
      customerTitle: pub.customerTitle,
      amount: pub.amount,
      description: pub.description,
      payUrl,
      commissionIncluded: pub.commissionIncluded,
      currencySymbol: pub.currencySymbol,
      files: fileLinks,
      attachments,
    });
    const { recordSendHistory } = await import('./sendHistoryService.js');
    const amountStr = pub.amount.toLocaleString('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const contentLines = [
      pub.amount > 0 ? `Ödeme isteği — ${amountStr} ${pub.currencySymbol}` : 'Ödeme isteği — Serbest Tutar',
      pub.commissionIncluded ? 'Komisyon dahil' : 'Komisyon hariç',
      pub.description ? `Açıklama: ${pub.description.slice(0, 200)}` : '',
      `Link: ${payUrl}`,
      ...(fileLinks.length
        ? ['Ekler:', ...fileLinks.map((f) => `- ${f.name}: ${f.url}`)]
        : []),
    ].filter(Boolean);
    await recordSendHistory({
      musteriId: pub.customerId ? Number(pub.customerId) : null,
      type: 'email',
      recipient: to,
      content: contentLines.join('\n'),
      kaynak: 'odeme_istegi',
      refId: id,
      basarili: true,
    });
    return { to, emailSent: true };
  } catch (err) {
    console.error('[payment-request-mail]', err);
    return { to, emailSent: false };
  }
}

/**
 * Ödeme isteği WhatsApp.
 * Entegrasyon aktifse Meta Cloud API; değilse istemci wa.me açar (method: 'wa.me').
 */
export async function whatsappPaymentRequest(id: number): Promise<{
  method: 'api' | 'wa.me';
  to: string;
  text?: string;
  whatsappSent: boolean;
  error?: string;
}> {
  const pub = await getPaymentRequest(id);
  const to = (pub.whatsapp || pub.phone || '').trim();
  if (!to) throw new PaymentRequestsError('Müşteri WhatsApp / telefonu yok');
  if (pub.status === 'paid') throw new PaymentRequestsError('Bu istek zaten ödenmiş');

  const base =
    process.env.PUBLIC_APP_URL?.replace(/\/$/, '') || 'https://tahsilat.anypay.com.tr';
  const payUrl = `${base}/pay/${encodeURIComponent(pub.token)}`;
  const amountStr = pub.amount.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const lines = [
    'Merhaba, ödeme isteğiniz hazır:',
    payUrl,
    pub.amount > 0
      ? `Tutar: ${amountStr} ${pub.currencySymbol || '₺'}`
      : 'Tutar: Ödeme sırasında belirlenecek',
  ];
  if (pub.files?.length) {
    lines.push('', 'Ekler:');
    for (const f of pub.files) {
      const url = f.url.startsWith('http')
        ? f.url
        : `${base}${f.url.startsWith('/') ? '' : '/'}${f.url}`;
      lines.push(`• ${f.name}`, `  ${url}`);
    }
  }
  const text = lines.join('\n');

  const { isWhatsappIntegrationActive, sendWhatsappText, normalizeWhatsappTo } =
    await import('./whatsappSettingsService.js');

  if (!(await isWhatsappIntegrationActive())) {
    return { method: 'wa.me', to, text, whatsappSent: false };
  }

  try {
    const result = await sendWhatsappText(to, text);
    const { recordSendHistory } = await import('./sendHistoryService.js');
    await recordSendHistory({
      musteriId: pub.customerId ? Number(pub.customerId) : null,
      type: 'whatsapp',
      recipient: result.to,
      content: text,
      kaynak: 'odeme_istegi',
      refId: id,
      basarili: true,
    });
    return { method: 'api', to: result.to, whatsappSent: true };
  } catch (err) {
    const { SettingsError } = await import('./settingsService.js');
    const msg =
      err instanceof SettingsError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'WhatsApp gönderilemedi';
    console.error('[payment-request-whatsapp]', err);
    return {
      method: 'api',
      to: normalizeWhatsappTo(to),
      whatsappSent: false,
      error: msg,
    };
  }
}

/** Ödeme isteği SMS (NetGSM / MutluCell) */
export async function smsPaymentRequest(
  id: number,
): Promise<{ to: string; smsSent: boolean; error?: string }> {
  const pub = await getPaymentRequest(id);
  const to = pub.phone.trim();
  if (!to) throw new PaymentRequestsError('Müşteri telefonu yok');
  if (pub.status === 'paid') throw new PaymentRequestsError('Bu istek zaten ödenmiş');

  const base =
    process.env.PUBLIC_APP_URL?.replace(/\/$/, '') || 'https://tahsilat.anypay.com.tr';
  const payUrl = `${base}/pay/${encodeURIComponent(pub.token)}`;
  const amountStr = pub.amount.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  // SMS kapıları ₺ / € / $ gibi sembolleri ? yapar — kısa kod kullan
  const currencyCode = smsCurrencyLabel(pub.currencySymbol, pub.currencyShortName);
  const desc = smsPlainText(pub.description).slice(0, 80);
  const lines = [
    'Guzel Teknoloji',
    'Odeme isteginiz hazir.',
    pub.amount > 0 ? `Tutar: ${amountStr} ${currencyCode}` : 'Tutar: Odeme sirasinda belirlenecek',
    pub.commissionIncluded ? 'Komisyon dahil' : null,
    desc || null,
    `Odeme: ${payUrl}`,
  ].filter(Boolean) as string[];
  const message = lines.join('\n');

  try {
    const { dispatchSms } = await import('./smsSettingsService.js');
    const { SettingsError } = await import('./settingsService.js');
    const result = await dispatchSms(to, message);
    const { recordSendHistory } = await import('./sendHistoryService.js');
    await recordSendHistory({
      musteriId: pub.customerId ? Number(pub.customerId) : null,
      type: 'sms',
      recipient: result.to,
      content: message,
      kaynak: 'odeme_istegi',
      refId: id,
      basarili: true,
    });
    return { to: result.to, smsSent: true };
  } catch (err) {
    const { SettingsError } = await import('./settingsService.js');
    const msg =
      err instanceof SettingsError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'SMS gönderilemedi';
    console.error('[payment-request-sms]', err);
    return { to, smsSent: false, error: msg };
  }
}

/** SMS için para birimi — sembol yerine TL/USD… */
function smsCurrencyLabel(symbol?: string, shortName?: string): string {
  const s = (shortName || '').trim().toUpperCase();
  if (s === 'TRY' || s === 'TL' || !s) {
    const sym = (symbol || '').trim();
    if (!sym || sym === '₺' || sym === 'TL' || sym === 'TRY') return 'TL';
  }
  if (s) return s;
  const sym = (symbol || '').trim();
  if (sym === '₺') return 'TL';
  if (sym === '$') return 'USD';
  if (sym === '€') return 'EUR';
  if (sym === '£') return 'GBP';
  // Bilinmeyen sembolü at — ? olmasın
  if (/^[A-Za-z]{2,4}$/.test(sym)) return sym.toUpperCase();
  return 'TL';
}

/** HTML entity / etiket temizle — &nbsp; vb. SMS’e sızmasın */
function smsPlainText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = Number.parseInt(h, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
