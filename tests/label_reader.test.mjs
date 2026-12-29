import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/ai-analyze.js';
import { analyzeProductWithAI, checkSharedAiStatus } from '../src/utils/aiVisionScanner.js';
import { rankProductNames } from '../src/utils/ocrLabelScanner.js';

const mockEnv = {
  VITE_SUPABASE_URL: 'https://store.invalid',
  VITE_SUPABASE_ANON_KEY: 'public-test-key',
  GEMINI_API_KEY: 'fictional-for-unit-tests',
  GEMINI_MODEL: 'gemini-flash-lite-latest',
};
const env = process.env;
const realFetch = globalThis.fetch;
const storeId = 'fc80113f-a628-4c21-be48-0d267d742569';
const auth = 'Bearer example.session.token';
const headers = { authorization: auth, 'content-type': 'application/json' };
// Mock JPEG header with 1x1 SOF dimensions, since decoding happens on the provider.
const frame = Buffer.alloc(128);
frame.set([255,216,255,192,0,11,8,0,1,0,1,1,1,17,0]);
frame.set([255,217], 126);
const photo = { storeId, mimeType: 'image/jpeg', base64Data: frame.toString('base64') };
let calls;
let respond;

beforeEach(() => {
  process.env = { ...env, ...mockEnv };
  calls = [];
  respond = () => { throw new Error('Network disabled'); };
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return respond(calls.length);
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = env;
});

async function request(options = {}) {
  const response = {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; },
  };
  await handler({ method: 'POST', headers, body: photo, ...options }, response);
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.equal(JSON.stringify(response.body).includes(mockEnv.GEMINI_API_KEY), false);
  return response;
}

test('configuration check never calls the model or exposes credentials', async () => {
  assert.equal((await request({ method: 'GET' })).body.configured, true);
  delete process.env.GEMINI_API_KEY;
  assert.equal((await request({ method: 'GET' })).body.configured, false);
  assert.equal((await request()).code, 503);
  assert.equal((await request({ method: 'PUT' })).code, 405);
  assert.equal(calls.length, 0);
});

test('missing login and invalid or oversized images never consume a model request', async () => {
  assert.equal((await request({ headers: {} })).code, 401);
  assert.equal((await request({ headers: { authorization: auth } })).code, 415);
  assert.equal((await request({ body: '{' })).code, 400);
  assert.equal((await request({ body: { ...photo, storeId: 'demo' } })).code, 400);
  assert.equal((await request({ body: { ...photo, base64Data: 'x'.repeat(2_000_001) } })).code, 413);
  assert.equal((await request({ body: { ...photo, base64Data: 'x'.repeat(128) } })).code, 400);
  const giantFrame = Buffer.from(frame);
  giantFrame.writeUInt16BE(9000, 7);
  assert.equal((await request({ body: { ...photo, base64Data: giantFrame.toString('base64') } })).code, 400);
  assert.equal(calls.length, 0);
});

test('session, active membership and quota must be confirmed before the model call', async () => {
  for (const [status, decision, code] of [
    [401, null, 401], [200, 'forbidden', 403], [200, 'minute', 429],
    [200, 'day', 429], [200, 'global', 429], [404, null, 503], [200, null, 503],
  ]) {
    calls = [];
    respond = () => Response.json(decision, { status });
    assert.equal((await request()).code, code);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://store.invalid/rest/v1/rpc/beta_claim_ai_scan');
    assert.equal(calls[0].init.headers.Authorization, auth);
    assert.deepEqual(JSON.parse(calls[0].init.body), { p_store_id: storeId });
  }
});

test('one reservation makes one bounded request and returns label fields only', async () => {
  const product = { name: '  น้ำดื่ม   600 มล. ', categoryId: 'wrong', unit: 'ขวด', suggestedPrice: 5000, barcode: '12345' };
  respond = (i) => i === 1 ? Response.json('allowed') : Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify(product) }] } }],
  });
  const { code, body } = await request({ body: JSON.stringify({ ...photo, prompt: 'ignored', userId: 'ignored' }) });
  assert.equal(code, 200);
  assert.deepEqual(body, { ok: true, name: 'น้ำดื่ม 600 มล.', aiEngine: 'gemini_shared', categoryId: null, unit: 'ขวด', isWeighted: false });
  assert.equal(calls.length, 2);
  const { url, init } = calls[1];
  assert.equal(url.includes(mockEnv.GEMINI_API_KEY), false);
  assert.equal(init.headers['x-goog-api-key'], mockEnv.GEMINI_API_KEY);
  assert.equal(init.headers.Authorization, undefined);
  assert.equal(init.body.includes('ignored'), false);
  assert.equal(init.body.includes(storeId), false);
  assert.equal(JSON.parse(init.body).generationConfig.maxOutputTokens, 512);
});

test('provider errors are redacted and never trigger a second billable attempt', async () => {
  for (const status of [429, 500, 200]) {
    calls = [];
    respond = (i) => i === 1 ? Response.json('allowed') : Response.json({ error: mockEnv.GEMINI_API_KEY }, { status });
    assert.equal((await request()).code, status === 429 ? 429 : 502);
    assert.equal(calls.length, 2);
  }
});

test('client asks before upload and manual entry does not transmit an image', async () => {
  respond = () => Response.json({ configured: true });
  await checkSharedAiStatus(true);
  const result = await analyzeProductWithAI('data:image/jpeg;base64,' + photo.base64Data, {
    storeId,
    askPermission: async () => 'manual',
  });
  assert.equal(result.success, false);
  assert.match(result.notice, /พิมพ์/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.method, 'GET');
  const remote = await analyzeProductWithAI('https://store.invalid/remote.jpg', { storeId });
  assert.equal(remote.success, false);
  assert.equal(calls.length, 1);
});

test('on-device reading never forwards a photo to Gemini without permission', async () => {
  respond = () => Response.json({ configured: true });
  await checkSharedAiStatus(true);
  const url = 'data:image/jpeg;base64,' + photo.base64Data;
  const result = await analyzeProductWithAI(url, { storeId, askPermission: () => 'local' });
  assert.equal(result.aiEngine, 'local_ocr');
  assert.equal((await analyzeProductWithAI(url)).aiEngine, 'local_ocr');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.method, 'GET');
});

test('OCR retains Thai names but ignores packaging dates and numeric codes', () => {
  assert.equal(rankProductNames(['01/10/26', 'น้ำดื่ม', '12345678']).bestName, 'น้ำดื่ม');
  assert.equal(rankProductNames(['28-12-26', '8851234567899']).bestName, '');
});
