/**
 * scripts/import-off-thailand.mjs
 * Official Open Food Facts API v2 Importer for Thailand retail products.
 *
 * Compliance:
 *   - Uses Open Food Facts public API v2 with polite User-Agent & 1s delay between pages.
 *   - Strictly separates Open Data (ODbL 1.0 / CC BY-SA 4.0) into `src/data/openFoodFactsThailand.js`.
 *   - Validates GS1 GTIN Check Digit (EAN-8, UPC-A, EAN-13, GTIN-14); rejects invalid or in-store codes.
 *   - NEVER fabricates GTINs or AI-generated products.
 *
 * Usage: node scripts/import-off-thailand.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { inspectBarcode } from '../src/utils/barcode.js';

const TARGET_COUNT = 500;
const PAGE_SIZE = 50;
const MAX_RETRIES = 2;

const QUERY_BUCKETS = [
  { label: 'thailand_popular_p1', params: 'countries_tags_en=thailand&sort_by=unique_scans_n&page=1' },
  { label: 'thailand_popular_p2', params: 'countries_tags_en=thailand&sort_by=unique_scans_n&page=2' },
  { label: 'thailand_beverages_p1', params: 'countries_tags_en=thailand&categories_tags_en=beverages&sort_by=unique_scans_n&page=1' },
  { label: 'thailand_beverages_p2', params: 'countries_tags_en=thailand&categories_tags_en=beverages&sort_by=unique_scans_n&page=2' },
  { label: 'thailand_snacks_p1', params: 'countries_tags_en=thailand&categories_tags_en=snacks&sort_by=unique_scans_n&page=1' },
  { label: 'thailand_snacks_p2', params: 'countries_tags_en=thailand&categories_tags_en=snacks&sort_by=unique_scans_n&page=2' },
  { label: 'thailand_noodles_p1', params: 'countries_tags_en=thailand&categories_tags_en=noodles&sort_by=unique_scans_n&page=1' },
  { label: 'thailand_dairies_p1', params: 'countries_tags_en=thailand&categories_tags_en=dairies&sort_by=unique_scans_n&page=1' },
  { label: 'thailand_sauces_p1', params: 'countries_tags_en=thailand&categories_tags_en=sauces&sort_by=unique_scans_n&page=1' },
  { label: 'thailand_waters_p1', params: 'countries_tags_en=thailand&categories_tags_en=waters&sort_by=unique_scans_n&page=1' },
  { label: 'thailand_biscuits_p1', params: 'countries_tags_en=thailand&categories_tags_en=biscuits-and-cakes&sort_by=unique_scans_n&page=1' },
  { label: 'thailand_sodas_p1', params: 'countries_tags_en=thailand&categories_tags_en=sodas&sort_by=unique_scans_n&page=1' },
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function mapCategory(tags = []) {
  const joined = Array.isArray(tags) ? tags.join(' ').toLowerCase() : '';
  if (/beverage|drink|water|soda|juice|tea|coffee|milk|dairy|beer|energy-drink/.test(joined)) return 'cat_beverage';
  if (/snack|chip|crisp|biscuit|cookie|wafer|candy|chocolate|cracker|nut|seaweed/.test(joined)) return 'cat_snack';
  if (/meat|pork|chicken|beef|fish|seafood|egg/.test(joined)) return 'cat_fresh';
  if (/vegetable|fruit/.test(joined)) return 'cat_veg';
  if (/soap|shampoo|detergent|cleaning|personal|hygiene|toothpaste/.test(joined)) return 'cat_household';
  return 'cat_dry_food';
}

function guessUnit(name, quantity) {
  const txt = `${name} ${quantity}`.toLowerCase();
  if (/มล|ml|ลิตร|\bl\b|ขวด/.test(txt)) return 'ขวด';
  if (/กระป๋อง|can/.test(txt)) return 'กระป๋อง';
  if (/กล่อง|box|uht/.test(txt)) return 'กล่อง';
  if (/ซอง|sachet|มาม่า|noodle|เลย์|chip/.test(txt)) return 'ซอง';
  if (/ถุง|bag|ข้าว|น้ำตาล/.test(txt)) return 'ถุง';
  return 'ชิ้น';
}

function hasThaiChars(str) {
  return /[\u0E00-\u0E7F]/.test(String(str || ''));
}

async function fetchBucketWithRetry(bucket) {
  const url =
    `https://world.openfoodfacts.org/api/v2/search` +
    `?${bucket.params}` +
    `&fields=code,product_name,product_name_th,brands,quantity,categories_tags,image_front_small_url` +
    `&page_size=${PAGE_SIZE}`;

  let lastErr = null;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'PARUAY-POS/2.0 (https://paruay-rosy.vercel.app; retail-open-data-importer)',
          Accept: 'application/json',
        },
      });
      clearTimeout(timer);

      if (res.ok) return await res.json();
      lastErr = new Error(`HTTP ${res.status} on ${bucket.label}`);
      if (res.status === 429 || res.status >= 500) {
        const waitMs = 1500 * attempt * attempt;
        console.warn(`  ${bucket.label} returned HTTP ${res.status} (attempt ${attempt}/${MAX_RETRIES}) — retrying in ${waitMs}ms...`);
        await sleep(waitMs);
        continue;
      }
      throw lastErr;
    } catch (err) {
      lastErr = err;
      const waitMs = 1500 * attempt * attempt;
      console.warn(`  ${bucket.label} error: ${err.message} (attempt ${attempt}/${MAX_RETRIES}) — retrying in ${waitMs}ms...`);
      await sleep(waitMs);
    }
  }
  throw lastErr;
}

async function main() {
  const outPath = path.resolve('src/data/openFoodFactsThailand.js');
  const seenGtins = new Set();
  const collected = [];

  // Resume from existing valid imported dataset so we never lose already-fetched records
  if (fs.existsSync(outPath)) {
    try {
      const existingMod = await import('file://' + outPath.replace(/\\/g, '/'));
      const existingItems = Array.isArray(existingMod.OPEN_FOOD_FACTS_THAILAND)
        ? existingMod.OPEN_FOOD_FACTS_THAILAND
        : [];
      for (const item of existingItems) {
        if (item?.gtin && !seenGtins.has(item.gtin)) {
          seenGtins.add(item.gtin);
          collected.push(item);
        }
      }
      console.log(`Loaded ${collected.length} existing Open Food Facts items to merge.`);
    } catch {
      // fresh run
    }
  }

  const stats = {
    fetchedRaw: 0,
    rejectedInvalidGtin: 0,
    rejectedNoName: 0,
    rejectedDuplicate: 0,
    bucketsFetched: 0,
    bucketsFailed: 0,
  };

  for (const bucket of QUERY_BUCKETS) {
    if (collected.length >= TARGET_COUNT) break;
    console.log(`Fetching ${bucket.label} (collected ${collected.length}/${TARGET_COUNT})...`);
    let json;
    try {
      json = await fetchBucketWithRetry(bucket);
      stats.bucketsFetched++;
    } catch (err) {
      stats.bucketsFailed++;
      console.warn(`  Skipping ${bucket.label}: ${err.message}`);
      continue;
    }

    const items = Array.isArray(json?.products) ? json.products : [];
    for (const raw of items) {
      stats.fetchedRaw++;
      const code = String(raw.code || '').trim();
      const check = inspectBarcode(code);

      if (!check.valid || check.isInStore || !['EAN-13', 'EAN-8', 'UPC-A', 'GTIN-14'].includes(check.type)) {
        stats.rejectedInvalidGtin++;
        continue;
      }

      if (seenGtins.has(code)) {
        stats.rejectedDuplicate++;
        continue;
      }

      const nameTh = String(raw.product_name_th || '').trim();
      const nameEn = String(raw.product_name || '').trim();
      const displayName = nameTh || nameEn;

      if (!displayName || displayName.length < 2) {
        stats.rejectedNoName++;
        continue;
      }

      seenGtins.add(code);
      const brand = String(raw.brands || '').split(',')[0].trim();
      const variant = String(raw.quantity || '').trim();
      const imageUrl = String(raw.image_front_small_url || '').trim();
      const isThai = hasThaiChars(displayName);

      collected.push({
        id: `off_${code}`,
        gtin: code,
        barcodeType: check.type,
        productNameTh: displayName,
        productNameEn: nameEn && nameEn !== displayName ? nameEn : '',
        brand,
        category: mapCategory(raw.categories_tags),
        variant,
        unit: guessUnit(displayName, variant),
        imageUrl,
        imageLicense: imageUrl ? 'CC BY-SA 4.0' : 'none',
        dataSource: 'open_food_facts',
        dataCategory: 'external_open_data',
        sourceRecordId: code,
        license: 'ODbL 1.0',
        shareAlike: true,
        hasThaiName: isThai,
        verificationStatus: 'barcode_available',
      });

      if (collected.length >= TARGET_COUNT) break;
    }

    await sleep(1000);
  }

  if (collected.length === 0) {
    throw new Error('No products were collected from Open Food Facts.');
  }

  // Sort Thai GS1 (885) + Thai name items first for best UX in Thai retail stores
  collected.sort((a, b) => {
    const scoreA = (a.gtin.startsWith('885') ? 2 : 0) + (a.hasThaiName ? 1 : 0);
    const scoreB = (b.gtin.startsWith('885') ? 2 : 0) + (b.hasThaiName ? 1 : 0);
    return scoreB - scoreA;
  });

  const withThaiName = collected.filter((x) => x.hasThaiName).length;
  const withImage = collected.filter((x) => Boolean(x.imageUrl)).length;
  const gs1Thailand885 = collected.filter((x) => x.gtin.startsWith('885')).length;
  stats.withThaiName = withThaiName;
  stats.withImage = withImage;
  stats.gs1Thailand885 = gs1Thailand885;

  const header = `/**
 * openFoodFactsThailand.js
 * AUTO-GENERATED from Open Food Facts API v2 (countries_tags_en=thailand)
 * Generated at: ${new Date().toISOString()}
 *
 * LICENSE & ATTRIBUTION (SEPARATED FROM PROPRIETARY DATA):
 *   - Data License: Open Database License (ODbL 1.0) — https://opendatacommons.org/licenses/odbl/
 *   - Image License: Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0)
 *   - Attribution: ข้อมูลจาก Open Food Facts (ODbL 1.0)
 *   - Count: ${collected.length} verified-GTIN Thailand products
 *   - With Thai Name: ${stats.withThaiName}
 *   - With Image URL: ${stats.withImage}
 */

export const OFF_THAILAND_META = ${JSON.stringify(
    {
      importedAt: new Date().toISOString(),
      source: 'Open Food Facts API v2 (thailand)',
      license: 'ODbL 1.0',
      imageLicense: 'CC BY-SA 4.0',
      shareAlike: true,
      totalImported: collected.length,
      ...stats,
    },
    null,
    2
  )};

export const OPEN_FOOD_FACTS_THAILAND = ${JSON.stringify(collected, null, 2)};
`;

  fs.writeFileSync(outPath, header, 'utf8');
  console.log('DONE:', JSON.stringify({ totalImported: collected.length, ...stats }, null, 2));
}

main().catch((err) => {
  console.error('Import failed:', err.message);
  process.exit(1);
});
