/**
 * localDb.js
 * IndexedDB Local-First storage engine for PARUAY POS.
 * Solves both localStorage 5 MB quota crashes AND Supabase Free Tier sleep/storage limits:
 *   - Stores each store's data in isolated storeId-scoped keys (multi-tenant safe).
 *   - Supports hundreds of MBs per browser/device without crashing.
 *   - Falls back cleanly to in-memory/localStorage in non-browser test environments.
 */

const DB_NAME = 'paruay_pos_saas_v2';
const DB_VERSION = 1;
const STORE_KV = 'store_kv';
const STORE_SYNC_QUEUE = 'sync_queue';
const STORE_PRODUCT_CACHE = 'product_hub_cache';

const memoryFallback = new Map();

function hasIndexedDB() {
  return typeof indexedDB !== 'undefined';
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDB()) {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        const q = db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'idempotencyKey' });
        q.createIndex('storeId', 'storeId', { unique: false });
        q.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PRODUCT_CACHE)) {
        const c = db.createObjectStore(STORE_PRODUCT_CACHE, { keyPath: 'barcode' });
        c.createIndex('expiresAt', 'expiresAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet(key) {
  try {
    const db = await openDb();
    if (!db) return memoryFallback.get(key) ?? null;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

export async function idbSet(key, value) {
  memoryFallback.set(key, value);
  try {
    const db = await openDb();
    if (!db) return true;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

export async function idbDelete(key) {
  memoryFallback.delete(key);
  try {
    const db = await openDb();
    if (!db) return true;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

// ----------------------------------------------------------------------------
// Offline Sync Queue Persistence (Idempotency Key = Primary Key)
// ----------------------------------------------------------------------------
// A receipt can be shown only once both the sale and the retry record commit.
export async function commitSale(bundle,sale) {
  const db=await openDb();
  if (!db) throw new Error('No persistent storage');
  const key='tenant_bundle_'+bundle.storeId;
  const now=new Date().toISOString();
  try {
    await new Promise((resolve,reject)=>{
      const tx=db.transaction([STORE_KV,STORE_SYNC_QUEUE],'readwrite',{durability:'strict'});
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error);
      tx.objectStore(STORE_KV).put(bundle,key);
      tx.objectStore(STORE_SYNC_QUEUE).add({idempotencyKey:sale.idempotencyKey,
        storeId:bundle.storeId,type:'sale',payload:sale,status:'pending',retries:0,createdAt:now,updatedAt:now});
    });
    memoryFallback.set(key,bundle);
  } finally { db.close(); }
}

export async function enqueueSyncOp(operation) {
  const record = {
    idempotencyKey: operation.idempotencyKey,
    storeId: operation.storeId,
    type: operation.type, // 'sale' | 'refund' | 'restock' | 'product_upsert' | 'product_delete' | 'expense' | 'shift'
    payload: operation.payload,
    status: 'pending', // 'pending' | 'synced' | 'failed' | 'conflict'
    retries: 0,
    lastError: null,
    createdAt: operation.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  memoryFallback.set(`queue:${record.idempotencyKey}`, record);
  try {
    const db = await openDb();
    if (!db) return record;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
      tx.objectStore(STORE_SYNC_QUEUE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    return record;
  } catch {
    return record;
  }
}

export async function listSyncOps(storeId) {
  try {
    const db = await openDb();
    if (!db) {
      return Array.from(memoryFallback.entries())
        .filter(([k, v]) => k.startsWith('queue:') && (!storeId || v.storeId === storeId))
        .map(([, v]) => v);
    }
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly');
      const store = tx.objectStore(STORE_SYNC_QUEUE);
      const req = storeId ? store.index('storeId').getAll(storeId) : store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function updateSyncOp(idempotencyKey, patch) {
  const existing = memoryFallback.get(`queue:${idempotencyKey}`);
  if (existing) {
    memoryFallback.set(`queue:${idempotencyKey}`, { ...existing, ...patch, updatedAt: new Date().toISOString() });
  }
  try {
    const db = await openDb();
    if (!db) return true;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_SYNC_QUEUE);
      const getReq = store.get(idempotencyKey);
      getReq.onsuccess = () => {
        if (!getReq.result) {
          resolve(false);
          return;
        }
        store.put({ ...getReq.result, ...patch, updatedAt: new Date().toISOString() });
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

// ----------------------------------------------------------------------------
// Product Hub Local Cache with TTL (reduces external API calls)
// ----------------------------------------------------------------------------
export async function getCachedHubProduct(barcode) {
  const clean = String(barcode || '').trim();
  if (!clean) return null;
  const now = Date.now();
  try {
    const db = await openDb();
    const record = !db
      ? memoryFallback.get(`hub:${clean}`)
      : await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_PRODUCT_CACHE, 'readonly');
          const req = tx.objectStore(STORE_PRODUCT_CACHE).get(clean);
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => reject(req.error);
        });
    if (!record) return null;
    if (record.expiresAt && record.expiresAt < now) return null;
    return record.data;
  } catch {
    return null;
  }
}

export async function setCachedHubProduct(barcode, data, ttlMs = 7 * 24 * 60 * 60 * 1000) {
  const clean = String(barcode || '').trim();
  if (!clean || !data) return false;
  const entry = {
    barcode: clean,
    data,
    cachedAt: Date.now(),
    expiresAt: Date.now() + ttlMs,
  };
  memoryFallback.set(`hub:${clean}`, entry);
  try {
    const db = await openDb();
    if (!db) return true;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PRODUCT_CACHE, 'readwrite');
      tx.objectStore(STORE_PRODUCT_CACHE).put(entry);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}
