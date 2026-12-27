/**
 * crypto.js
 * Secure hashing utilities for PINs and local passwords using Web Crypto API (SHA-256).
 * Never stores plain-text PINs or passwords.
 */

function fallbackHash(input) {
  // Deterministic SHA-like mixing fallback for non-secure test contexts without subtle crypto
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'fb_' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export async function sha256Hex(message) {
  const str = String(message ?? '');
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(str);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return 'sha256_' + hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback below
  }
  return fallbackHash(str);
}

export async function hashSecret(secret, salt = 'paruay_v2_salt') {
  return sha256Hex(`${salt}:${String(secret)}`);
}

export async function verifySecret(secret, storedHash, salt = 'paruay_v2_salt') {
  if (!storedHash) return false;
  const computed = await hashSecret(secret, salt);
  return computed === storedHash;
}

export function generateIdempotencyKey(prefix = 'op') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
