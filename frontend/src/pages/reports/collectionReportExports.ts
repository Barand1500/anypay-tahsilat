import { strToU8, zipSync } from 'fflate';
import { netOf, type CollectionRow } from './collectionReportTypes';

/** Tahsilat Raporu dışa aktarma sütunları */
export const COLLECTION_EXPORT_HEADER = [
  'Ödeme Tarihi',
  'Tahsil Tarihi',
  'İşlem Numarası',
  'Banka',
  'Taksit Sayısı',
  'Tutar',
  'Komisyon',
  'Toplam',
  'Müşteri',
] as const;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 2026-10-21 → 21.10.2026 */
function dayShort(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso || '';
}

/** 1 → "1,00" · 35100 → "35.100,00" */
function money(n: number): string {
  return round2(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

type Line = {
  paymentDate: string;
  collectionDate: string;
  no: string;
  bank: string;
  installments: number;
  amount: number;
  commission: number;
  total: number;
  customer: string;
};

function toLines(list: CollectionRow[]): Line[] {
  return list.map((r) => ({
    paymentDate: dayShort(r.paymentDate),
    collectionDate: dayShort(r.collectionDate),
    // Özet / Günlük satırlarında işlem ve müşteri yok
    no: r.transactionNo || '',
    bank: r.bankName,
    installments: r.installments > 0 ? r.installments : 0,
    amount: round2(r.amount),
    commission: round2(r.commission),
    // Toplam = Tutar − Komisyon
    total: round2(netOf(r)),
    customer: r.customerName || '',
  }));
}

function download(data: BlobPart, type: string, filename: string) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function exportCollectionCsv(list: CollectionRow[], fileSuffix: string) {
  const body = toLines(list).map((l) => [
    l.paymentDate,
    l.collectionDate,
    l.no,
    l.bank,
    l.installments > 0 ? String(l.installments) : '',
    money(l.amount),
    money(l.commission),
    money(l.total),
    l.customer,
  ]);
  const csv = [[...COLLECTION_EXPORT_HEADER], ...body]
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'))
    .join('\r\n');
  download('﻿' + csv, 'text/csv;charset=utf-8', `tahsilat-raporu-${fileSuffix}.csv`);
}

function xmlEscape(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnName(index: number): string {
  let value = index + 1;
  let result = '';
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
}

const text = (ref: string, value: unknown, style = 0) =>
  `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
const num = (ref: string, value: number, style = 0) => `<c r="${ref}" s="${style}"><v>${value}</v></c>`;

/**
 * Gerçek .xlsx — Tutar / Komisyon / Toplam sayıdır ve "#,##0.00" biçiminde görünür (1,00 · 35.100,00).
 */
export function exportCollectionXlsx(list: CollectionRow[], fileSuffix: string) {
  const lines = toLines(list);
  const headerCells = COLLECTION_EXPORT_HEADER.map((h, i) => text(`${columnName(i)}1`, h, 1)).join('');
  const bodyRows = lines
    .map((l, idx) => {
      const n = idx + 2;
      const cells = [
        text(`A${n}`, l.paymentDate),
        text(`B${n}`, l.collectionDate),
        text(`C${n}`, l.no),
        text(`D${n}`, l.bank),
        l.installments > 0 ? num(`E${n}`, l.installments) : text(`E${n}`, ''),
        num(`F${n}`, l.amount, 2),
        num(`G${n}`, l.commission, 2),
        num(`H${n}`, l.total, 2),
        text(`I${n}`, l.customer),
      ].join('');
      return `<row r="${n}">${cells}</row>`;
    })
    .join('');
  const last = Math.max(1, lines.length + 1);
  const widths = [16, 16, 18, 22, 14, 16, 14, 16, 36];
  const cols = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Tahsilat Raporu" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    // stil 0 normal · 1 başlık · 2 sayı (numFmtId 4 = #,##0.00)
    'xl/styles.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2563EB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData><row r="1">${headerCells}</row>${bodyRows}</sheetData><autoFilter ref="A1:I${last}"/></worksheet>`,
    ),
  };

  download(
    zipSync(files, { level: 6 }) as BlobPart,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    `tahsilat-raporu-${fileSuffix}.xlsx`,
  );
}
