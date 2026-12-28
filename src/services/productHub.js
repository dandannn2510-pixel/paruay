/**
 * productHub.js
 * PARUAY Product Hub & Community Product Database Engine.
 *
 * Implements:
 *   1. 6-step Barcode Lookup Waterfall:
 *      (1) Store Products (including multi-unit pack barcodes)
 *      (2) Local Approved Cache (IndexedDB with TTL)
 *      (3) PARUAY Global Product Hub (Curated + Verified Community)
 *      (4) External Authorized API (Open Food Facts v2 — ODbL attribution preserved)
 *      (5) OCR Fallback (handled in UI)
 *      (6) Manual Entry + Voluntary Community Share
 *   2. Strict Privacy Guardrails: NEVER allows costPrice, sellPrice, stock, sales,
 *      or store customer/supplier info into global catalog or community submissions.
 *   3. Duplicate Detection (GTIN match + normalized name/variant/net_quantity match).
 *   4. Bulk Data Import Pipeline (CSV / TSV / JSON) with Column Mapping, Validation,
 *      Duplicate Detection, Preview, Error Report & Undo token.
 */

import { THAI_GLOBAL_STARTER_CATALOG } from '../data/thaiProductCatalog.js';
import { OPEN_FOOD_FACTS_THAILAND, OFF_THAILAND_META } from '../data/openFoodFactsThailand.js';
import { getCachedHubProduct, setCachedHubProduct } from './localDb.js';
import { inspectBarcode } from '../utils/barcode.js';

const COMMUNITY_SUBMISSIONS_KEY = 'paruay_hub_community_submissions_v2';
const COMMUNITY_REPORTS_KEY = 'paruay_hub_issue_reports_v2';
const LOOKUP_STATS_KEY = 'paruay_hub_lookup_stats_v2';

export const DATA_CATEGORY_LABELS_TH = {
  starter_template: 'ชุดสินค้าเริ่มต้น (รอผูกบาร์โค้ด)',
  local_product: 'รหัสบาร์โค้ดร้านค้า (20...)',
  external_open_data: 'Open Food Facts ไทย (ODbL 1.0)',
  community_verified: 'ชุมชนพารวย (ตรวจแล้ว)',
  community_pending: 'ชุมชนพารวย (รอตรวจสอบ)',
  rejected: 'ไม่ผ่านการตรวจสอบ',
};

export const SOURCE_LABELS_TH = {
  curated_starter: 'ชุดสินค้าเริ่มต้น',
  local_template: 'รหัสภายในร้าน',
  open_food_facts: 'Open Food Facts (ODbL 1.0)',
  community: 'ชุมชนพารวย',
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage limits
  }
}

function recordLookupMetric(found, missedBarcode = '') {
  const stats = readJson(LOOKUP_STATS_KEY, { hits: 0, misses: 0, recentMisses: [] });
  if (found) {
    stats.hits += 1;
  } else {
    stats.misses += 1;
    const code = String(missedBarcode || '').trim();
    if (code) {
      const existing = Array.isArray(stats.recentMisses) ? stats.recentMisses : [];
      const filtered = existing.filter((m) => m.barcode !== code);
      stats.recentMisses = [{ barcode: code, at: new Date().toISOString() }, ...filtered].slice(0, 30);
    }
  }
  writeJson(LOOKUP_STATS_KEY, stats);
}

/**
 * Returns separated catalog datasets with honest classification.
 * NEVER counts starter templates without GTIN or in-store 20... items as verified global barcodes.
 */
export function getSeparatedProductHubDatasets() {
  const starterTemplates = [];
  const localTemplates = [];

  for (const item of THAI_GLOBAL_STARTER_CATALOG) {
    const gtin = String(item.gtin || '').trim();
    const isInStore = gtin.startsWith('20');
    if (gtin && isInStore) {
      localTemplates.push({
        ...item,
        dataSource: 'local_template',
        dataCategory: 'local_product',
        verificationStatus: 'local_product',
        hasThaiName: true,
        imageUrl: '',
      });
    } else {
      starterTemplates.push({
        ...item,
        dataSource: 'curated_starter',
        dataCategory: 'starter_template',
        verificationStatus: 'starter_template',
        hasThaiName: true,
        imageUrl: '',
      });
    }
  }

  const externalOpenData = OPEN_FOOD_FACTS_THAILAND.map((item) => ({
    ...item,
    attribution: 'ข้อมูลจาก Open Food Facts (ODbL 1.0)',
  }));

  const submissions = listCommunitySubmissions();
  const verifiedCommunity = submissions
    .filter((s) => s.status === 'verified')
    .map((s) => ({
      id: s.id,
      gtin: s.gtin || '',
      barcodeType: s.barcodeType || 'EAN-13',
      productNameTh: s.productNameTh,
      brand: s.brand || '',
      category: s.category || 'cat_dry_food',
      subcategory: s.subcategory || '',
      variant: s.variant || '',
      netQuantity: s.netQuantity || null,
      unit: s.unit || 'ชิ้น',
      dataSource: 'community',
      dataCategory: 'community_verified',
      verificationStatus: 'verified',
      hasThaiName: /[\u0E00-\u0E7F]/.test(s.productNameTh || ''),
      verifiedAt: s.reviewedAt,
    }));

  return {
    starterTemplates,
    localTemplates,
    externalOpenData,
    verifiedCommunity,
    allSubmissions: submissions,
  };
}

export function getProductHubStats() {
  const stats = readJson(LOOKUP_STATS_KEY, { hits: 0, misses: 0, recentMisses: [] });
  const { starterTemplates, localTemplates, externalOpenData, verifiedCommunity, allSubmissions } =
    getSeparatedProductHubDatasets();
  const reports = listIssueReports();

  const allItems = [...externalOpenData, ...verifiedCommunity, ...starterTemplates, ...localTemplates];
  const validGlobalGtinItems = [...externalOpenData, ...verifiedCommunity].filter((item) => {
    if (!item.gtin) return false;
    const chk = inspectBarcode(item.gtin);
    return chk.valid && !chk.isInStore;
  });
  const gs1Thailand885Count = validGlobalGtinItems.filter((item) =>
    String(item.gtin || '').startsWith('885')
  ).length;
  const withImageCount = allItems.filter((item) => Boolean(item.imageUrl)).length;
  const withThaiNameCount = allItems.filter((item) =>
    item.hasThaiName !== undefined ? item.hasThaiName : /[\u0E00-\u0E7F]/.test(item.productNameTh || '')
  ).length;

  const totalLookups = (stats.hits || 0) + (stats.misses || 0);
  const hitRatePct = totalLookups > 0 ? Math.round((stats.hits / totalLookups) * 100) : null;

  return {
    totalCatalogCount: allItems.length,
    starterTemplateCount: starterTemplates.length,
    localBarcodeTemplateCount: localTemplates.length,
    openFoodFactsCount: externalOpenData.length,
    openFoodFactsMeta: OFF_THAILAND_META,
    validGlobalGtinCount: validGlobalGtinItems.length,
    gs1Thailand885Count,
    // Strictly physical/manual verified products only (NOT templates!)
    verifiedGlobalCount: verifiedCommunity.length,
    withImageCount,
    withThaiNameCount,
    pendingSubmissions: allSubmissions.filter((s) => s.status === 'pending' || s.status === 'needs_review').length,
    rejectedSubmissions: allSubmissions.filter((s) => s.status === 'rejected' || s.status === 'duplicate').length,
    openReports: reports.filter((r) => r.status === 'open').length,
    barcodeHits: stats.hits || 0,
    barcodeMisses: stats.misses || 0,
    hitRatePct,
    recentMisses: Array.isArray(stats.recentMisses) ? stats.recentMisses : [],
  };
}

export function getAllVerifiedGlobalProducts() {
  const { externalOpenData, verifiedCommunity, starterTemplates, localTemplates } =
    getSeparatedProductHubDatasets();
  return [...externalOpenData, ...verifiedCommunity, ...starterTemplates, ...localTemplates];
}

// ----------------------------------------------------------------------------
// 1. Barcode Lookup Waterfall (Steps 1 -> 4)
// ----------------------------------------------------------------------------
export async function lookupBarcodeWaterfall(rawBarcode, storeProducts = [], options = {}) {
  const { allowExternalApi = true } = options;
  const barcode = String(rawBarcode || '').trim();
  const validation = inspectBarcode(barcode);

  if (!barcode) {
    return { found: false, source: 'none', validation, error: 'กรุณาระบุรหัสบาร์โค้ด' };
  }

  // Step 1: Store Products (check primary barcode, multi-scent aliasBarcodes, AND pack/unit barcodes!)
  for (const prod of storeProducts) {
    if (
      String(prod.barcode || '').trim() === barcode ||
      (Array.isArray(prod.aliasBarcodes) && prod.aliasBarcodes.some((b) => String(b || '').trim() === barcode))
    ) {
      recordLookupMetric(true);
      return {
        found: true,
        source: 'store_product',
        sourceLabel: 'สินค้าในร้านของคุณ',
        validation,
        product: prod,
        matchedUnit: null,
      };
    }
    if (Array.isArray(prod.units)) {
      const matchedUnit = prod.units.find((u) => String(u.barcode || '').trim() === barcode);
      if (matchedUnit) {
        recordLookupMetric(true);
        return {
          found: true,
          source: 'store_product_unit',
          sourceLabel: `สินค้าในร้าน (${matchedUnit.unitName})`,
          validation,
          product: prod,
          matchedUnit,
        };
      }
    }
  }

  // Step 2: Local Approved Cache (IndexedDB)
  const cached = await getCachedHubProduct(barcode);
  if (cached) {
    recordLookupMetric(true);
    return {
      found: true,
      source: 'local_cache',
      sourceLabel: `แคชในเครื่อง (${cached.attribution || cached.dataSource})`,
      validation,
      globalProduct: cached,
    };
  }

  // Step 3: PARUAY Global Product Hub (Verified Community + Embedded Open Food Facts Thailand Snapshot)
  const { verifiedCommunity, externalOpenData, localTemplates } = getSeparatedProductHubDatasets();
  const hubMatch = [...verifiedCommunity, ...localTemplates].find(
    (g) => g.gtin && String(g.gtin).trim() === barcode
  );
  if (hubMatch) {
    await setCachedHubProduct(barcode, hubMatch);
    recordLookupMetric(true);
    return {
      found: true,
      source: 'paruay_hub',
      sourceLabel: hubMatch.dataCategory === 'local_product' ? 'รหัสบาร์โค้ดร้านค้าพารวย' : 'คลังสินค้าชุมชนพารวย (ตรวจแล้ว)',
      validation,
      globalProduct: hubMatch,
    };
  }

  const offSnapshotMatch = externalOpenData.find(
    (g) => g.gtin && String(g.gtin).trim() === barcode
  );
  if (offSnapshotMatch) {
    await setCachedHubProduct(barcode, offSnapshotMatch);
    recordLookupMetric(true);
    return {
      found: true,
      source: 'open_food_facts_snapshot',
      sourceLabel: 'Open Food Facts ไทย (ออฟไลน์ · ODbL 1.0)',
      validation,
      globalProduct: offSnapshotMatch,
    };
  }

  // Step 4: External Authorized Open Data API (Open Food Facts v2 — ODbL)
  // Skip in-store prefix 20 codes since they are local to a store
  if (allowExternalApi && !validation.isInStore && /^\d{8,14}$/.test(barcode)) {
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    if (isOnline) {
      try {
        const offProduct = await fetchOpenFoodFactsProduct(barcode);
        if (offProduct) {
          await setCachedHubProduct(barcode, offProduct);
          recordLookupMetric(true);
          return {
            found: true,
            source: 'open_food_facts',
            sourceLabel: 'Open Food Facts API (ODbL 1.0)',
            validation,
            globalProduct: offProduct,
          };
        }
      } catch {
        // Network blocked or rate-limited; proceed cleanly to not found
      }
    }
  }

  recordLookupMetric(false, barcode);
  return {
    found: false,
    source: 'not_found',
    sourceLabel: 'ไม่พบในฐานข้อมูล',
    validation,
  };
}

/**
 * Fetch product from Open Food Facts API v2 (ODbL 1.0 / CC BY-SA 4.0)
 * Strictly keeps data_source & attribution separated from proprietary records.
 */
export async function fetchOpenFoodFactsProduct(gtin) {
  const clean = String(gtin || '').trim();
  if (!/^\d{8,14}$/.test(clean)) return null;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;

  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json?fields=code,product_name,product_name_th,brands,quantity,categories_tags,image_front_small_url`;
    const res = await fetch(url, {
      method: 'GET',
      signal: controller?.signal,
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.status !== 1 || !json?.product) return null;

    const p = json.product;
    const nameTh = p.product_name_th || p.product_name || '';
    if (!nameTh.trim()) return null;

    const catTags = Array.isArray(p.categories_tags) ? p.categories_tags.join(' ') : '';
    let category = 'cat_dry_food';
    if (/beverage|drink|water|soda|juice|tea|coffee|milk/i.test(catTags)) category = 'cat_beverage';
    else if (/snack|chip|biscuit|candy|chocolate/i.test(catTags)) category = 'cat_snack';
    else if (/meat|fish|egg/i.test(catTags)) category = 'cat_fresh';
    else if (/vegetable|fruit/i.test(catTags)) category = 'cat_veg';

    return {
      id: `off_${clean}`,
      gtin: clean,
      barcodeType: clean.length === 8 ? 'EAN-8' : clean.length === 12 ? 'UPC-A' : 'EAN-13',
      productNameTh: nameTh.trim(),
      productNameEn: p.product_name || '',
      brand: p.brands || '',
      category,
      variant: p.quantity || '',
      unit: 'ชิ้น',
      imageUrl: p.image_front_small_url || '',
      imageLicense: 'CC BY-SA 4.0 (Open Food Facts)',
      dataSource: 'open_food_facts',
      sourceRecordId: clean,
      attribution: 'ข้อมูลจาก Open Food Facts (ODbL 1.0)',
      verificationStatus: 'needs_review',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ----------------------------------------------------------------------------
// 2. Community Product Database Submissions & Moderation (Privacy-Safe)
// ----------------------------------------------------------------------------
export function listCommunitySubmissions() {
  return readJson(COMMUNITY_SUBMISSIONS_KEY, []);
}

export function listIssueReports() {
  return readJson(COMMUNITY_REPORTS_KEY, []);
}

/**
 * Sanitize & submit a public product to the Community Product Database.
 * PRIVACY GUARANTEE: Explicitly allow-lists ONLY public catalog attributes.
 * Cost price, selling price, stock, sales, supplier, and store ID are NEVER stored.
 */
export function submitCommunityProduct(rawInput, submittedByEmail = '') {
  const gtin = String(rawInput.gtin || rawInput.barcode || '').trim();
  const productNameTh = String(rawInput.productNameTh || rawInput.name || '').trim();
  const brand = String(rawInput.brand || '').trim();
  const variant = String(rawInput.variant || '').trim();
  const unit = String(rawInput.unit || 'ชิ้น').trim();
  const category = String(rawInput.category || rawInput.categoryId || 'cat_dry_food').trim();

  if (!productNameTh || productNameTh.length < 2) {
    return { success: false, error: 'กรุณาระบุชื่อสินค้าอย่างน้อย 2 ตัวอักษร' };
  }

  const barcodeCheck = gtin ? inspectBarcode(gtin) : null;
  if (barcodeCheck && barcodeCheck.isInStore) {
    return { success: false, error: 'รหัสภายในร้าน (ขึ้นต้นด้วย 20) ไม่สามารถส่งเข้าฐานข้อมูลกลางสากลได้' };
  }
  if (barcodeCheck && !barcodeCheck.valid) {
    return { success: false, error: barcodeCheck.error || 'รูปแบบบาร์โค้ดไม่ถูกต้อง' };
  }

  // Duplicate detection before accepting
  const existing = [...THAI_GLOBAL_STARTER_CATALOG, ...listCommunitySubmissions()];
  const isDup = existing.some((item) => {
    if (gtin && item.gtin && String(item.gtin).trim() === gtin) return true;
    const sameName = item.productNameTh?.toLowerCase() === productNameTh.toLowerCase();
    const sameVariant = (item.variant || '').toLowerCase() === variant.toLowerCase();
    const sameUnit = (item.unit || '').toLowerCase() === unit.toLowerCase();
    return sameName && sameVariant && sameUnit;
  });

  if (isDup) {
    return { success: false, duplicate: true, error: 'สินค้านี้ (ชื่อ/ขนาด/บาร์โค้ดเดียวกัน) มีอยู่ในคลังกลางแล้ว' };
  }

  // Strictly allow-listed public record ONLY
  const cleanSubmission = {
    id: 'sub_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
    gtin,
    barcodeType: barcodeCheck?.type || 'EAN-13',
    productNameTh,
    brand,
    category,
    variant,
    netQuantity: rawInput.netQuantity ? Number(rawInput.netQuantity) : null,
    unit,
    status: 'pending', // pending | needs_review | verified | rejected | duplicate
    submittedBy: submittedByEmail || 'community_member',
    createdAt: new Date().toISOString(),
    history: [{ status: 'pending', at: new Date().toISOString(), note: 'ส่งข้อมูลจากผู้ใช้งาน' }],
  };

  const list = listCommunitySubmissions();
  writeJson(COMMUNITY_SUBMISSIONS_KEY, [cleanSubmission, ...list]);
  return { success: true, submission: cleanSubmission };
}

export function reviewCommunitySubmission(submissionId, nextStatus, reviewNote = '', reviewerEmail = '') {
  const allowed = ['pending', 'needs_review', 'verified', 'rejected', 'duplicate'];
  if (!allowed.includes(nextStatus)) return false;
  const list = listCommunitySubmissions();
  const updated = list.map((item) => {
    if (item.id !== submissionId) return item;
    return {
      ...item,
      status: nextStatus,
      reviewNote,
      reviewedBy: reviewerEmail,
      reviewedAt: new Date().toISOString(),
      history: [
        ...(item.history || []),
        { status: nextStatus, at: new Date().toISOString(), by: reviewerEmail, note: reviewNote },
      ],
    };
  });
  writeJson(COMMUNITY_SUBMISSIONS_KEY, updated);
  return true;
}

export function reportProductIssue({ globalProductId, productName, issueType, detail, reportedBy = '' }) {
  const reports = listIssueReports();
  const entry = {
    id: 'rep_' + Date.now(),
    globalProductId,
    productName,
    issueType, // wrong_name | wrong_barcode | wrong_size | wrong_image | duplicate
    detail: String(detail || '').trim(),
    reportedBy,
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  writeJson(COMMUNITY_REPORTS_KEY, [entry, ...reports]);
  return entry;
}

// ----------------------------------------------------------------------------
// 3. Bulk Data Import Pipeline (CSV / TSV / JSON) with Validation & Duplicate Check
// ----------------------------------------------------------------------------
export function parseDelimitedText(text) {
  const cleanText = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!cleanText) return { headers: [], rows: [] };

  // Detect JSON array input
  if (cleanText.startsWith('[')) {
    try {
      const arr = JSON.parse(cleanText);
      if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === 'object') {
        const headers = Array.from(new Set(arr.flatMap((o) => Object.keys(o || {}))));
        return { headers, rows: arr };
      }
    } catch {
      return { headers: [], rows: [], error: 'ไฟล์ JSON รูปแบบไม่ถูกต้อง' };
    }
  }

  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { headers: [], rows: [], error: 'ไฟล์ต้องมีอย่างน้อยแถวหัวตารางและข้อมูล 1 แถว' };
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const splitLine = (line) => {
    const out = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  const rows = lines.slice(1).map((line) => {
    const cols = splitLine(line);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });

  return { headers, rows };
}

export function autoGuessColumnMapping(headers = []) {
  const findHeader = (patterns) =>
    headers.find((h) => patterns.some((rx) => rx.test(h.toLowerCase()))) || '';
  return {
    name: findHeader([/name/, /ชื่อ/, /สินค้า/, /product/]),
    barcode: findHeader([/barcode/, /gtin/, /บาร์โค้ด/, /รหัส/]),
    sellPrice: findHeader([/sell/, /price/, /ราคาขาย/, /ราคา$/]),
    costPrice: findHeader([/cost/, /ทุน/, /ราคาทุน/]),
    stock: findHeader([/stock/, /qty/, /จำนวน/, /คงเหลือ/]),
    unit: findHeader([/unit/, /หน่วย/]),
    category: findHeader([/cat/, /หมวด/]),
  };
}

export function validateImportRows(rows, mapping, existingStoreProducts = []) {
  const validRows = [];
  const duplicateRows = [];
  const errorRows = [];

  const existingBarcodes = new Set(
    existingStoreProducts.map((p) => String(p.barcode || '').trim()).filter(Boolean)
  );
  const existingNames = new Set(
    existingStoreProducts.map((p) => String(p.name || '').trim().toLowerCase()).filter(Boolean)
  );
  const seenInBatchBarcodes = new Set();

  rows.forEach((row, index) => {
    const rowNum = index + 2; // 1-based + header row
    const name = String(row[mapping.name] ?? '').trim();
    const barcode = String(row[mapping.barcode] ?? '').trim();
    const sellPrice = Number(String(row[mapping.sellPrice] ?? '').replace(/,/g, ''));
    const costPrice = Number(String(row[mapping.costPrice] ?? '0').replace(/,/g, '')) || 0;
    const stock = Number(String(row[mapping.stock] ?? '0').replace(/,/g, '')) || 0;
    const unit = String(row[mapping.unit] ?? 'ชิ้น').trim() || 'ชิ้น';

    if (!name) {
      errorRows.push({ rowNum, reason: 'ไม่มีชื่อสินค้า', raw: row });
      return;
    }
    if (!Number.isFinite(sellPrice) || sellPrice <= 0) {
      errorRows.push({ rowNum, name, reason: 'ราคาขายต้องมากกว่า 0', raw: row });
      return;
    }

    const isDupExisting =
      (barcode && existingBarcodes.has(barcode)) || existingNames.has(name.toLowerCase());
    const isDupInFile = barcode && seenInBatchBarcodes.has(barcode);

    if (isDupExisting || isDupInFile) {
      duplicateRows.push({
        rowNum,
        name,
        barcode,
        sellPrice,
        costPrice,
        stock,
        unit,
        reason: isDupInFile ? 'บาร์โค้ดซ้ำกันภายในไฟล์นำเข้า' : 'สินค้ามีอยู่ในร้านแล้ว',
      });
      return;
    }

    if (barcode) seenInBatchBarcodes.add(barcode);

    validRows.push({
      rowNum,
      name,
      barcode,
      sellPrice,
      costPrice,
      stock,
      unit,
      categoryId: 'cat_dry_food',
      type: unit === 'กก.' ? 'fresh' : 'packaged',
      isWeighted: unit === 'กก.',
    });
  });

  return { validRows, duplicateRows, errorRows };
}
