/**
 * exportUtils.js
 * Zero-dependency, formula-injection-safe data export helpers for PARUAY POS:
 *   - CSV (UTF-8 BOM, Excel Thai-friendly)
 *   - Excel SpreadsheetML (.xls) with multi-sheet support (สินค้า / รายการขาย / ค่าใช้จ่าย)
 *   - JSON backup helper
 *
 * SECURITY: Neutralizes spreadsheet formula injection (=, +, -, @ prefixes)
 * so malicious product names or notes cannot execute formulas when opened in Excel/Sheets.
 */

import { bahtToSatang, satangToBaht } from './money.js';

export function sanitizeSpreadsheetCell(value) {
  const raw = String(value ?? '');
  return /^[\s\p{Cc}\p{Cf}]*[=+@-]/u.test(raw) ? "'" + raw : raw;
}

function escapeCsvCell(value) {
  return '"' + sanitizeSpreadsheetCell(value).replaceAll('"', '""') + '"';
}

function escapeXml(value) {
  return sanitizeSpreadsheetCell(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function buildProductsCsv(products = []) {
  const header = ['รหัสสินค้า', 'บาร์โค้ด', 'ชื่อสินค้า', 'หมวดหมู่', 'หน่วยฐาน', 'ราคาทุน(บาท)', 'ราคาขาย(บาท)', 'สต็อกคงเหลือ', 'จุดเตือนใกล้หมด', 'เปิดขาย'];
  const rows = products.map((p) =>
    [
      p.id || '',
      p.barcode || '',
      p.name || '',
      p.categoryId || '',
      p.baseUnit || p.unit || 'ชิ้น',
      Number(p.costPrice || 0).toFixed(2),
      Number(p.sellPrice || 0).toFixed(2),
      Number(p.stock || 0),
      Number(p.minStockAlert || 0),
      p.active === false ? 'พักขาย' : 'ขายปกติ',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function buildSalesCsv(salesHistory = []) {
  const header = ['เลขที่บิล', 'วันที่เวลา', 'ผู้ขาย', 'สถานะ', 'วิธีชำระ', 'ยอดรวม(บาท)', 'ต้นทุนขาย(บาท)', 'กำไรขั้นต้น(บาท)', 'สถานะซิงก์'];
  const rows = salesHistory.map((s) => {
    const dt = s.createdAt ? new Date(s.createdAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) : '';
    const method =
      s.paymentMethod === 'cash'
        ? 'เงินสด'
        : s.paymentMethod === 'split'
        ? 'แบ่งจ่าย'
        : s.paymentMethod === 'credit'
        ? 'ลงเชื่อ'
        : 'สแกน QR';
    const totalSat = s.totalSatang ?? bahtToSatang(s.total || 0);
    const cogsSat = s.cogsSatang ?? 0;
    return [
      s.billNumber || '',
      dt,
      s.cashierName || '',
      s.status || 'completed',
      method,
      satangToBaht(totalSat).toFixed(2),
      satangToBaht(cogsSat).toFixed(2),
      satangToBaht(totalSat - cogsSat).toFixed(2),
      s.idempotencyKey || '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

function buildWorksheetXml(sheetName, headers, rows) {
  const safeName = escapeXml(sheetName.slice(0, 31));
  const xmlRow = (cells, isHeader = false) =>
    '<Row>' +
    cells
      .map((c) => {
        const isNum = !isHeader && typeof c === 'number' && Number.isFinite(c);
        const type = isNum ? 'Number' : 'String';
        const val = isNum ? String(c) : escapeXml(c);
        return `<Cell><Data ss:Type="${type}">${val}</Data></Cell>`;
      })
      .join('') +
    '</Row>';

  return (
    `<Worksheet ss:Name="${safeName}"><Table>` +
    xmlRow(headers, true) +
    rows.map((r) => xmlRow(r, false)).join('') +
    `</Table></Worksheet>`
  );
}

/**
 * Multi-sheet Excel-compatible XML SpreadsheetML (.xls) builder.
 * Opens cleanly in Microsoft Excel, LibreOffice Calc, and Google Sheets with Thai UTF-8 intact.
 */
export function buildStoreExcelXml({ products = [], salesHistory = [], expenses = [] }) {
  const prodRows = products.map((p) => [
    String(p.barcode || ''),
    String(p.name || ''),
    String(p.baseUnit || p.unit || 'ชิ้น'),
    Number(p.costPrice || 0),
    Number(p.sellPrice || 0),
    Number(p.stock || 0),
    p.active === false ? 'พักขาย' : 'ขายปกติ',
  ]);

  const saleRows = salesHistory.map((s) => {
    const totalSat = s.totalSatang ?? bahtToSatang(s.total || 0);
    const cogsSat = s.cogsSatang ?? 0;
    return [
      String(s.billNumber || ''),
      s.createdAt ? new Date(s.createdAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) : '',
      String(s.cashierName || ''),
      String(s.status || 'completed'),
      String(s.paymentMethod || ''),
      satangToBaht(totalSat),
      satangToBaht(cogsSat),
      satangToBaht(totalSat - cogsSat),
    ];
  });

  const expRows = expenses.map((e) => [
    String(e.expenseDate || ''),
    String(e.category || ''),
    String(e.description || ''),
    Number(e.amount ?? satangToBaht(e.amountSatang || 0)),
  ]);

  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<?mso-application progid="Excel.Sheet"?>' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"' +
    ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
    buildWorksheetXml('สินค้า', ['บาร์โค้ด', 'ชื่อสินค้า', 'หน่วยฐาน', 'ราคาทุน', 'ราคาขาย', 'สต็อกคงเหลือ', 'สถานะ'], prodRows) +
    buildWorksheetXml('รายการขาย', ['เลขที่บิล', 'วันที่เวลา', 'ผู้ขาย', 'สถานะ', 'วิธีชำระ', 'ยอดรวม', 'ต้นทุน', 'กำไรขั้นต้น'], saleRows) +
    buildWorksheetXml('ค่าใช้จ่าย', ['วันที่', 'หมวด', 'รายละเอียด', 'จำนวนเงิน'], expRows) +
    '</Workbook>'
  );
}

export function triggerTextDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
