/**
 * supabase.js
 * Clean, zero-hardcoded-secrets Supabase client factory.
 * Supports:
 *   1. Vite env vars (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
 *   2. User-configured credentials stored in localStorage (Settings view)
 *   3. Returns null cleanly when running in Local-First / Offline / Demo mode
 *
 * SECURITY: Never hardcode API keys or Service Role keys in client source code.
 */

import { createClient } from '@supabase/supabase-js';

let cachedClient = null;
let lastUrl = '';
let lastKey = '';

export function getSupabaseConfig(customUrl = null, customKey = null) {
  const envUrl = import.meta.env ? import.meta.env.VITE_SUPABASE_URL : '';
  const envKey = import.meta.env ? import.meta.env.VITE_SUPABASE_ANON_KEY : '';

  let storedUrl = '';
  let storedKey = '';
  try {
    if (typeof localStorage !== 'undefined') {
      storedUrl = localStorage.getItem('paruay_supabase_url') || '';
      storedKey = localStorage.getItem('paruay_supabase_anon_key') || '';
    }
  } catch {
    // Ignore storage restriction
  }

  if (storedUrl.trim().replace(/\/+$/, '') === 'https://zyyizjwlpzplqpfnaqtn.supabase.co') {
    storedUrl = '';
    storedKey = '';
  }
  const url = String(customUrl || storedUrl || envUrl || '').trim();
  const key = String(customKey || storedKey || envKey || '').trim();

  return {
    url,
    key,
    configured: Boolean(url && key),
    source: customUrl ? 'custom' : storedUrl ? 'local_settings' : envUrl ? 'env' : 'none',
  };
}

/**
 * Get or create Supabase client instance with session persistence enabled for Multi-Tenant Auth.
 */
export function getSupabaseClient(customUrl = null, customKey = null) {
  const { url, key, configured } = getSupabaseConfig(customUrl, customKey);
  if (!configured) {
    return null;
  }

  if (cachedClient && lastUrl === url && lastKey === key) {
    return cachedClient;
  }

  try {
    cachedClient = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    lastUrl = url;
    lastKey = key;
    return cachedClient;
  } catch (err) {
    console.error('Failed to initialize Supabase client:', err);
    return null;
  }
}

/**
 * Test Supabase connection (supports both new multi-tenant schema and legacy schema).
 */
export async function testSupabaseConnection(url, key) {
  try {
    if (!url || !key) {
      return { success: false, message: 'กรุณากรอก Project URL และ Anon Key' };
    }
    const client = createClient(url.trim(), key.trim(), { auth: { persistSession: false } });
    // Check health or legacy products table
    const { error: healthErr } = await client.from('system_health').select('id').limit(1);
    if (!healthErr) {
      return { success: true, schemaVersion: 'v2_multi_tenant' };
    }
    const { error: legacyErr } = await client.from('products').select('id').limit(1);
    if (!legacyErr || legacyErr.code === 'PGRST116') {
      return { success: true, schemaVersion: 'v1_legacy' };
    }
    return { success: false, message: legacyErr.message || healthErr.message };
  } catch (err) {
    return { success: false, message: err?.message || 'เชื่อมต่อฐานข้อมูลไม่สำเร็จ' };
  }
}
