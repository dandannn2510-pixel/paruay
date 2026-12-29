// Product label reader. There are no provider credentials in this browser.
import { getSupabaseClient } from './supabase.js';
import { compressImageFile } from './imageUtils.js';

export const CATEGORY_IDS = {
  FRESH: 'cat_fresh',
  VEG: 'cat_veg',
  RAW_BULK: 'cat_raw_bulk',
  BEVERAGE: 'cat_beverage',
  DRY_FOOD: 'cat_dry_food',
  SNACK: 'cat_snack',
  HOUSEHOLD: 'cat_household',
  SERVICE: 'cat_service',
};

let _sharedAiStatusCache = null; // { configured: boolean, checkedAt: number }

/**
 * Probe whether the server's shared Gemini proxy (/api/ai-analyze) is configured.
 */
export async function checkSharedAiStatus(force = false) {
  if (!force && _sharedAiStatusCache && Date.now() - _sharedAiStatusCache.checkedAt < 120_000) {
    return _sharedAiStatusCache;
  }
  try {
    const res = await fetch('/api/ai-analyze', { method: 'GET', signal: AbortSignal.timeout(3000) });
    if (!res.ok) {
      _sharedAiStatusCache = { configured: false, checkedAt: Date.now(), reason: `HTTP ${res.status}` };
      return _sharedAiStatusCache;
    }
    const data = await res.json();
    _sharedAiStatusCache = {
      configured: Boolean(data?.configured),
      mode: data?.mode || 'unconfigured',
      rateLimitPerMin: data?.rateLimitPerMin || 5,
      checkedAt: Date.now(),
    };
    return _sharedAiStatusCache;
  } catch {
    _sharedAiStatusCache = { configured: false, checkedAt: Date.now(), reason: 'offline' };
    return _sharedAiStatusCache;
  }
}

async function callSharedProxyVision(imageSource, storeId, onProgress) {
  const client = getSupabaseClient();
  if (!client) throw new Error('ไม่พบการเข้าสู่ระบบ');
  const { data } = await client.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('กรุณาเข้าสู่ระบบอีกครั้ง');
  const image = typeof imageSource === 'string'
    ? await (await fetch(imageSource)).blob()
    : imageSource;
  // Export photos through canvas to remove camera metadata and bound image dimensions.
  const jpeg = await compressImageFile(image, 1080, 0.84);
  const base64Data = jpeg.split(',')[1];
  onProgress?.({ status: 'กำลังอ่านฉลากด้วย Google Gemini…', progress: 0.35 });
  const response = await fetch('/api/ai-analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ base64Data, mimeType: 'image/jpeg', storeId }),
    signal: AbortSignal.timeout(18000),
    redirect: 'error',
  });
  const product = await response.json().catch(() => ({}));
  if (!response.ok || product?.ok !== true || !product.name) {
    const error = new Error('อ่านรูปส่วนกลางไม่สำเร็จ');
    if (typeof product.error === 'string') error.userMessage = product.error;
    throw error;
  }
  return product;
}

// Local Thai Retail Brand Dictionary (offline fallback)
const THAI_BRANDS_CATALOG = [
  { keywords: ['เลย์', 'lay', 'lays'], name: 'เลย์ มันฝรั่งแท้ทอดกรอบ', cat: CATEGORY_IDS.SNACK, unit: 'ซอง' },
  { keywords: ['คาราด้า', 'karada'], name: 'ขนมอบกรอบ คาราด้า', cat: CATEGORY_IDS.SNACK, unit: 'ซอง' },
  { keywords: ['เถ้าแก่น้อย', 'taokaenoi'], name: 'สาหร่ายทอด เถ้าแก่น้อย', cat: CATEGORY_IDS.SNACK, unit: 'ซอง' },
  { keywords: ['ฮานามิ', 'hanami'], name: 'ข้าวเกรียบกุ้ง ฮานามิ', cat: CATEGORY_IDS.SNACK, unit: 'ซอง' },
  { keywords: ['โปเต้', 'pote'], name: 'มันฝรั่งกรอบ โปเต้', cat: CATEGORY_IDS.SNACK, unit: 'ซอง' },
  { keywords: ['เบนโตะ', 'bento'], name: 'ปลาหมึกอบกรอบ เบนโตะ', cat: CATEGORY_IDS.SNACK, unit: 'ซอง' },
  { keywords: ['คิทแคท', 'kitkat'], name: 'ช็อกโกแลต คิทแคท', cat: CATEGORY_IDS.SNACK, unit: 'ชิ้น' },
  { keywords: ['โอรีโอ', 'oreo'], name: 'คุกกี้แซนวิช โอรีโอ', cat: CATEGORY_IDS.SNACK, unit: 'ซอง' },
  { keywords: ['โค้ก', 'coke', 'coca-cola', 'โคคา-โคลา'], name: 'โค้ก (Coca-Cola)', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง' },
  { keywords: ['เป๊ปซี่', 'pepsi'], name: 'เป๊ปซี่ (Pepsi)', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง' },
  { keywords: ['สไปรท์', 'sprite'], name: 'สไปรท์ (Sprite)', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง' },
  { keywords: ['แฟนต้า', 'fanta'], name: 'แฟนต้า (Fanta)', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง' },
  { keywords: ['สิงห์', 'singha'], name: 'น้ำดื่มสิงห์', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด' },
  { keywords: ['คริสตัล', 'crystal'], name: 'น้ำดื่มคริสตัล', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด' },
  { keywords: ['เนสท์เล่', 'nestle'], name: 'น้ำดื่มเนสท์เล่ เพียวไลฟ์', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด' },
  { keywords: ['โออิชิ', 'oishi'], name: 'ชาเขียว โออิชิ', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด' },
  { keywords: ['อิชิตัน', 'ichitan'], name: 'ชาเขียว อิชิตัน', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด' },
  { keywords: ['คาราบาว', 'carabao'], name: 'คาราบาวแดง', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด' },
  { keywords: ['m-150', 'เอ็ม-150', 'm150'], name: 'เอ็ม-150', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด' },
  { keywords: ['สปอนเซอร์', 'sponsor'], name: 'สปอนเซอร์', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด' },
  { keywords: ['ดัชมิลล์', 'dutch mill'], name: 'นมเปรี้ยว ดัชมิลล์', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด' },
  { keywords: ['โฟร์โมสต์', 'foremost'], name: 'นมยูเอชที โฟร์โมสต์', cat: CATEGORY_IDS.BEVERAGE, unit: 'กล่อง' },
  { keywords: ['แลคตาซอย', 'lactasoy'], name: 'นมถั่วเหลือง แลคตาซอย', cat: CATEGORY_IDS.BEVERAGE, unit: 'กล่อง' },
  { keywords: ['ไวตามิลค์', 'vitamilk'], name: 'นมถั่วเหลือง ไวตามิลค์', cat: CATEGORY_IDS.BEVERAGE, unit: 'กล่อง' },
  { keywords: ['เนสกาแฟ', 'nescafe'], name: 'เนสกาแฟกระป๋อง', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง' },
  { keywords: ['เบอร์ดี้', 'birdy'], name: 'กาแฟเบอร์ดี้', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง' },
  { keywords: ['มาม่า', 'mama'], name: 'บะหมี่กึ่งสำเร็จรูป มาม่า', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ซอง' },
  { keywords: ['ไวไว', 'waiwai'], name: 'บะหมี่กึ่งสำเร็จรูป ไวไว', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ซอง' },
  { keywords: ['ยำยำ', 'yumyum'], name: 'บะหมี่กึ่งสำเร็จรูป ยำยำ', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ซอง' },
  { keywords: ['คนอร์', 'knorr'], name: 'ซุปก้อน คนอร์', cat: CATEGORY_IDS.DRY_FOOD, unit: 'กล่อง' },
  { keywords: ['รสดี', 'rosdee'], name: 'ผงปรุงรส รสดี', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ซอง' },
  { keywords: ['ทิพรส', 'tiparos'], name: 'น้ำปลาแท้ ทิพรส', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ขวด' },
  { keywords: ['ภูเขาทอง', 'golden mountain'], name: 'ซอสปรุงรสฝาเขียว ภูเขาทอง', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ขวด' },
  { keywords: ['ซันไลต์', 'sunlight'], name: 'น้ำยาล้างจาน ซันไลต์', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'ถุง' },
  { keywords: ['บรีส', 'breeze'], name: 'ผงซักฟอก บรีส เอกเซล', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'ถุง' },
  { keywords: ['ดาวน์นี่', 'downy'], name: 'น้ำยาปรับผ้านุ่ม ดาวน์นี่', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'ซอง' },
  { keywords: ['คอมฟอร์ท', 'comfort'], name: 'น้ำยาปรับผ้านุ่ม คอมฟอร์ท', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'ซอง' },
  { keywords: ['ไฮยีน', 'hygiene'], name: 'น้ำยาปรับผ้านุ่ม ไฮยีน', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'ซอง' },
  { keywords: ['คอลเกต', 'colgate'], name: 'ยาสีฟัน คอลเกต', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'หลอด' },
  { keywords: ['หมู', 'เนื้อหมู', 'หมูสับ'], name: 'หมูสด', cat: CATEGORY_IDS.FRESH, unit: 'กก.', isWeighted: true },
  { keywords: ['ไก่', 'อกไก่', 'น่องไก่'], name: 'ไก่สด', cat: CATEGORY_IDS.FRESH, unit: 'กก.', isWeighted: true },
  { keywords: ['ไข่ไก่', 'ไข่'], name: 'ไข่ไก่สด', cat: CATEGORY_IDS.FRESH, unit: 'แผง', isWeighted: false },
];

async function parseWithLocalSemanticEngine(imageSource, onProgress) {
  onProgress?.({ status: 'กำลังอ่านตัวหนังสือจากฉลากในเครื่อง...', progress: 0.35 });
  let rawText = '';
  let ranked = [];
  try {
    const { extractProductNameFromImage } = await import('./ocrLabelScanner.js');
    const ocrRes = await extractProductNameFromImage(imageSource, onProgress);
    rawText = (ocrRes.rawText || ocrRes.bestName || '').toLowerCase();
    ranked = ocrRes.candidates || [];
  } catch {
    // ignore OCR fallback error
  }

  let detectedSize = '';
  const sizeMatch = rawText.match(/(\d+\.?\d*)\s*(มล\.|กรัม|ก\.|กก\.|ลิตร|ml|g|kg|l)(?!\p{L})/iu);
  if (sizeMatch) {
    detectedSize = `${sizeMatch[1]} ${sizeMatch[2]}`;
  }

  let bestMatch = null;
  let bestScore = 0;
  for (const item of THAI_BRANDS_CATALOG) {
    for (const kw of item.keywords) {
      if (rawText.includes(kw.toLowerCase()) && kw.length * 2 > bestScore) {
        bestScore = kw.length * 2;
        bestMatch = item;
      }
    }
  }

  if (bestMatch) {
    const fullName = detectedSize ? `${bestMatch.name} ${detectedSize}` : bestMatch.name;
    return {
      name: fullName,
      categoryId: bestMatch.cat,
      unit: bestMatch.unit,
      isWeighted: Boolean(bestMatch.isWeighted),
      candidates: [...new Set([fullName, bestMatch.name, ...ranked])],
      aiEngine: 'local_semantic',
    };
  }

  return {
    name: ranked[0] || '',
    candidates: ranked,
    aiEngine: 'local_ocr',
    isFallback: true,
  };
}

// Local unless the signed-in user explicitly agrees to send this photo.
// Neither OCR nor Gemini can infer a shop's cost, stock, selling price or barcode.
export async function analyzeProductWithAI(imageSource, options = {}) {
  const { onProgress, storeId, askPermission } = options;
  let notice = '';
  if (typeof imageSource === 'string' && !/^data:image\/(jpeg|png|webp);base64,/i.test(imageSource)) {
    return { success: false, notice: 'เลือกรูปฉลากจากเครื่องหรือถ่ายรูปใหม่' };
  }
  if (storeId && askPermission && globalThis.navigator?.onLine !== false) {
    const status = await checkSharedAiStatus();
    if (status.configured) {
      const choice = await askPermission();
      if (choice === 'manual') return { success: false, notice: 'พิมพ์ชื่อสินค้าเองได้เลย' };
      if (choice === 'shared') {
        try {
          const result = await callSharedProxyVision(imageSource, storeId, onProgress);
          return { ...result, success: true, notice: 'Gemini ช่วยอ่านแล้ว โปรดตรวจชื่ออีกครั้ง' };
        } catch (error) {
          notice = (error?.userMessage || 'บริการอ่านรูปส่วนกลางไม่พร้อม') + ' ';
        }
      }
    }
  }
  const result = await parseWithLocalSemanticEngine(imageSource, onProgress);
  onProgress?.({ status: 'ประมวลผลเสร็จสิ้น', progress: 1 });
  return {
    ...result,
    success: Boolean(result.name),
    notice: notice + (result.name ? 'อ่านด้วยเครื่องนี้แล้ว โปรดตรวจชื่ออีกครั้ง' : 'อ่านรูปไม่ได้ กรุณาพิมพ์ชื่อสินค้าเอง'),
  };
}
