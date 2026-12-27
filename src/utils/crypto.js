/**
 * crypto.js
 * OWASP-aligned Key Derivation (PBKDF2-HMAC-SHA256 with random per-secret salt)
 * for local offline PINs and local-only fallback accounts.
 *
 * NOTE: For real production multi-device user accounts, Supabase Auth (bcrypt/GoTrue)
 * is the primary Authentication Provider. PBKDF2-HMAC-SHA256 (120,000 iterations)
 * is used ONLY for local store PINs and local offline-only mode so plain SHA-256
 * is never used for password storage.
 */

const PBKDF2_ITERATIONS = 120_000;

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const clean = String(hex || '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function randomSaltHex(byteLen = 16) {
  const bytes = new Uint8Array(byteLen);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLen; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytesToHex(bytes);
}

function timingSafeEqual(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  if (s1.length !== s2.length) return false;
  let diff = 0;
  for (let i = 0; i < s1.length; i++) {
    diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePbkdf2Hex(secret, saltHex, iterations = PBKDF2_ITERATIONS) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(secret ?? '')),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

/**
 * Hash a password or PIN with OWASP-aligned PBKDF2-HMAC-SHA256 + random 16-byte salt.
 * Output format: `pbkdf2_sha256$<iterations>$<saltHex>$<hashHex>`
 */
export async function hashSecret(secret, contextSalt = '') {
  const material = contextSalt ? `${contextSalt}:${String(secret ?? '')}` : String(secret ?? '');
  const saltHex = randomSaltHex(16);
  const derived = await derivePbkdf2Hex(material, saltHex, PBKDF2_ITERATIONS);
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${saltHex}$${derived}`;
}

/**
 * Constant-time verification supporting PBKDF2-HMAC-SHA256 hashes
 * (plus graceful verification of legacy v2 `sha256_` hashes so existing test users aren't locked out).
 */
export async function verifySecret(secret, storedHash, contextSalt = '') {
  if (!storedHash || typeof storedHash !== 'string') return false;

  if (storedHash.startsWith('pbkdf2_sha256$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!Number.isFinite(iterations) || iterations < 1000 || !saltHex || !expectedHex) return false;
    const material = contextSalt ? `${contextSalt}:${String(secret ?? '')}` : String(secret ?? '');
    const actualHex = await derivePbkdf2Hex(material, saltHex, iterations);
    return timingSafeEqual(actualHex, expectedHex);
  }

  // Legacy migration-only verification (never used for new hashes)
  if (storedHash.startsWith('sha256_') && typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`${contextSalt || 'paruay_v2_salt'}:${String(secret ?? '')}`);
    const buf = await crypto.subtle.digest('SHA-256', data);
    const legacy = 'sha256_' + bytesToHex(new Uint8Array(buf));
    return timingSafeEqual(legacy, storedHash);
  }

  return false;
}

export function generateIdempotencyKey(prefix = 'op') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
