// Barcode & GTIN utilities (EAN-13, EAN-8, UPC-A, GTIN-14, and GS1 In-Store prefix 20)
// Always preserves barcodes as STRING to keep leading zeros intact.

/**
 * Calculate GS1 standard modulo-10 check digit for any GTIN payload without check digit.
 * Works for EAN-8 (7 digits), UPC-A (11 digits), EAN-13 (12 digits), GTIN-14 (13 digits).
 */
export function calculateGtinCheckDigit(digitsWithoutCheck) {
  const clean = String(digitsWithoutCheck || '').trim();
  if (!/^\d+$/.test(clean)) return -1;
  let sum = 0;
  // GS1 weights alternate 3, 1 from right-to-left starting at rightmost payload digit
  for (let i = clean.length - 1, posFromRight = 0; i >= 0; i--, posFromRight++) {
    const digit = parseInt(clean[i], 10);
    sum += posFromRight % 2 === 0 ? digit * 3 : digit;
  }
  const mod = sum % 10;
  return mod === 0 ? 0 : 10 - mod;
}

/**
 * Backward-compatible alias for 12-digit EAN-13 payload.
 */
export function calculateEan13CheckDigit(twelveDigits) {
  return calculateGtinCheckDigit(twelveDigits);
}

/**
 * Generate a new in-store EAN-13 barcode.
 * Uses prefix "20" (reserved for in-store / variable weight usage by GS1 standards).
 */
export function generateInStoreBarcode(seedNumber = 1) {
  const numericSeed = Math.abs(Math.floor(Number(seedNumber) || 1)) % 10_000_000_000;
  const padded = String(numericSeed).padStart(10, '0');
  const twelve = '20' + padded;
  const checkDigit = calculateGtinCheckDigit(twelve);
  return twelve + String(checkDigit);
}

/**
 * Check if a barcode is an in-store internal code (GS1 prefix 20-29).
 */
export function isInStoreBarcode(code) {
  const clean = String(code || '').trim();
  return /^2[0-9]\d{11}$/.test(clean) || /^INSTORE-/i.test(clean);
}

/**
 * Detect and validate GTIN / Barcode format (EAN-13, EAN-8, UPC-A, GTIN-14, or internal).
 */
export function inspectBarcode(rawCode) {
  const code = String(rawCode ?? '').trim();
  if (!code) {
    return { valid: false, code: '', type: 'EMPTY', isInStore: false, error: 'กรุณาระบุรหัสบาร์โค้ด' };
  }

  if (/^INSTORE-/i.test(code)) {
    return { valid: true, code, type: 'INTERNAL', isInStore: true, checkDigitValid: true };
  }

  if (!/^\d+$/.test(code)) {
    // Allow alphanumeric SKU/Code128 for internal store codes
    return {
      valid: code.length >= 3 && code.length <= 32,
      code,
      type: 'CODE-128',
      isInStore: true,
      checkDigitValid: true,
    };
  }

  const len = code.length;
  let type = 'OTHER';
  if (len === 13) type = 'EAN-13';
  else if (len === 8) type = 'EAN-8';
  else if (len === 12) type = 'UPC-A';
  else if (len === 14) type = 'GTIN-14';
  else {
    return {
      valid: len >= 4 && len <= 18,
      code,
      type: 'INTERNAL',
      isInStore: true,
      checkDigitValid: false,
    };
  }

  const expected = calculateGtinCheckDigit(code.slice(0, -1));
  const actual = parseInt(code[code.length - 1], 10);
  const checkDigitValid = expected === actual;

  return {
    valid: checkDigitValid,
    code,
    type,
    isInStore: isInStoreBarcode(code),
    checkDigitValid,
    expectedCheckDigit: expected,
    error: checkDigitValid ? null : `เลขตรวจสอบบาร์โค้ดไม่ถูกต้อง (ควรลงท้ายด้วย ${expected})`,
  };
}

/**
 * Validate EAN-13 string (preserving leading zeros).
 */
export function isValidEan13(code) {
  const info = inspectBarcode(code);
  return info.type === 'EAN-13' && info.checkDigitValid;
}

// EAN-13 patterns for SVG rendering
const L_PATTERNS = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011'
];
const G_PATTERNS = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111'
];
const R_PATTERNS = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100'
];
const FIRST_DIGIT_STRUCTURE = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'
];

/**
 * Convert EAN-13 to binary bar pattern for rendering.
 */
export function getEan13BinaryPattern(ean13) {
  const code = String(ean13 || '').trim();
  if (!/^\d{13}$/.test(code)) return null;
  const first = parseInt(code[0], 10);
  const leftGroup = code.slice(1, 7);
  const rightGroup = code.slice(7, 13);
  const structure = FIRST_DIGIT_STRUCTURE[first];

  let pattern = '101'; // Start guard
  for (let i = 0; i < 6; i++) {
    const digit = parseInt(leftGroup[i], 10);
    const type = structure[i];
    pattern += type === 'L' ? L_PATTERNS[digit] : G_PATTERNS[digit];
  }
  pattern += '01010'; // Center guard
  for (let i = 0; i < 6; i++) {
    const digit = parseInt(rightGroup[i], 10);
    pattern += R_PATTERNS[digit];
  }
  pattern += '101'; // End guard
  return pattern;
}
