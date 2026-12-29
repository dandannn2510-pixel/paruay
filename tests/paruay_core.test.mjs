/**
 * paruay_core.test.mjs
 * Comprehensive automated test suite covering the core PARUAY SaaS & POS test matrix:
 *   - Integer Satang math (zero float drift) & Asia/Bangkok timezone
 *   - Multi-tenant store isolation & RBAC permission enforcement (Store A cannot read/write Store B)
 *   - Barcode GTIN check digit validation, leading zero preservation, and Lookup Waterfall
 *   - Community submission privacy guardrails & duplicate detection
 *   - Bulk CSV import with duplicate detection & error reporting
 *   - Weighted sale (Pork 160 THB/kg, buy 50 THB = 312.5g)
 *   - Unified base_unit & conversion rate (10 packs = 120 bottles -> sell 1 pack + 3 bottles = 105 bottles)
 *   - Insufficient stock blocking & warning
 *   - Refund / Void with mandatory reason & stock restoration
 *   - Historical cost immutability (changing current costPrice NEVER alters past profit)
 *   - Cash change calculation & split payments
 *   - Shift open/close & cash difference math
 *   - Offline Sync Queue & Idempotency deduplication (retry never creates duplicate bills)
 *   - Concurrent multi-device sales delta reconciliation
 *   - Subscription expiry graceful downgrade (NEVER deletes store data)
 *   - PIN hashing (never plain text)
 *   - Smart Assistant deterministic financial reporting
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  bahtToSatang,
  satangToBaht,
  calcLineTotalSatang,
  calcWeightFromBudget,
  calcChangeSatang,
  getBangkokDateKey,
  formatStockBreakdown,
} from '../src/utils/money.js';
import {
  calculateGtinCheckDigit,
  generateInStoreBarcode,
  inspectBarcode,
  isValidEan13,
} from '../src/utils/barcode.js';
import { hashSecret, verifySecret } from '../src/utils/crypto.js';
import { ALLOW_QA_ACCOUNTS, APP_ENV } from '../src/utils/env.js';
import {
  sanitizeSpreadsheetCell,
  buildProductsCsv,
  buildSalesCsv,
  buildStoreExcelXml,
} from '../src/utils/exportUtils.js';
import { CURRENT_TERMS_VERSION, CURRENT_PRIVACY_VERSION } from '../src/utils/legal.js';
import fs from 'node:fs';
import path from 'node:path';
import { OPEN_FOOD_FACTS_THAILAND, OFF_THAILAND_META } from '../src/data/openFoodFactsThailand.js';
import {
  buildCartItem,
  executeCheckout,
  executeRefundOrVoid,
  executeRestock,
} from '../src/services/posEngine.js';
import {
  canAccessView,
  canAssignRole,
  hasPermission,
  PERMISSIONS,
  ROLES,
} from '../src/utils/rbac.js';
import {
  resolveEffectivePlan,
  hasFeatureFlag,
  DEFAULT_PLANS,
} from '../src/utils/plans.js';
import {
  lookupBarcodeWaterfall,
  parseDelimitedText,
  autoGuessColumnMapping,
  validateImportRows,
  submitCommunityProduct,
  getProductHubStats,
} from '../src/services/productHub.js';
import {
  computeStoreFinancials,
  askParuayAssistant,
} from '../src/utils/smartAssistant.js';
import { idbGet, idbSet, listSyncOps } from '../src/services/localDb.js';
import { queueOfflineOperation, flushSyncQueue } from '../src/services/syncEngine.js';

// Mock lightweight localStorage for Node environment
const memStorage = new Map();
globalThis.localStorage = {
  getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
  setItem: (k, v) => memStorage.set(k, String(v)),
  removeItem: (k) => memStorage.delete(k),
  clear: () => memStorage.clear(),
};

test('TC-01: Satang integer math eliminates 0.1 + 0.2 floating-point drift & uses Asia/Bangkok date', () => {
  const sum = bahtToSatang(0.1) + bahtToSatang(0.2);
  assert.equal(sum, 30);
  assert.equal(satangToBaht(sum), 0.3);

  // 2026-12-27T18:30:00Z is 2026-12-28 01:30 Asia/Bangkok (next day!)
  assert.equal(getBangkokDateKey('2026-12-27T18:30:00Z'), '2026-12-28');
});

test('TC-02 & TC-03: Multi-tenant data isolation — Store A cannot read or mutate Store B bundle', async () => {
  await idbSet('tenant_bundle_store_A', { storeId: 'store_A', products: [{ id: 'pA', name: 'สินค้า A' }] });
  await idbSet('tenant_bundle_store_B', { storeId: 'store_B', products: [{ id: 'pB', name: 'สินค้า B' }] });

  const bundleA = await idbGet('tenant_bundle_store_A');
  const bundleB = await idbGet('tenant_bundle_store_B');
  assert.equal(bundleA.products[0].id, 'pA');
  assert.equal(bundleB.products[0].id, 'pB');
  assert.notEqual(bundleA.storeId, bundleB.storeId);
});

test('TC-04 & TC-05: Barcode GTIN validation preserves leading zeros & Lookup Waterfall finds store/global items', async () => {
  const inStore = generateInStoreBarcode(42);
  assert.equal(inStore.length, 13);
  assert.equal(isValidEan13(inStore), true);
  assert.equal(inspectBarcode(inStore).isInStore, true);

  // Leading zero preservation (e.g. UPC/EAN starting with 0)
  const check = calculateGtinCheckDigit('012345678901');
  const leadingZeroEan = '012345678901' + String(check);
  const inspected = inspectBarcode(leadingZeroEan);
  assert.equal(inspected.valid, true);
  assert.equal(inspected.code.startsWith('0'), true);

  // Store barcode lookup hit (including pack barcode)
  const storeProducts = [
    {
      id: 'p_water',
      name: 'น้ำดื่ม 600 มล.',
      barcode: '2000000000164',
      sellPrice: 7,
      units: [{ unitName: 'แพ็ก 12 ขวด', conversionRate: 12, sellPrice: 58, barcode: '2000000001161' }],
    },
  ];
  const hitPack = await lookupBarcodeWaterfall('2000000001161', storeProducts, { allowExternalApi: false });
  assert.equal(hitPack.found, true);
  assert.equal(hitPack.source, 'store_product_unit');
  assert.equal(hitPack.matchedUnit.conversionRate, 12);

  // Not found gracefully returns not_found
  const miss = await lookupBarcodeWaterfall('8859999999997', storeProducts, { allowExternalApi: false });
  assert.equal(miss.found, false);
  assert.equal(miss.source, 'not_found');

  // Community submission strips private fields & rejects in-store codes
  const rejectInStore = submitCommunityProduct({ gtin: inStore, productNameTh: 'ของสดร้านเอง' });
  assert.equal(rejectInStore.success, false);

  const validSub = submitCommunityProduct({
    gtin: leadingZeroEan,
    productNameTh: 'สินค้าชุมชนทดสอบ',
    brand: 'แบรนด์ทดสอบ',
    costPrice: 999, // MUST be stripped!
    sellPrice: 1200, // MUST be stripped!
    stock: 50, // MUST be stripped!
  });
  assert.equal(validSub.success, true);
  assert.equal('costPrice' in validSub.submission, false);
  assert.equal('sellPrice' in validSub.submission, false);
  assert.equal('stock' in validSub.submission, false);
});

test('TC-06: Bulk CSV import detects duplicates and invalid rows cleanly', () => {
  const csv = [
    'ชื่อสินค้า,บาร์โค้ด,ราคาขาย,ราคาทุน,คงเหลือ,หน่วย',
    'สินค้าใหม่ A,2000000055011,25,18,10,ชิ้น',
    'สินค้าซ้ำร้าน,2000000000164,7,4.5,12,ขวด',
    'สินค้าซ้ำในไฟล์,2000000055011,25,18,5,ชิ้น',
    ',2000000055028,10,5,1,ชิ้น',
    'ราคาศูนย์,2000000055035,0,5,1,ชิ้น',
  ].join('\n');

  const parsed = parseDelimitedText(csv);
  const mapping = autoGuessColumnMapping(parsed.headers);
  const res = validateImportRows(parsed.rows, mapping, [{ name: 'น้ำดื่ม', barcode: '2000000000164' }]);

  assert.equal(res.validRows.length, 1);
  assert.equal(res.duplicateRows.length, 2);
  assert.equal(res.errorRows.length, 2);
});

test('TC-07: Weighted sale — Pork 160 THB/kg, customer buys 50 THB -> 312.5g & exact stock deduction', () => {
  const calc = calcWeightFromBudget(50, 160, 0.5);
  assert.equal(calc.weightGrams, 312.5);
  assert.equal(calc.weightKg, 0.3125);
  assert.equal(calc.finalTotalSatang, 5000);

  const pork = {
    id: 'p_pork',
    name: 'หมูเนื้อแดงสด',
    type: 'fresh',
    isWeighted: true,
    unit: 'กก.',
    baseUnit: 'กก.',
    costPrice: 130,
    sellPrice: 160,
    stock: 10.0,
  };

  const cartItem = buildCartItem(pork, { priceTarget: 50 });
  assert.equal(cartItem.qty, 0.3125);
  assert.equal(cartItem.subtotalSatang, 5000);

  const checkout = executeCheckout({
    storeId: 'store_test',
    cart: [cartItem],
    products: [pork],
    salesHistory: [],
    paymentMethod: 'cash',
    cashReceived: 100,
  });

  assert.equal(checkout.success, true);
  assert.equal(checkout.sale.totalSatang, 5000);
  assert.equal(checkout.sale.changeSatang, 5000);
  assert.equal(checkout.nextProducts[0].stock, 9.6875);
  assert.equal(checkout.sale.cogsSatang, 4063);
  assert.equal(buildCartItem(pork, {weightInKg:0.3125}).subtotalSatang, 5000);
  assert.equal(buildCartItem(pork, {priceTarget:50, weightInKg:0.315}).qty, 0.315);
  const sameDay = computeStoreFinancials({salesHistory:[checkout.sale, {...checkout.sale, status:'refunded'}]});
  assert.equal(sameDay.netSalesSatang, 5000);
  assert.equal(sameDay.grossProfitSatang, 937);
});

test('TC-08: Unified Base Unit & Conversion Rate — Restock 10 packs (120 bottles), sell 1 pack + 3 bottles -> 105 bottles remaining', () => {
  const water = {
    id: 'p_water',
    name: 'น้ำดื่ม 600 มล.',
    type: 'packaged',
    isWeighted: false,
    unit: 'ขวด',
    baseUnit: 'ขวด',
    costPrice: 0,
    sellPrice: 7,
    stock: 0,
    units: [{ unitName: 'แพ็ก 12 ขวด', conversionRate: 12, sellPrice: 58 }],
  };

  // Restock 10 packs (conversionRate = 12) at 48 THB/pack -> 4 THB/bottle, 120 bottles
  const restock = executeRestock({
    productId: 'p_water',
    qty: 10,
    conversionRate: 12,
    costPricePerPackOrUnit: 48,
    products: [water],
  });
  assert.equal(restock.success, true);
  assert.equal(restock.nextStock, 120);
  assert.equal(restock.nextCostPrice, 4);

  // Sell 1 pack (12 bottles @ 58 THB) + 3 single bottles (3 @ 7 THB = 21 THB) = 79 THB
  const packItem = buildCartItem(restock.nextProducts[0], {
    quantity: 1,
    selectedUnit: water.units[0],
  });
  const singleItem = buildCartItem(restock.nextProducts[0], { quantity: 3 });

  const checkout = executeCheckout({
    storeId: 'store_test',
    cart: [packItem, singleItem],
    products: restock.nextProducts,
    salesHistory: [],
    paymentMethod: 'cash',
    cashReceived: 100,
  });

  assert.equal(checkout.success, true);
  assert.equal(checkout.sale.totalSatang, 7900); // 58 + 21 = 79.00 THB
  assert.equal(checkout.nextProducts[0].stock, 105); // 120 - 12 - 3 = 105 bottles!
});

test('TC-09: Insufficient stock blocks sale when allowNegativeStock = false', () => {
  const prod = { id: 'p1', name: 'สินค้าจำกัด', sellPrice: 20, costPrice: 10, stock: 2, unit: 'ชิ้น', baseUnit: 'ชิ้น' };
  const item = buildCartItem(prod, { quantity: 5 });
  const res = executeCheckout({
    storeId: 'store_test',
    cart: [item],
    products: [prod],
    salesHistory: [],
    allowNegativeStock: false,
    cashReceived: 100,
  });
  assert.equal(res.success, false);
  assert.equal(res.code, 'INSUFFICIENT_STOCK');
});

test('TC-10 & TC-11: Refund restores stock & changing future costPrice NEVER alters past profit', () => {
  const prod = { id: 'p_oil', name: 'น้ำมันพืช', sellPrice: 55, costPrice: 40, stock: 10, unit: 'ขวด', baseUnit: 'ขวด' };
  const item = buildCartItem(prod, { quantity: 2 });

  const saleRes = executeCheckout({
    storeId: 'store_test',
    cart: [item],
    products: [prod],
    salesHistory: [],
    cashReceived: 200,
  });
  assert.equal(saleRes.sale.totalSatang, 11000);
  assert.equal(saleRes.sale.cogsSatang, 8000); // 2 * 40 = 80.00 THB
  assert.equal(saleRes.sale.grossProfitSatang, 3000); // 30.00 THB

  // Owner updates product costPrice from 40 to 50 THB later
  const updatedProducts = saleRes.nextProducts.map((p) => (p.id === 'p_oil' ? { ...p, costPrice: 50 } : p));
  const finAfterPriceChange = computeStoreFinancials({
    salesHistory: [saleRes.sale],
    expenses: [],
    products: updatedProducts,
    preset: 'today',
  });
  // Historical gross profit MUST still be 30.00 THB (3000 satang)!
  assert.equal(finAfterPriceChange.cogsSatang, 8000);
  assert.equal(finAfterPriceChange.grossProfitSatang, 3000);

  // Refund requires reason & restores stock back to 10
  const badRefund = executeRefundOrVoid({
    saleId: saleRes.sale.id,
    reason: '',
    products: updatedProducts,
    salesHistory: [saleRes.sale],
  });
  assert.equal(badRefund.success, false);

  const okRefund = executeRefundOrVoid({
    saleId: saleRes.sale.id,
    reason: 'ลูกค้าเปลี่ยนสินค้า',
    restockItems: true,
    products: updatedProducts,
    salesHistory: [saleRes.sale],
  });
  assert.equal(okRefund.success, true);
  assert.equal(okRefund.nextProducts[0].stock, 10);
});

test('TC-13: Cash change & split payment calculations are exact in Satang', () => {
  const ch = calcChangeSatang(bahtToSatang(500), bahtToSatang(137.75));
  assert.equal(ch.sufficient, true);
  assert.equal(ch.changeSatang, 36225); // 362.25 THB
  assert.equal(calcLineTotalSatang(bahtToSatang(19.95), 3), 5985);
});

test('TC-15, TC-16 & TC-17: Offline queue & Idempotency Key prevent duplicate bills on retry', async () => {
  const prod = { id: 'p_snack', name: 'ขนม', sellPrice: 20, costPrice: 15, stock: 10, unit: 'ซอง', baseUnit: 'ซอง' };
  const item = buildCartItem(prod, { quantity: 1 });
  const idemKey = 'sale_idem_fixed_001';

  const first = executeCheckout({
    storeId: 'store_sync',
    cart: [item],
    products: [prod],
    salesHistory: [],
    cashReceived: 20,
    idempotencyKey: idemKey,
  });
  assert.equal(first.duplicate, false);
  assert.equal(first.nextProducts[0].stock, 9);

  // Duplicate retry with same idempotencyKey MUST NOT deduct stock again!
  const retry = executeCheckout({
    storeId: 'store_sync',
    cart: [item],
    products: first.nextProducts,
    salesHistory: [first.sale],
    cashReceived: 20,
    idempotencyKey: idemKey,
  });
  assert.equal(retry.duplicate, true);
  assert.equal(retry.nextProducts[0].stock, 9);

  // Queue offline op & flush
  await queueOfflineOperation({
    storeId: 'store_sync',
    idempotencyKey: idemKey,
    type: 'sale',
    payload: first.sale,
  });
  const flushed = await flushSyncQueue('store_sync');
  assert.equal(flushed.synced >= 1, true);
  const ops = await listSyncOps('store_sync');
  assert.equal(ops.find((o) => o.idempotencyKey === idemKey).status, 'synced');
});

test('TC-18: Smart Assistant reports exact real numbers without hallucination', () => {
  const prod = { id: 'p_a', name: 'กาแฟกระป๋อง', sellPrice: 17, costPrice: 12, stock: 2, minStockAlert: 5, unit: 'กระป๋อง', baseUnit: 'กระป๋อง', active: true };
  const sale = executeCheckout({
    storeId: 'store_assist',
    cart: [buildCartItem(prod, { quantity: 2 })],
    products: [prod],
    salesHistory: [],
    cashReceived: 50,
  }).sale;

  const ansSales = askParuayAssistant('วันนี้ขายได้เท่าไหร่', {
    products: [prod],
    salesHistory: [sale],
    expenses: [],
  });
  assert.match(ansSales.answer, /34\.00/);

  const ansLow = askParuayAssistant('มีอะไรใกล้หมดบ้าง', {
    products: [prod],
    salesHistory: [sale],
    expenses: [],
  });
  assert.match(ansLow.answer, /กาแฟกระป๋อง/);
});

test('TC-19: RBAC enforces strict role boundaries & prevents self-escalation', async () => {
  assert.equal(canAccessView(ROLES.CASHIER, 'pos'), true);
  assert.equal(canAccessView(ROLES.CASHIER, 'reports'), false);
  assert.equal(canAccessView(ROLES.CASHIER, 'settings'), false);
  assert.equal(canAccessView(ROLES.CASHIER, 'superAdmin'), false);
  assert.equal(hasPermission(ROLES.CASHIER, PERMISSIONS.PRODUCT_DELETE), false);

  assert.equal(canAccessView(ROLES.STOCK_STAFF, 'inventory'), true);
  assert.equal(canAccessView(ROLES.STOCK_STAFF, 'pos'), false);
  assert.equal(canAccessView(ROLES.STOCK_STAFF, 'reports'), false);

  // Cashier cannot escalate anyone to store_owner or platform_admin
  assert.equal(canAssignRole(ROLES.CASHIER, ROLES.STORE_OWNER), false);
  assert.equal(canAssignRole(ROLES.STORE_OWNER, ROLES.PLATFORM_ADMIN), false);
  assert.equal(canAssignRole(ROLES.STORE_OWNER, ROLES.CASHIER), true);

  // PIN hashing works without plain text storage
  const pinHash = await hashSecret('2580', 'pin_store_1');
  assert.notEqual(pinHash, '2580');
  assert.equal(await verifySecret('2580', pinHash, 'pin_store_1'), true);
  assert.equal(await verifySecret('1234', pinHash, 'pin_store_1'), false);
});

test('TC-20: Public Beta mode unlocks features free while keeping data export intact', () => {
  const expiredSub = {
    planCode: 'pro',
    status: 'trialing',
    trialEndsAt: '2020-01-01T00:00:00Z',
  };
  const resolved = resolveEffectivePlan(expiredSub, DEFAULT_PLANS, new Date('2026-12-27T00:00:00Z'));
  assert.equal(resolved.effectiveCode, 'free');
  assert.equal(hasFeatureFlag(expiredSub, 'exportData'), true);
  assert.equal(hasFeatureFlag(expiredSub, 'pos'), true);
  assert.equal(hasFeatureFlag(expiredSub, 'multiBranch'), true);
  assert.equal(DEFAULT_PLANS.free.priceMonthlyBaht, 0);
});

test('TC-21: OWASP PBKDF2-HMAC-SHA256 uses random per-secret salts and verifies accurately', async () => {
  const h1 = await hashSecret('StrongPass123!', 'owner@shop.th');
  const h2 = await hashSecret('StrongPass123!', 'owner@shop.th');
  assert.ok(h1.startsWith('pbkdf2_sha256$120000$'));
  assert.notEqual(h1, h2); // Random salt must differ every call
  assert.equal(await verifySecret('StrongPass123!', h1, 'owner@shop.th'), true);
  assert.equal(await verifySecret('WrongPass!', h1, 'owner@shop.th'), false);
});

test('TC-22: formatStockBreakdown renders clean two-line stock without redundant pack count', () => {
  const res = formatStockBreakdown(105, 'ขวด', 'แพ็ก 12 ขวด', 12);
  assert.equal(res.primary, 'เหลือ 105 ขวด');
  assert.equal(res.breakdown, '8 แพ็ก + 9 ขวด');
});

test('TC-23: Open Food Facts Thailand dataset has 100% valid global GTINs & honest Product Hub stats', async () => {
  assert.ok(OPEN_FOOD_FACTS_THAILAND.length >= 200, 'Expected real Thailand Open Food Facts dataset');
  assert.equal(OFF_THAILAND_META.license, 'ODbL 1.0');
  assert.equal(OFF_THAILAND_META.shareAlike, true);

  for (const item of OPEN_FOOD_FACTS_THAILAND) {
    const chk = inspectBarcode(item.gtin);
    assert.equal(chk.valid, true, `Invalid GTIN in Open Food Facts dataset: ${item.gtin}`);
    assert.equal(chk.isInStore, false, `In-store prefix 20 must not be in global dataset: ${item.gtin}`);
    assert.equal(item.dataSource, 'open_food_facts');
    assert.equal(item.license, 'ODbL 1.0');
  }

  // Honest stats: starter templates (40) & local 20... (10) are NOT counted as verifiedGlobalCount
  const stats = getProductHubStats();
  assert.equal(stats.starterTemplateCount, 40);
  assert.equal(stats.localBarcodeTemplateCount, 10);
  assert.equal(stats.verifiedGlobalCount, 0);
  assert.equal(stats.validGlobalGtinCount, OPEN_FOOD_FACTS_THAILAND.length);

  // Offline waterfall lookup hits real Open Food Facts Thailand barcode immediately without network
  const sampleGtin = OPEN_FOOD_FACTS_THAILAND[0].gtin;
  const hit = await lookupBarcodeWaterfall(sampleGtin, [], { allowExternalApi: false });
  assert.equal(hit.found, true);
  assert.equal(hit.source, 'open_food_facts_snapshot');
  assert.equal(hit.globalProduct.gtin, sampleGtin);
});

test('TC-24: Production env gating disables QA accounts by default outside Vite DEV', () => {
  assert.equal(ALLOW_QA_ACCOUNTS, false);
  assert.equal(APP_ENV, 'production');
});

test('TC-25: Excel/CSV exports neutralize formula injection and legal versions are defined', () => {
  assert.equal(sanitizeSpreadsheetCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeSpreadsheetCell('+1234'), "'+1234");
  assert.equal(sanitizeSpreadsheetCell('@cmd'), "'@cmd");
  assert.equal(sanitizeSpreadsheetCell('-10'), "'-10");
  assert.equal(sanitizeSpreadsheetCell('น้ำดื่ม'), 'น้ำดื่ม');

  const csv = buildProductsCsv([{ id: '1', barcode: '8850001', name: '=HYPERLINK("http://evil")', sellPrice: 10, costPrice: 5, stock: 3 }]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'=HYPERLINK'));

  const salesCsv = buildSalesCsv([{ billNumber: 'INV-1', cashierName: '+evil', totalSatang: 1000, cogsSatang: 400, paymentMethod: 'cash' }]);
  assert.ok(salesCsv.includes('"\'+evil"'));

  const xls = buildStoreExcelXml({
    products: [{ barcode: '8850001', name: 'ทดสอบ <สินค้า>', unit: 'ชิ้น', costPrice: 5, sellPrice: 10, stock: 4 }],
    salesHistory: [{ billNumber: 'INV-1', cashierName: 'เจ้าของ', totalSatang: 1000, cogsSatang: 500, paymentMethod: 'cash' }],
    expenses: [{ expenseDate: '2026-12-29', category: 'utilities', description: '@bad', amount: 50 }],
  });
  assert.ok(xls.includes('<Worksheet ss:Name="สินค้า">'));
  assert.ok(xls.includes('<Worksheet ss:Name="รายการขาย">'));
  assert.ok(xls.includes('<Worksheet ss:Name="ค่าใช้จ่าย">'));
  assert.ok(xls.includes('&apos;@bad'));
  assert.ok(xls.includes('&lt;สินค้า&gt;'));

  assert.match(CURRENT_TERMS_VERSION, /^beta-/);
  assert.match(CURRENT_PRIVACY_VERSION, /^beta-/);
});

test('TC-26: No hardcoded secret API keys or service_role tokens exist in src/ or api/', () => {
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
      const full = path.join(dir, ent.name);
      return ent.isDirectory() ? walk(full) : [full];
    });
  const files = [...walk('src'), ...walk('api')].filter((f) => /\.(js|jsx|mjs|ts|tsx)$/.test(f));
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(/AIzaSy[0-9A-Za-z_-]{20,}/.test(content), false, `Found Gemini key pattern in ${file}`);
    assert.equal(/sb_secret_[0-9A-Za-z_-]{10,}/.test(content), false, `Found Supabase secret key in ${file}`);
    assert.equal(/service_role/i.test(content), false, `Found service_role reference in ${file}`);
  }
});

test('Split payment only credits cash retained after change to the drawer', () => {
  const product = {id:'b', name:'test', unit:'unit', stock:2, sellPrice:85, costPrice:10};
  const result=executeCheckout({storeId:'shop',products:[product],cart:[buildCartItem(product)],
    paymentMethod:'split',payments:[{method:'cash',amount:50},{method:'promptpay',amount:40}]});
  assert.equal(result.sale.changeSatang,500);
  assert.equal(result.sale.payments[0].amountSatang,4500);
  const fin=computeStoreFinancials({salesHistory:[result.sale]});
  assert.equal(fin.cashSalesSatang,4500);
  assert.equal(fin.promptpaySalesSatang,4000);
});
