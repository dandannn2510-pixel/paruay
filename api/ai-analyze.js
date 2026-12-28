// Vercel Serverless Function: /api/ai-analyze
// Shared Gemini Vision proxy so end-users do NOT need to configure their own API keys.
//
// SECURITY:
//   - Reads GEMINI_API_KEY exclusively from server environment variables (never shipped to browser).
//   - Validates HTTP method, payload size (<= 4 MB), and allowed image MIME types.
//   - Applies best-effort per-IP sliding window rate limiting inside the serverless instance.
//   - Returns honest status on GET /api/ai-analyze so Admin & UI know whether shared AI is live.

const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const MAX_BASE64_LENGTH = 5_500_000; // ~4 MB decoded image
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_PER_MIN = 15;
const DAILY_LIMIT_MAX_PER_IP = 80;

const MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-2.0-flash',
  'gemini-flash-latest',
];

// Best-effort in-memory limiter (note: Vercel scales across multiple instances; set API key budget limits in Google Cloud too)
const ipBuckets = new Map();

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(ip) {
  const now = Date.now();
  const dayKey = new Date(now).toISOString().slice(0, 10);
  const rec = ipBuckets.get(ip) || { hits: [], dayKey, dayCount: 0 };

  if (rec.dayKey !== dayKey) {
    rec.dayKey = dayKey;
    rec.dayCount = 0;
  }
  rec.hits = rec.hits.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);

  if (rec.hits.length >= RATE_LIMIT_MAX_PER_MIN) {
    return { allowed: false, reason: 'ใช้งานถี่เกินไป กรุณารอสักครู่แล้วลองใหม่ (จำกัด 15 ครั้ง/นาที)' };
  }
  if (rec.dayCount >= DAILY_LIMIT_MAX_PER_IP) {
    return { allowed: false, reason: 'ครบโควต้าอ่านรูป AI ประจำวันสำหรับเครื่องนี้แล้ว (จำกัด 80 ครั้ง/วัน)' };
  }

  rec.hits.push(now);
  rec.dayCount += 1;
  ipBuckets.set(ip, rec);

  // Prevent unbounded memory growth
  if (ipBuckets.size > 1000) {
    const oldestKey = ipBuckets.keys().next().value;
    ipBuckets.delete(oldestKey);
  }
  return { allowed: true };
}

const PROMPT_TEXT = `คุณคือระบบช่วยอ่านฉลากสินค้าสำหรับร้านค้าปลีก ร้านของชำ มินิมาร์ท และตลาดสดในประเทศไทย
วิเคราะห์รูปภาพสินค้านี้ แล้วส่งผลลัพธ์กลับมาเป็น JSON ตามโครงสร้างนี้เท่านั้น (ห้ามใส่ markdown code blocks):
{
  "name": "ชื่อสินค้าภาษาไทยแบบกระชับเข้าใจง่าย [ยี่ห้อ] [รสชาติ/ประเภท] [ขนาด/ปริมาตรถ้าเห็น] เช่น เลย์ คลาสสิค รสมันฝรั่งแท้ 42 กรัม, น้ำดื่มคริสตัล 600 มล., มาม่า รสต้มยำกุ้ง 55 กรัม",
  "categoryId": "เลือก 1 ค่าจาก: cat_fresh | cat_veg | cat_raw_bulk | cat_beverage | cat_dry_food | cat_snack | cat_household | cat_service",
  "unit": "หน่วยนับภาษาไทย เช่น ชิ้น, ขวด, กระป๋อง, ซอง, กล่อง, ถุง, กก., มัด, แพ็ก",
  "isWeighted": true หรือ false,
  "suggestedPrice": ราคาขายปลีกโดยประมาณในไทยเป็นตัวเลข หรือ null ถ้าไม่แน่ใจ,
  "suggestedCost": ราคาทุนโดยประมาณเป็นตัวเลข หรือ null ถ้าไม่แน่ใจ,
  "barcode": "ตัวเลขบาร์โค้ดถ้ามองเห็นชัดเจน หรือ null",
  "alternativeNames": ["ชื่อแบบสั้น 1", "ชื่อแบบสั้น 2"]
}`;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();

  // GET = safe health check (never leaks the key)
  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      configured: apiKey.length > 10,
      mode: apiKey.length > 10 ? 'shared_proxy' : 'unconfigured',
      rateLimitPerMin: RATE_LIMIT_MAX_PER_MIN,
      dailyLimitPerIp: DAILY_LIMIT_MAX_PER_IP,
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  if (!apiKey || apiKey.length <= 10) {
    return res.status(503).json({
      ok: false,
      code: 'AI_NOT_CONFIGURED',
      error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์ ระบบจะใช้อ่านฉลากในเครื่องแทน',
    });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    return res.status(429).json({ ok: false, code: 'RATE_LIMITED', error: limit.reason });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: 'รูปแบบข้อมูลไม่ถูกต้อง' });
    }
  }

  const mimeType = String(body?.mimeType || 'image/jpeg').toLowerCase().trim();
  const base64Data = String(body?.base64Data || '').trim();

  if (!ALLOWED_MIME.has(mimeType)) {
    return res.status(400).json({ ok: false, error: 'รองรับเฉพาะไฟล์รูปภาพ JPEG, PNG หรือ WebP' });
  }
  if (!base64Data || base64Data.length < 100) {
    return res.status(400).json({ ok: false, error: 'ไม่พบข้อมูลรูปภาพ' });
  }
  if (base64Data.length > MAX_BASE64_LENGTH) {
    return res.status(413).json({ ok: false, error: 'รูปภาพขนาดใหญ่เกินไป (จำกัดไม่เกิน 4 MB)' });
  }

  let lastError = 'ไม่สามารถเชื่อมต่อบริการอ่านรูปได้';
  for (const model of MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const upstream = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { inline_data: { mime_type: mimeType, data: base64Data } },
                { text: PROMPT_TEXT },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!upstream.ok) {
        const errJson = await upstream.json().catch(() => ({}));
        lastError = errJson?.error?.message || `HTTP ${upstream.status}`;
        if (upstream.status === 429) {
          return res.status(429).json({
            ok: false,
            code: 'UPSTREAM_QUOTA',
            error: 'โควต้า AI กลางเต็มชั่วคราว ลองใหม่อีกสักครู่หรือพิมพ์ชื่อสินค้าเองได้ครับ',
          });
        }
        continue;
      }

      const data = await upstream.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText) continue;

      const cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      if (parsed?.name && String(parsed.name).trim().length > 1) {
        return res.status(200).json({
          ok: true,
          model,
          aiEngine: 'gemini_shared',
          name: String(parsed.name).trim(),
          categoryId: parsed.categoryId || 'cat_dry_food',
          unit: parsed.unit || (parsed.isWeighted ? 'กก.' : 'ชิ้น'),
          isWeighted: Boolean(parsed.isWeighted),
          suggestedPrice: parsed.suggestedPrice ? Number(parsed.suggestedPrice) : null,
          suggestedCost: parsed.suggestedCost ? Number(parsed.suggestedCost) : null,
          barcode: parsed.barcode ? String(parsed.barcode).trim() : null,
          candidates: Array.isArray(parsed.alternativeNames) ? parsed.alternativeNames.slice(0, 4) : [],
        });
      }
    } catch (err) {
      lastError = err?.message || lastError;
    }
  }

  return res.status(502).json({
    ok: false,
    code: 'AI_UPSTREAM_FAILED',
    error: `อ่านรูปไม่สำเร็จ (${lastError})`,
  });
}
