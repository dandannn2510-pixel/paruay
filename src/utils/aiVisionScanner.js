/**
 * aiVisionScanner.js
 * Product recognition engine for Thai grocery and retail POS.
 *
 * Priority order:
 *   1. Shared Vercel Proxy (/api/ai-analyze) — zero setup for shopkeepers, keeps GEMINI_API_KEY
 *      strictly on the server (never leaked to the browser!).
 *   2. Optional personal Gemini API key (only if the shop owner explicitly saved one in Advanced Settings).
 *   3. Local Thai Retail Semantic Parser + Tesseract OCR fallback (works offline, 0 THB).
 */

export const GEMINI_API_KEY_STORAGE = 'paruay_gemini_api_key';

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
    const res = await fetch('/api/ai-analyze', { method: 'GET' });
    if (!res.ok) {
      _sharedAiStatusCache = { configured: false, checkedAt: Date.now(), reason: `HTTP ${res.status}` };
      return _sharedAiStatusCache;
    }
    const data = await res.json();
    _sharedAiStatusCache = {
      configured: Boolean(data?.configured),
      mode: data?.mode || 'unconfigured',
      rateLimitPerMin: data?.rateLimitPerMin || 15,
      checkedAt: Date.now(),
    };
    return _sharedAiStatusCache;
  } catch {
    _sharedAiStatusCache = { configured: false, checkedAt: Date.now(), reason: 'offline' };
    return _sharedAiStatusCache;
  }
}

export function isUsingCentralDefaultKey() {
  return Boolean(_sharedAiStatusCache?.configured && !getActiveGeminiApiKey());
}

/**
 * Get optional personal Gemini API key stored by the user (never hardcoded).
 */
export function getActiveGeminiApiKey() {
  try {
    const fromStorage = localStorage.getItem(GEMINI_API_KEY_STORAGE);
    if (fromStorage && fromStorage.trim().length > 10) {
      return fromStorage.trim();
    }
  } catch {
    // ignore storage errors
  }

  try {
    if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GEMINI_API_KEY) {
      return import.meta.env.VITE_GEMINI_API_KEY.trim();
    }
  } catch {
    // ignore env errors
  }

  return '';
}

export function setStoredGeminiApiKey(key) {
  try {
    if (!key || !key.trim()) {
      localStorage.removeItem(GEMINI_API_KEY_STORAGE);
    } else {
      localStorage.setItem(GEMINI_API_KEY_STORAGE, key.trim());
    }
  } catch {
    // ignore
  }
}

let cachedWorkingModel = null;

export const RECOMMENDED_VISION_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-2.0-flash',
  'gemini-flash-latest',
];

export async function getBestAvailableModel(apiKey) {
  if (cachedWorkingModel) return cachedWorkingModel;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.models)) {
        const contentModels = data.models
          .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map((m) => m.name.replace(/^models\//, ''))
          .filter((m) => !m.startsWith('gemini-1.'));
        const matched = RECOMMENDED_VISION_MODELS.find((cand) => contentModels.includes(cand));
        if (matched) {
          cachedWorkingModel = matched;
          return matched;
        }
        const anyFlash = contentModels.find((m) => m.includes('flash-lite')) || contentModels.find((m) => m.includes('flash'));
        if (anyFlash) {
          cachedWorkingModel = anyFlash;
          return anyFlash;
        }
      }
    }
  } catch {
    // fallback below
  }
  cachedWorkingModel = 'gemini-flash-lite-latest';
  return cachedWorkingModel;
}

export async function testGeminiApiKey(apiKey) {
  const cleanKey = (apiKey || '').trim();
  if (!cleanKey) {
    return { success: false, error: 'กรุณากรอก API Key' };
  }
  let lastError = null;
  for (const model of RECOMMENDED_VISION_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${cleanKey}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'Reply OK' }] }] }),
      });
      if (response.ok) {
        cachedWorkingModel = model;
        return { success: true, model };
      }
      const errJson = await response.json().catch(() => ({}));
      lastError = new Error(errJson?.error?.message || `HTTP ${response.status}`);
    } catch (err) {
      lastError = err;
    }
  }
  return { success: false, error: `เชื่อมต่อไม่สำเร็จ: ${lastError?.message || 'ตรวจสอบคีย์อีกครั้ง'}` };
}

async function toBase64Payload(imageSource) {
  let dataUrl = '';
  if (typeof imageSource === 'string') {
    dataUrl = imageSource;
  } else if (imageSource instanceof Blob || imageSource instanceof File) {
    dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(imageSource);
    });
  }
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64Data: match[2] };
  }
  return { mimeType: 'image/jpeg', base64Data: dataUrl.replace(/^data:[^;]+;base64,/, '') };
}

/**
 * Primary path: Call shared Vercel Serverless Proxy (/api/ai-analyze) — no user key needed!
 */
async function callSharedProxyVision(base64Payload, onProgress) {
  onProgress?.({ status: 'กำลังอ่านชื่อและประเภทสินค้าจากรูป...', progress: 0.35 });
  const response = await fetch('/api/ai-analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(base64Payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${response.status}`);
  }
  _sharedAiStatusCache = { configured: true, mode: 'shared_proxy', checkedAt: Date.now() };
  onProgress?.({ status: 'อ่านข้อมูลจากรูปเสร็จแล้ว', progress: 0.95 });
  return {
    name: data.name,
    categoryId: data.categoryId || CATEGORY_IDS.DRY_FOOD,
    unit: data.unit || (data.isWeighted ? 'กก.' : 'ชิ้น'),
    isWeighted: Boolean(data.isWeighted),
    suggestedPrice: data.suggestedPrice ?? null,
    suggestedCost: data.suggestedCost ?? null,
    barcode: data.barcode || null,
    candidates: Array.isArray(data.candidates) ? data.candidates : [],
    aiEngine: 'gemini_shared',
  };
}

/**
 * Optional personal key path: Direct call only if user supplied their own API key.
 */
async function callPersonalGeminiVision(base64Payload, apiKey, onProgress) {
  onProgress?.({ status: 'กำลังอ่านข้อมูลสินค้าด้วยคีย์ส่วนตัว...', progress: 0.35 });
  const primaryModel = await getBestAvailableModel(apiKey);
  const models = [primaryModel, ...RECOMMENDED_VISION_MODELS].filter((v, i, a) => a.indexOf(v) === i);
  let lastError = null;

  const promptText = `คุณคือระบบช่วยอ่านฉลากสินค้าสำหรับร้านค้าปลีก ร้านของชำ มินิมาร์ท และตลาดสดในประเทศไทย
วิเคราะห์รูปภาพสินค้านี้ แล้วส่งผลลัพธ์กลับมาเป็น JSON เท่านั้น (ห้ามใส่ markdown code blocks):
{
  "name": "ชื่อสินค้าภาษาไทยแบบกระชับ [ยี่ห้อ] [รสชาติ/ประเภท] [ขนาดถ้าเห็น]",
  "categoryId": "เลือก 1 ค่า: cat_fresh | cat_veg | cat_raw_bulk | cat_beverage | cat_dry_food | cat_snack | cat_household | cat_service",
  "unit": "หน่วยนับภาษาไทย เช่น ชิ้น, ขวด, กระป๋อง, ซอง, กล่อง, ถุง, กก., แพ็ก",
  "isWeighted": true หรือ false,
  "suggestedPrice": ราคาขายปลีกโดยประมาณในไทยเป็นตัวเลข หรือ null,
  "suggestedCost": ราคาทุนโดยประมาณเป็นตัวเลข หรือ null,
  "barcode": "ตัวเลขบาร์โค้ดถ้ามองเห็น หรือ null",
  "alternativeNames": ["ชื่อแบบสั้น 1", "ชื่อแบบสั้น 2"]
}`;

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ inline_data: { mime_type: base64Payload.mimeType, data: base64Payload.base64Data } }, { text: promptText }] }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        }),
      });
      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        lastError = new Error(errJson?.error?.message || `HTTP ${response.status}`);
        continue;
      }
      const resData = await response.json();
      const rawText = resData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText) continue;
      const parsed = JSON.parse(rawText.replace(/```json/gi, '').replace(/```/g, '').trim());
      if (parsed.name && parsed.name.trim().length > 1) {
        return {
          name: parsed.name.trim(),
          categoryId: parsed.categoryId || CATEGORY_IDS.DRY_FOOD,
          unit: parsed.unit || (parsed.isWeighted ? 'กก.' : 'ชิ้น'),
          isWeighted: Boolean(parsed.isWeighted),
          suggestedPrice: parsed.suggestedPrice ? Number(parsed.suggestedPrice) : null,
          suggestedCost: parsed.suggestedCost ? Number(parsed.suggestedCost) : null,
          barcode: parsed.barcode || null,
          candidates: Array.isArray(parsed.alternativeNames) ? parsed.alternativeNames : [],
          aiEngine: 'gemini',
        };
      }
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('อ่านรูปไม่สำเร็จ');
}

// Local Thai Retail Brand Dictionary (offline fallback)
const THAI_BRANDS_CATALOG = [
  { keywords: ['เลย์', 'lay', 'lays'], name: 'เลย์ มันฝรั่งแท้ทอดกรอบ', cat: CATEGORY_IDS.SNACK, unit: 'ซอง', price: 20 },
  { keywords: ['คาราด้า', 'karada'], name: 'ขนมอบกรอบ คาราด้า', cat: CATEGORY_IDS.SNACK, unit: 'ซอง', price: 20 },
  { keywords: ['เถ้าแก่น้อย', 'taokaenoi'], name: 'สาหร่ายทอด เถ้าแก่น้อย', cat: CATEGORY_IDS.SNACK, unit: 'ซอง', price: 39 },
  { keywords: ['ฮานามิ', 'hanami'], name: 'ข้าวเกรียบกุ้ง ฮานามิ', cat: CATEGORY_IDS.SNACK, unit: 'ซอง', price: 20 },
  { keywords: ['โปเต้', 'pote'], name: 'มันฝรั่งกรอบ โปเต้', cat: CATEGORY_IDS.SNACK, unit: 'ซอง', price: 20 },
  { keywords: ['เบนโตะ', 'bento'], name: 'ปลาหมึกอบกรอบ เบนโตะ', cat: CATEGORY_IDS.SNACK, unit: 'ซอง', price: 20 },
  { keywords: ['คิทแคท', 'kitkat'], name: 'ช็อกโกแลต คิทแคท', cat: CATEGORY_IDS.SNACK, unit: 'ชิ้น', price: 15 },
  { keywords: ['โอรีโอ', 'oreo'], name: 'คุกกี้แซนวิช โอรีโอ', cat: CATEGORY_IDS.SNACK, unit: 'ซอง', price: 10 },
  { keywords: ['โค้ก', 'coke', 'coca-cola', 'โคคา-โคลา'], name: 'โค้ก (Coca-Cola)', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง', price: 16 },
  { keywords: ['เป๊ปซี่', 'pepsi'], name: 'เป๊ปซี่ (Pepsi)', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง', price: 16 },
  { keywords: ['สไปรท์', 'sprite'], name: 'สไปรท์ (Sprite)', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง', price: 16 },
  { keywords: ['แฟนต้า', 'fanta'], name: 'แฟนต้า (Fanta)', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง', price: 16 },
  { keywords: ['สิงห์', 'singha'], name: 'น้ำดื่มสิงห์', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด', price: 10 },
  { keywords: ['คริสตัล', 'crystal'], name: 'น้ำดื่มคริสตัล', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด', price: 10 },
  { keywords: ['เนสท์เล่', 'nestle'], name: 'น้ำดื่มเนสท์เล่ เพียวไลฟ์', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด', price: 10 },
  { keywords: ['โออิชิ', 'oishi'], name: 'ชาเขียว โออิชิ', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด', price: 20 },
  { keywords: ['อิชิตัน', 'ichitan'], name: 'ชาเขียว อิชิตัน', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด', price: 20 },
  { keywords: ['คาราบาว', 'carabao'], name: 'คาราบาวแดง', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด', price: 10 },
  { keywords: ['m-150', 'เอ็ม-150', 'm150'], name: 'เอ็ม-150', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด', price: 12 },
  { keywords: ['สปอนเซอร์', 'sponsor'], name: 'สปอนเซอร์', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด', price: 13 },
  { keywords: ['ดัชมิลล์', 'dutch mill'], name: 'นมเปรี้ยว ดัชมิลล์', cat: CATEGORY_IDS.BEVERAGE, unit: 'ขวด', price: 12 },
  { keywords: ['โฟร์โมสต์', 'foremost'], name: 'นมยูเอชที โฟร์โมสต์', cat: CATEGORY_IDS.BEVERAGE, unit: 'กล่อง', price: 13 },
  { keywords: ['แลคตาซอย', 'lactasoy'], name: 'นมถั่วเหลือง แลคตาซอย', cat: CATEGORY_IDS.BEVERAGE, unit: 'กล่อง', price: 12 },
  { keywords: ['ไวตามิลค์', 'vitamilk'], name: 'นมถั่วเหลือง ไวตามิลค์', cat: CATEGORY_IDS.BEVERAGE, unit: 'กล่อง', price: 15 },
  { keywords: ['เนสกาแฟ', 'nescafe'], name: 'เนสกาแฟกระป๋อง', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง', price: 17 },
  { keywords: ['เบอร์ดี้', 'birdy'], name: 'กาแฟเบอร์ดี้', cat: CATEGORY_IDS.BEVERAGE, unit: 'กระป๋อง', price: 17 },
  { keywords: ['มาม่า', 'mama'], name: 'บะหมี่กึ่งสำเร็จรูป มาม่า', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ซอง', price: 7 },
  { keywords: ['ไวไว', 'waiwai'], name: 'บะหมี่กึ่งสำเร็จรูป ไวไว', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ซอง', price: 7 },
  { keywords: ['ยำยำ', 'yumyum'], name: 'บะหมี่กึ่งสำเร็จรูป ยำยำ', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ซอง', price: 7 },
  { keywords: ['คนอร์', 'knorr'], name: 'ซุปก้อน คนอร์', cat: CATEGORY_IDS.DRY_FOOD, unit: 'กล่อง', price: 15 },
  { keywords: ['รสดี', 'rosdee'], name: 'ผงปรุงรส รสดี', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ซอง', price: 10 },
  { keywords: ['ทิพรส', 'tiparos'], name: 'น้ำปลาแท้ ทิพรส', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ขวด', price: 32 },
  { keywords: ['ภูเขาทอง', 'golden mountain'], name: 'ซอสปรุงรสฝาเขียว ภูเขาทอง', cat: CATEGORY_IDS.DRY_FOOD, unit: 'ขวด', price: 25 },
  { keywords: ['ซันไลต์', 'sunlight'], name: 'น้ำยาล้างจาน ซันไลต์', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'ถุง', price: 18 },
  { keywords: ['บรีส', 'breeze'], name: 'ผงซักฟอก บรีส เอกเซล', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'ถุง', price: 35 },
  { keywords: ['ดาวน์นี่', 'downy'], name: 'น้ำยาปรับผ้านุ่ม ดาวน์นี่', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'ซอง', price: 20 },
  { keywords: ['คอมฟอร์ท', 'comfort'], name: 'น้ำยาปรับผ้านุ่ม คอมฟอร์ท', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'ซอง', price: 15 },
  { keywords: ['ไฮยีน', 'hygiene'], name: 'น้ำยาปรับผ้านุ่ม ไฮยีน', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'ซอง', price: 15 },
  { keywords: ['คอลเกต', 'colgate'], name: 'ยาสีฟัน คอลเกต', cat: CATEGORY_IDS.HOUSEHOLD, unit: 'หลอด', price: 39 },
  { keywords: ['หมู', 'เนื้อหมู', 'หมูสับ'], name: 'หมูสด', cat: CATEGORY_IDS.FRESH, unit: 'กก.', isWeighted: true, price: 150 },
  { keywords: ['ไก่', 'อกไก่', 'น่องไก่'], name: 'ไก่สด', cat: CATEGORY_IDS.FRESH, unit: 'กก.', isWeighted: true, price: 95 },
  { keywords: ['ไข่ไก่', 'ไข่'], name: 'ไข่ไก่สด', cat: CATEGORY_IDS.FRESH, unit: 'แผง', isWeighted: false, price: 125 },
];

async function parseWithLocalSemanticEngine(imageSource, onProgress) {
  onProgress?.({ status: 'กำลังอ่านตัวหนังสือจากฉลากในเครื่อง...', progress: 0.35 });
  let rawText = '';
  try {
    const { extractProductNameFromImage } = await import('./ocrLabelScanner');
    const ocrRes = await extractProductNameFromImage(imageSource, onProgress);
    rawText = (ocrRes.rawText || ocrRes.bestName || '').toLowerCase();
  } catch {
    // ignore OCR fallback error
  }

  let detectedSize = '';
  const sizeMatch = rawText.match(/(\d+\.?\d*)\s*(มล\.|กรัม|ก\.|กก\.|ลิตร|ml|g|kg|l)\b/i);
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
      suggestedPrice: bestMatch.price,
      suggestedCost: Math.round(bestMatch.price * 0.78),
      barcode: null,
      candidates: [fullName, bestMatch.name],
      aiEngine: 'local_semantic',
    };
  }

  const cleanLine =
    rawText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length >= 3 && !/^\d+$/.test(l))[0] || '';

  return {
    name: cleanLine || '',
    categoryId: CATEGORY_IDS.DRY_FOOD,
    unit: 'ชิ้น',
    isWeighted: false,
    suggestedPrice: null,
    suggestedCost: null,
    barcode: null,
    candidates: cleanLine ? [cleanLine] : [],
    aiEngine: 'local_ocr',
    isFallback: true,
  };
}

/**
 * Main product photo recognition entry point:
 *   1. Personal key (if user explicitly saved one)
 *   2. Shared server proxy (/api/ai-analyze) — zero setup for ordinary users!
 *   3. Local Thai OCR dictionary fallback (offline-ready)
 */
export async function analyzeProductWithAI(imageSource, options = {}) {
  const { onProgress } = options;
  const personalKey = (options.apiKey || getActiveGeminiApiKey()).trim();
  const base64Payload = await toBase64Payload(imageSource);

  // 1. Personal key override (optional)
  if (personalKey) {
    try {
      const res = await callPersonalGeminiVision(base64Payload, personalKey, onProgress);
      onProgress?.({ status: 'อ่านข้อมูลสินค้าเสร็จแล้ว', progress: 1 });
      return { success: true, ...res };
    } catch (err) {
      console.warn('Personal Gemini key failed, falling back to shared proxy/local:', err);
    }
  }

  // 2. Shared server proxy (default for all users — no key setup required!)
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const sharedRes = await callSharedProxyVision(base64Payload, onProgress);
      return { success: true, ...sharedRes };
    } catch (err) {
      console.warn('Shared AI proxy unavailable, falling back to local OCR:', err?.message);
    }
  }

  // 3. Offline local OCR fallback
  const localResult = await parseWithLocalSemanticEngine(imageSource, onProgress);
  onProgress?.({ status: 'ประมวลผลเสร็จสิ้น', progress: 1 });
  return { success: true, hasGeminiKey: Boolean(personalKey), ...localResult };
}
