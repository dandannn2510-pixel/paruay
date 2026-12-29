/**
 * money.js
 * Exact integer Satang monetary arithmetic (100 satang = 1.00 THB)
 * and Asia/Bangkok timezone reporting helpers.
 * NEVER uses raw floating-point arithmetic for financial totals or change.
 */

export const BANGKOK_TZ = 'Asia/Bangkok';

/**
 * Convert Baht (number or string) to integer Satang.
 * Example: 19.99 -> 1999, 0.1 + 0.2 -> 30
 */
export function bahtToSatang(amount) {
  if (amount === null || amount === undefined || amount === '') return 0;
  const num = typeof amount === 'number' ? amount : Number(String(amount).replace(/,/g, '').trim());
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

/**
 * Convert integer Satang to exact Baht number (2 decimal places).
 */
export function satangToBaht(satang) {
  const s = Math.round(Number(satang) || 0);
  return s / 100;
}

/**
 * Format Baht amount for Thai retail display with tabular digits.
 */
export function formatBaht(baht, { showSymbol = false, decimals = 2 } = {}) {
  const num = satangToBaht(bahtToSatang(baht));
  const formatted = num.toLocaleString('th-TH', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return showSymbol ? `${formatted} ฿` : formatted;
}

/**
 * Format Satang integer directly for Thai retail display.
 */
export function formatSatang(satang, options = {}) {
  return formatBaht(satangToBaht(satang), options);
}

/**
 * Calculate line total in Satang from unit price (Satang) and quantity (supports weights to 4 decimals).
 * Optional per-line discount in Satang.
 */
export function calcLineTotalSatang(unitPriceSatang, qty, itemDiscountSatang = 0) {
  const price = Math.round(Number(unitPriceSatang) || 0);
  const quantity = Number(qty) || 0;
  if (quantity <= 0 || price <= 0) return 0;
  // Scale quantity by 10000 (tenth of a gram) to avoid float error
  const scaledQty = Math.round(quantity * 10000);
  const gross = Math.round((price * scaledQty) / 10000);
  const discount = Math.max(0, Math.round(Number(itemDiscountSatang) || 0));
  return Math.max(0, gross - discount);
}

/**
 * Calculate weighted purchase:
 * Example: Pork 160 THB/kg, customer buys 50 THB -> 50 / 160 = 0.3125 kg (312.5 g)
 * Precision options:
 *   - gramPrecision: 0.1 (allows 312.5g = 0.3125 kg), 1 (nearest gram = 0.313 kg), 5 (5g scale), 10 (10g scale)
 */
export function calcWeightFromBudget(budgetBaht, pricePerKgBaht, gramStep = 0.5) {
  const budgetSatang = bahtToSatang(budgetBaht);
  const priceSatang = bahtToSatang(pricePerKgBaht);
  if (budgetSatang <= 0 || priceSatang <= 0) {
    return { weightKg: 0, weightGrams: 0, exactGrams: 0, finalTotalSatang: 0 };
  }
  const exactGrams = (budgetSatang * 1000) / priceSatang;
  const roundedGrams =
    gramStep > 0 ? Math.round(exactGrams / gramStep) * gramStep : Number(exactGrams.toFixed(1));
  const weightKg = Number((roundedGrams / 1000).toFixed(4));
  return {
    weightKg,
    weightGrams: Number(roundedGrams.toFixed(1)),
    exactGrams: Number(exactGrams.toFixed(2)),
    finalTotalSatang: budgetSatang,
  };
}

/**
 * Calculate price from weight (kg) and price per kg (Baht).
 */
export function calcPriceFromWeight(weightKg, pricePerKgBaht) {
  const unitSatang = bahtToSatang(pricePerKgBaht);
  const totalSatang = calcLineTotalSatang(unitSatang, weightKg, 0);
  return {
    totalSatang,
    totalBaht: satangToBaht(totalSatang),
  };
}

/**
 * Calculate cash change in Satang.
 */
export function calcChangeSatang(receivedSatang, netTotalSatang) {
  const diff = Math.round(receivedSatang) - Math.round(netTotalSatang);
  return {
    sufficient: diff >= 0,
    changeSatang: Math.max(0, diff),
    shortfallSatang: diff < 0 ? Math.abs(diff) : 0,
  };
}

/**
 * Convert pack/unit quantity into base units cleanly (4 decimal precision = 0.1g accuracy).
 * Example: 1 pack (conversionRate=12) + 3 bottles (conversionRate=1) = 15 bottles
 * Example: 0.3125 kg (312.5 g) stays 0.3125 kg without truncating half-grams.
 */
export function toBaseUnitQty(qtySold, conversionRate = 1) {
  const q = Number(qtySold) || 0;
  const rate = Number(conversionRate) || 1;
  return Number(((Math.round(q * 10_000) * Math.round(rate * 10_000)) / 100_000_000).toFixed(4));
}

/**
 * Return clean, non-redundant stock breakdown for UI display.
 * Example: 105 bottles with pack 'แพ็ก 12 ขวด' (rate=12) ->
 *   { primary: 'เหลือ 105 ขวด', breakdown: '8 แพ็ก + 9 ขวด' }
 */
export function formatStockBreakdown(stockBase, baseUnit = 'ชิ้น', packUnit = null, conversionRate = 1) {
  const qty = Number(stockBase) || 0;
  const numStr = qty % 1 !== 0 ? qty.toFixed(4).replace(/0$/, '') : String(qty);
  const primary = `เหลือ ${numStr} ${baseUnit}`;

  if (!packUnit || !conversionRate || conversionRate <= 1) {
    return { primary, breakdown: '' };
  }

  // Strip embedded count/unit like "แพ็ก 12 ขวด" -> "แพ็ก" so it never reads "8 แพ็ก 12 ขวด 9 ขวด"
  const shortPackLabel = String(packUnit).trim().split(/\s+/)[0] || 'แพ็ก';
  const wholePacks = Math.floor(qty / conversionRate);
  const remainder = Number((qty - wholePacks * conversionRate).toFixed(4));

  if (wholePacks <= 0) {
    return { primary, breakdown: '' };
  }
  if (remainder === 0) {
    return { primary, breakdown: `${wholePacks} ${shortPackLabel}` };
  }
  return { primary, breakdown: `${wholePacks} ${shortPackLabel} + ${remainder} ${baseUnit}` };
}

/**
 * Single-line concise stock formatter (backward compatible).
 */
export function formatStockWithPacks(stockBase, baseUnit = 'ชิ้น', packUnit = null, conversionRate = 1) {
  const { primary, breakdown } = formatStockBreakdown(stockBase, baseUnit, packUnit, conversionRate);
  return breakdown ? `${primary} (${breakdown})` : primary;
}

/**
 * Get YYYY-MM-DD string in Asia/Bangkok timezone (UTC+7).
 * Fixes UTC midnight bug where 00:00–06:59 Bangkok time fell on the previous day!
 */
export function getBangkokDateKey(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  // Intl with en-CA yields YYYY-MM-DD deterministically
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BANGKOK_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/**
 * Get hour (0-23) in Asia/Bangkok timezone for peak-hour reporting.
 */
export function getBangkokHour(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return 0;
  const h = new Intl.DateTimeFormat('en-GB', {
    timeZone: BANGKOK_TZ,
    hour: '2-digit',
    hour12: false,
  }).format(d);
  return parseInt(h, 10) % 24;
}

/**
 * Generate a date range filter predicate in Asia/Bangkok timezone.
 * Presets: 'today' | 'yesterday' | '7d' | '30d' | 'this_month' | 'this_year' | 'custom'
 */
export function getDateRangeKeys(preset = 'today', customStart = '', customEnd = '', now = new Date()) {
  const todayKey = getBangkokDateKey(now);
  const [y, m, d] = todayKey.split('-').map(Number);
  const anchorUtc = new Date(Date.UTC(y, m - 1, d));

  const shiftDays = (days) => {
    const copy = new Date(anchorUtc.getTime() + days * 86400000);
    return copy.toISOString().slice(0, 10);
  };

  switch (preset) {
    case 'yesterday': {
      const yd = shiftDays(-1);
      return { startKey: yd, endKey: yd };
    }
    case '7d':
      return { startKey: shiftDays(-6), endKey: todayKey };
    case '30d':
      return { startKey: shiftDays(-29), endKey: todayKey };
    case 'this_month':
      return { startKey: `${y}-${String(m).padStart(2, '0')}-01`, endKey: todayKey };
    case 'this_year':
      return { startKey: `${y}-01-01`, endKey: todayKey };
    case 'custom':
      return {
        startKey: customStart || todayKey,
        endKey: customEnd || todayKey,
      };
    case 'today':
    default:
      return { startKey: todayKey, endKey: todayKey };
  }
}

export function isDateInRange(isoTimestamp, startKey, endKey) {
  const key = getBangkokDateKey(isoTimestamp);
  if (!key) return false;
  return key >= startKey && key <= endKey;
}
