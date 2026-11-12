import { strToU8, zipSync } from 'fflate';
import { TX_STATUS_LABEL, type Transaction } from './transactionTypes';

/** Dışa aktarma sütunları: Tarih · Saat · İşlem No · Banka · Taksit · Tutar · Komisyon · Toplam · Müşteri Adı · Durum · Arşiv */
export const TX_EXPORT_HEADER = [
  'Tarih',
  'Saat',
  'İşlem No',
  'Banka',
  'Taksit',
  'Tutar',
  'Komisyon',
  'Toplam',
  'Müşteri Adı',
  'Durum',
  'Arşiv',
] as const;

const pad = (n: number) => String(n).padStart(2, '0');

function dateParts(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '', time: '' };
  const day = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  return {
    date: `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 1 → "1,00" · 35100 → "35.100,00" */
function money(n: number): string {
  return round2(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

type ExportRow = {
  date: string;
  time: string;
  no: string;
  bank: string;
  installments: number;
  amount: number;
  commission: number;
  total: number;
  customer: string;
  status: string;
  archived: string;
};

function toRows(list: Transaction[]): ExportRow[] {
  return list.map((t) => {
    const { date, time } = dateParts(t.at);
    return {
      date,
      time,
      no: t.id,
      bank: t.bankName,
      installments: t.installments,
      amount: round2(t.amount),
      commission: round2(t.commission),
      // Kalan toplam = Tutar − Komisyon
      total: round2(t.amount - t.commission),
      customer: t.customerTitle,
      status: TX_STATUS_LABEL[t.status],
      archived: t.archived ? 'Evet' : 'Hayır',
    };
  });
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

/** CSV — tutarlar "1,00" biçiminde yazılır */
export function exportTransactionsCsv(list: Transaction[]) {
  const body = toRows(list).map((r) => [
    r.date,
    r.time,
    r.no,
    r.bank,
    String(r.installments),
    money(r.amount),
    money(r.commission),
    money(r.total),
    r.customer,
    r.status,
    r.archived,
  ]);
  const csv = [[...TX_EXPORT_HEADER], ...body]
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'))
    .join('\r\n');
  download('﻿' + csv, 'text/csv;charset=utf-8', 'hareketler.csv');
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
 * Gerçek .xlsx — tutar sütunları sayıdır ve "#,##0.00" biçiminde görünür (1,00 · 35.100,00),
 * Excel'de toplanabilir. Taksit tam sayıdır.
 */
export function exportTransactionsXlsx(list: Transaction[]) {
  const rows = toRows(list);
  const headerCells = TX_EXPORT_HEADER.map((h, i) => text(`${columnName(i)}1`, h, 1)).join('');
  const bodyRows = rows
    .map((r, idx) => {
      const n = idx + 2;
      const cells = [
        text(`A${n}`, r.date),
        text(`B${n}`, r.time),
        text(`C${n}`, r.no),
        text(`D${n}`, r.bank),
        num(`E${n}`, r.installments),
        num(`F${n}`, r.amount, 2),
        num(`G${n}`, r.commission, 2),
        num(`H${n}`, r.total, 2),
        text(`I${n}`, r.customer),
        text(`J${n}`, r.status),
        text(`K${n}`, r.archived),
      ].join('');
      return `<row r="${n}">${cells}</row>`;
    })
    .join('');
  const last = Math.max(1, rows.length + 1);
  const widths = [18, 11, 18, 34, 8, 16, 14, 16, 30, 12, 8];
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
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Hareketler" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    // stil 0 normal · 1 başlık · 2 sayı (numFmtId 4 = #,##0.00)
    'xl/styles.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2563EB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData><row r="1">${headerCells}</row>${bodyRows}</sheetData><autoFilter ref="A1:K${last}"/></worksheet>`,
    ),
  };

  download(
    zipSync(files, { level: 6 }) as BlobPart,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'hareketler.xlsx',
  );
}
