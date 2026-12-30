/**
 * cloudStore.js
 * Real Multi-Tenant PostgreSQL / Supabase Cloud Synchronization Adapter.
 *
 * Capabilities:
 *   - Loads user's stores via Migration 003 `get_my_stores` RPC (with direct-query fallback)
 *   - Hydrates store_products (including product_units + aliasBarcodes), sales, expenses, online_orders
 *   - Upserts & deletes store_products (single & batch), expenses, and store metadata scoped by store_id
 *   - Persists multi-barcode aliases (`aliasBarcodes[]`) using `product_units` (`unit_name = '__alias__'`)
 *     so multi-scent/multi-flavor products sync across devices with ZERO extra DB migration required
 *   - Real-time cross-device invalidation bridge via Supabase Realtime Broadcast (`store_sync_${storeId}`)
 *     + `postgres_changes` listener so Phone & iPad stay identical within ~300ms
 *   - Public storefront cloud lookup (`fetchPublicCloudStoreBySlug` / `fetchPublicCloudCatalog`)
 */

import { getSupabaseClient } from '../utils/supabase.js';
import { bahtToSatang, satangToBaht } from '../utils/money.js';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALIAS_UNIT_MARKER = '__alias__';

export function isValidUuid(val) {
  return UUID_RE.test(String(val || '').trim());
}

export function createUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC4122 v4 fallback
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function getCloudAuthSession() {
  const supabase = getSupabaseClient();
  if (!supabase) return { configured: false, session: null, user: null };
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session) {
      return { configured: true, session: null, user: null };
    }
    return { configured: true, session: data.session, user: data.session.user };
  } catch {
    return { configured: true, session: null, user: null };
  }
}

/**
 * Ensure profile row exists in public.profiles for the authenticated Supabase user.
 */
export async function ensureCloudProfile(user) {
  const supabase = getSupabaseClient();
  if (!supabase || !user?.id) return { ok: false, reason: 'no_session', isPlatformAdmin: false };
  await supabase.from('profiles').upsert(
    {
      id: user.id,
      email: String(user.email || '').toLowerCase(),
      full_name: user.user_metadata?.full_name || user.user_metadata?.name || String(user.email || '').split('@')[0],
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  // Read authoritative server-side admin verification via RPC (requires confirmed email!)
  // Deny by default if RPC is unavailable or returns anything other than true.
  let isPlatformAdmin = false, needsAdminMfa = false;
  try {
    const eligible = await supabase.rpc('admin_eligible');
    if (eligible.data === true && !eligible.error) {
      needsAdminMfa = true;
      const verified = await supabase.rpc('is_platform_admin');
      isPlatformAdmin = !verified.error && verified.data === true;
      needsAdminMfa = !isPlatformAdmin;
    }
  } catch {
    isPlatformAdmin = false;
  }

  const { data: prof } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', user.id)
    .maybeSingle();

  return {
    ok: true,
    isPlatformAdmin, needsAdminMfa,
    fullName: prof?.full_name || '',
  };
}

/**
 * Fetch all stores the authenticated user belongs to from PostgreSQL (RLS enforced).
 */
export async function fetchUserCloudStores(userId) {
  const supabase = getSupabaseClient();
  if (!supabase || !userId) return { ok: false, stores: [], reason: 'no_session' };

  const formatStoreRow = (s, roleCode = 'store_owner') => ({
    id: s.id,
    ownerId: s.owner_id,
    name: s.name,
    slug: s.slug,
    storeType: s.store_type || 'grocery',
    tagline: s.tagline || '',
    phone: s.phone || '',
    address: s.address || '',
    lineId: s.line_id || '',
    openHours: s.open_hours || '06:00 - 21:00',
    onlineStoreEnabled: Boolean(s.online_store_enabled),
    isDemo: false,
    cloudBacked: true,
    members: [{ userId, role: roleCode, active: true }],
    branches: [{ id: 'branch_main_' + s.id, name: 'สาขาหลัก', code: 'MAIN', isPrimary: true }],
    subscription: { planCode: 'free', status: 'active' },
    createdAt: s.created_at,
  });

  // 1. Prefer Migration 003 atomic RPC (works consistently across all devices)
  const rpcRes = await supabase.rpc('get_my_stores');
  if (!rpcRes.error && Array.isArray(rpcRes.data)) {
    const stores = rpcRes.data
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((s) => formatStoreRow(s, s.role_code || 'store_owner'));
    return { ok: true, stores };
  }

  // 2. Fallback to direct table queries (when Migration 003 grants are applied)
  const [memRes, ownedRes] = await Promise.all([
    supabase
      .from('store_members')
      .select('store_id, role_code, active, stores(*)')
      .eq('user_id', userId)
      .eq('active', true),
    supabase
      .from('stores')
      .select('*')
      .eq('owner_id', userId)
      .order('created_at', { ascending: true }),
  ]);

  if (memRes.error && ownedRes.error) {
    return { ok: false, stores: [], reason: memRes.error.message || ownedRes.error.message };
  }

  const byId = new Map();
  for (const m of memRes.data || []) {
    if (!m.stores) continue;
    byId.set(m.stores.id, formatStoreRow(m.stores, m.role_code || 'store_owner'));
  }
  for (const s of ownedRes.data || []) {
    if (byId.has(s.id)) continue;
    byId.set(s.id, formatStoreRow(s, 'store_owner'));
  }

  const sorted = Array.from(byId.values()).sort(
    (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
  );
  return { ok: true, stores: sorted };
}

/**
 * Create a new multi-tenant store in PostgreSQL + attach owner in store_members & default branch.
 */
export async function createCloudStore({ userId, name, slug, storeType = 'grocery', email = '', fullName = '' }) {
  const supabase = getSupabaseClient();
  if (!supabase || !userId) return { ok: false, reason: 'no_session' };

  const rpcRes = await supabase.rpc('create_store_with_owner', {
    p_name: name,
    p_slug: slug,
    p_store_type: storeType,
    p_email: email,
    p_full_name: fullName,
  });

  if (!rpcRes.error && rpcRes.data?.id) {
    return { ok: true, store: rpcRes.data };
  }

  const { data: storeRow, error: storeErr } = await supabase
    .from('stores')
    .insert({
      owner_id: userId,
      name,
      slug,
      store_type: storeType,
    })
    .select('*')
    .single();

  if (storeErr || !storeRow) {
    return { ok: false, reason: storeErr?.message || rpcRes.error?.message || 'สร้างร้านบนคลาวด์ไม่สำเร็จ' };
  }

  await supabase.from('store_members').insert({
    store_id: storeRow.id,
    user_id: userId,
    role_code: 'store_owner',
    active: true,
  });

  await supabase.from('branches').insert({
    store_id: storeRow.id,
    name: 'สาขาหลัก',
    code: 'MAIN',
    is_primary: true,
  });

  await supabase.from('subscriptions').insert({
    store_id: storeRow.id,
    plan_code: 'free',
    status: 'active',
  });

  return { ok: true, store: storeRow };
}

/**
 * Update store profile metadata on Supabase so all devices see the same shop name/phone/online status.
 */
export async function updateCloudStoreMeta(storeId, patch) {
  const supabase = getSupabaseClient();
  if (!supabase || !isValidUuid(storeId)) return { ok: false, reason: 'local_only' };

  const dbPatch = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) dbPatch.name = String(patch.name).trim();
  if (patch.tagline !== undefined) dbPatch.tagline = String(patch.tagline || '');
  if (patch.phone !== undefined) dbPatch.phone = String(patch.phone || '');
  if (patch.address !== undefined) dbPatch.address = String(patch.address || '');
  if (patch.lineId !== undefined) dbPatch.line_id = String(patch.lineId || '');
  if (patch.openHours !== undefined) dbPatch.open_hours = String(patch.openHours || '06:00 - 21:00');
  if (patch.onlineStoreEnabled !== undefined) dbPatch.online_store_enabled = Boolean(patch.onlineStoreEnabled);

  const { error } = await supabase.from('stores').update(dbPatch).eq('id', storeId);
  if (error) return { ok: false, reason: error.message };
  return { ok: true };
}

/**
 * Hydrate store data (products, sales, expenses, online orders) from PostgreSQL for cross-device sync.
 */
export async function hydrateStoreFromCloud(storeId) {
  const supabase = getSupabaseClient();
  if (!supabase || !storeId || storeId === 'store_demo' || storeId.startsWith('store_qa_')) {
    return { ok: false, reason: 'local_or_demo_store' };
  }

  if (!isValidUuid(storeId)) {
    return { ok: false, reason: 'non_uuid_local_store' };
  }

  try {
    const [prodRes, salesRes, expRes, ordRes] = await Promise.all([
      supabase.from('store_products').select('*, product_units(*)').eq('store_id', storeId).order('updated_at', { ascending: false }),
      supabase.from('sales').select('*, sale_items(*)').eq('store_id', storeId).order('created_at', { ascending: false }).limit(200),
      supabase.from('expenses').select('*').eq('store_id', storeId).order('expense_date', { ascending: false }).limit(200),
      supabase.from('online_orders').select('*, online_order_items(*)').eq('store_id', storeId).order('created_at', { ascending: false }).limit(100),
    ]);

    const error = prodRes.error || salesRes.error || expRes.error || ordRes.error;
    if (error) return { ok: false, reason: 'โหลดข้อมูลร้านไม่ครบ กรุณาซิงก์ใหม่' };

    return mapRows(prodRes,salesRes,expRes,ordRes);
  } catch (err) {
    return { ok: false, reason: err?.message || 'cloud_fetch_error' };
  }
}

function buildCloudProductRow(storeId, prod) {
  // Protect PostgreSQL 500 MB quota: never store giant base64 (> 30KB) inside DB row
  const safeImageUrl =
    typeof prod.image === 'string' && prod.image.startsWith('data:image/') && prod.image.length > 30000
      ? ''
      : String(prod.image || '');

  const payload = {
    store_id: storeId,
    local_barcode: String(prod.barcode || '').trim(),
    custom_name: String(prod.name || 'สินค้าไม่มีชื่อ').trim() || 'สินค้าไม่มีชื่อ',
    category_id: prod.categoryId || 'cat_dry_food',
    product_type: prod.type || 'packaged',
    purchase_cost_satang: bahtToSatang(prod.costPrice),
    selling_price_satang: bahtToSatang(prod.sellPrice),
    stock_quantity: Number(prod.stock) || 0,
    minimum_stock: Number(prod.minStockAlert) || 5,
    base_unit: prod.baseUnit || prod.unit || 'ชิ้น',
    selling_unit: prod.unit || prod.baseUnit || 'ชิ้น',
    is_weighted: Boolean(prod.isWeighted),
    custom_image_url: safeImageUrl,
    publish_online: Boolean(prod.publishOnline),
    active_status: prod.active !== false,
    updated_at: new Date().toISOString(),
  };

  if (isValidUuid(prod.id)) {
    payload.id = prod.id;
  }

  return payload;
}

/**
 * Sync product_units + aliasBarcodes for a single store product.
 */
async function syncProductUnitsAndAliases(supabase, storeId, productId, prod) {
  if (!isValidUuid(productId)) return;
  const units = Array.isArray(prod.units) ? prod.units : [];
  const aliases = Array.isArray(prod.aliasBarcodes)
    ? Array.from(new Set(prod.aliasBarcodes.map((b) => String(b || '').trim()).filter(Boolean)))
    : [];

  // Replace units & aliases cleanly for this product
  const { error: deleteError } = await supabase
    .from('product_units')
    .delete()
    .eq('store_id', storeId)
    .eq('store_product_id', productId);
  if (deleteError) throw deleteError;

  const rows = [
    ...units
      .filter((u) => u && u.unitName && Number(u.conversionRate) > 0)
      .map((u) => ({
        store_id: storeId,
        store_product_id: productId,
        unit_name: String(u.unitName).trim(),
        barcode: String(u.barcode || '').trim(),
        conversion_rate: Number(u.conversionRate) || 1,
        selling_price_satang: Math.max(0, bahtToSatang(u.sellPrice)),
        is_default: false,
      })),
    ...aliases.map((code) => ({
      store_id: storeId,
      store_product_id: productId,
      unit_name: ALIAS_UNIT_MARKER,
      barcode: code,
      conversion_rate: 1,
      selling_price_satang: Math.max(0, bahtToSatang(prod.sellPrice)),
      is_default: false,
    })),
  ];

  if (rows.length > 0) {
    const {error} = await supabase.from('product_units').insert(rows);
    if (error) throw error;
  }
}

/**
 * Push a store product upsert (including units & aliasBarcodes) to PostgreSQL.
 */
export async function upsertCloudStoreProduct(storeId, prod) {
  const supabase = getSupabaseClient();
  if (!supabase || !isValidUuid(storeId)) {
    return { ok: false, reason: 'local_only' };
  }

  const payload = buildCloudProductRow(storeId, prod);
  const { data, error } = await supabase
    .from('store_products')
    .upsert(payload, { onConflict: 'id' })
    .select('id')
    .single();

  if (error) return { ok: false, reason: error.message };

  const savedId = data?.id || payload.id;
  if (savedId && (Array.isArray(prod.units) || Array.isArray(prod.aliasBarcodes))) {
    try { await syncProductUnitsAndAliases(supabase, storeId, savedId, prod); }
    catch { return {ok:false,reason:'ส่งหน่วยสินค้าหรือบาร์โค้ดไม่ครบ'}; }
  }

  return { ok: true, id: savedId };
}

/**
 * Batch upsert multiple store products (used for bulk imports, onboarding starter pack, & local->cloud migration).
 */
export async function upsertCloudStoreProductsBatch(storeId, productList = []) {
  const supabase = getSupabaseClient();
  if (!supabase || !isValidUuid(storeId) || !productList.length) {
    return { ok: false, reason: 'local_only_or_empty', count: 0 };
  }

  const rows = productList.map((p) => buildCloudProductRow(storeId, p));
  // Chunk into batches of 50 to avoid large payload timeouts on mobile networks
  let savedCount = 0;
  for (let i = 0; i < rows.length; i += 50) {
    const chunk = rows.slice(i, i + 50);
    const { error } = await supabase.from('store_products').upsert(chunk, { onConflict: 'id' });
    if (error) {
      return { ok: false, reason: error.message, count: savedCount };
    }
    savedCount += chunk.length;
  }

  // Sync units/aliases for any items that have them
  for (const p of productList) {
    if (
      isValidUuid(p.id) &&
      ((Array.isArray(p.units) && p.units.length > 0) ||
        (Array.isArray(p.aliasBarcodes) && p.aliasBarcodes.length > 0))
    ) {
      try { await syncProductUnitsAndAliases(supabase, storeId, p.id, p); }
      catch { return {ok:false,reason:'ส่งหน่วยสินค้าหรือบาร์โค้ดไม่ครบ',count:savedCount}; }
    }
  }

  return { ok: true, count: savedCount };
}

/**
 * Delete a store product permanently from PostgreSQL so every device stays in sync.
 */
export async function deleteCloudStoreProduct(storeId, productId) {
  const supabase = getSupabaseClient();
  if (!supabase || !isValidUuid(storeId) || !isValidUuid(productId)) {
    return { ok: false, reason: 'local_only' };
  }
  const { error } = await supabase
    .from('store_products')
    .delete()
    .eq('store_id', storeId)
    .eq('id', productId);
  if (error) return { ok: false, reason: error.message };
  return { ok: true };
}

/**
 * Push operating expense upsert / delete to PostgreSQL.
 */
export async function upsertCloudExpense(storeId, expense) {
  const supabase = getSupabaseClient();
  if (!supabase || !isValidUuid(storeId)) return { ok: false, reason: 'local_only' };

  const payload = {
    store_id: storeId,
    category: expense.category || 'other',
    description: String(expense.description || '').trim() || 'ค่าใช้จ่าย',
    amount_satang: expense.amountSatang ?? bahtToSatang(expense.amount),
    expense_date: expense.expenseDate || new Date().toISOString().slice(0, 10),
  };
  if (isValidUuid(expense.id)) payload.id = expense.id;

  const { data, error } = await supabase.from('expenses').upsert(payload, { onConflict: 'id' }).select('id').single();
  if (error) return { ok: false, reason: error.message };
  return { ok: true, id: data?.id };
}

export async function deleteCloudExpense(storeId, expenseId) {
  const supabase = getSupabaseClient();
  if (!supabase || !isValidUuid(storeId) || !isValidUuid(expenseId)) return { ok: false, reason: 'local_only' };
  const { error } = await supabase.from('expenses').delete().eq('store_id', storeId).eq('id', expenseId);
  if (error) return { ok: false, reason: error.message };
  return { ok: true };
}

/**
 * Cross-Device Live Store Sync Channel (works immediately via Supabase Realtime Broadcast + postgres_changes).
 * Whenever Device A adds/edits/deletes a product or completes a sale, Device B gets notified in <300ms.
 */
export function createStoreSyncChannel(storeId, { onRemoteChange }) {
  const supabase = getSupabaseClient();
  if (!supabase || !isValidUuid(storeId)) {
    return { notifyChange: () => {}, destroy: () => {} };
  }

  const deviceId = 'dev_' + Math.random().toString(36).slice(2, 9);
  const channelName = `store_sync_${storeId}`;
  let subscribed = false;

  const channel = supabase.channel(channelName, {
    config: { broadcast: { self: false } },
  });

  channel
    .on('broadcast', { event: 'store_changed' }, ({ payload }) => {
      if (payload?.deviceId === deviceId) return;
      onRemoteChange?.(payload?.entity || 'all');
    })
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'store_products', filter: `store_id=eq.${storeId}` },
      () => onRemoteChange?.('products')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'sales', filter: `store_id=eq.${storeId}` },
      () => onRemoteChange?.('sales')
    );

  channel.subscribe((status) => {
    subscribed = status === 'SUBSCRIBED';
  });

  return {
    notifyChange: (entity = 'products') => {
      if (!subscribed) return;
      channel
        .send({
          type: 'broadcast',
          event: 'store_changed',
          payload: { deviceId, entity, at: Date.now() },
        })
        .catch(() => {});
    },
    destroy: () => {
      try {
        supabase.removeChannel(channel);
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Public Online Storefront lookup via Cloud (so customers on any phone can open /shop/:slug).
 */
export async function fetchPublicCloudStoreBySlug(slug) {
  const supabase = getSupabaseClient();
  const clean = String(slug || '').trim();
  if (!supabase || !clean) return null;
  try {
    const { data, error } = await supabase
      .rpc('public_store_by_slug', { p_slug: clean })
      .maybeSingle();
    if (error || !data) return null;
    return {
      id: data.id,
      name: data.name,
      slug: data.slug,
      tagline: data.tagline || '',
      openHours: data.open_hours || '06:00 - 21:00',
      phone: data.phone || '',
      lineId: data.line_id || '',
      onlineStoreEnabled: true,
      isDemo: false,
      cloudBacked: true,
    };
  } catch {
    return null;
  }
}

export async function fetchPublicCloudCatalog(storeId) {
  const supabase = getSupabaseClient();
  if (!supabase || !isValidUuid(storeId)) return [];
  try {
    const { data, error } = await supabase.rpc('public_store_catalog', { p_store_id: storeId });
    if (error || !Array.isArray(data)) return [];
    return data.map((p) => ({
      id: p.id,
      name: p.custom_name,
      categoryId: p.category_id || 'cat_dry_food',
      sellPrice: satangToBaht(p.selling_price_satang),
      unit: p.selling_unit || p.base_unit || 'ชิ้น',
      isWeighted: Boolean(p.is_weighted),
      inStock: p.in_stock === true,
      image: p.custom_image_url || '',
    }));
  } catch {
    return [];
  }
}

function mapRows(prodRes,salesRes,expRes,ordRes) {
    const products = (prodRes.data || []).map((row) => {
      const rawUnits = Array.isArray(row.product_units) ? row.product_units : [];
      const aliasBarcodes = rawUnits
        .filter((u) => u.unit_name === ALIAS_UNIT_MARKER && u.barcode)
        .map((u) => String(u.barcode).trim())
        .filter(Boolean);
      const units = rawUnits
        .filter((u) => u.unit_name !== ALIAS_UNIT_MARKER)
        .map((u) => ({
          id: u.id,
          unitName: u.unit_name,
          barcode: u.barcode || '',
          conversionRate: Number(u.conversion_rate) || 1,
          sellPrice: satangToBaht(u.selling_price_satang),
        }));

      return {
        id: row.id,
        name: row.custom_name,
        barcode: row.local_barcode || '',
        aliasBarcodes,
        categoryId: row.category_id || 'cat_dry_food',
        type: row.product_type || 'packaged',
        isWeighted: Boolean(row.is_weighted),
        unit: row.selling_unit || row.base_unit || 'ชิ้น',
        baseUnit: row.base_unit || 'ชิ้น',
        costPrice: satangToBaht(row.purchase_cost_satang),
        sellPrice: satangToBaht(row.selling_price_satang),
        stock: Number(row.stock_quantity) || 0,
        minStockAlert: Number(row.minimum_stock) || 5,
        image: row.custom_image_url || '',
        publishOnline: Boolean(row.publish_online),
        active: row.active_status !== false,
        updatedAt: row.updated_at,
        units,
      };
    });

    const salesHistory = (salesRes.data || []).map((s) => ({
      id: s.id,
      storeId: s.store_id,
      idempotencyKey: s.idempotency_key,
      billNumber: s.bill_number,
      createdAt: s.created_at,
      cashierName: s.cashier_name,
      subtotalSatang: Number(s.subtotal_satang) || 0,
      discountSatang: Number(s.discount_satang) || 0,
      totalSatang: Number(s.total_satang) || 0,
      cogsSatang: Number(s.cogs_satang) || 0,
      grossProfitSatang: Number(s.total_satang)-Number(s.cogs_satang),
      hasIncompleteCost: Boolean(s.has_incomplete_cost),
      subtotal: satangToBaht(s.subtotal_satang),
      discount: satangToBaht(s.discount_satang),
      total: satangToBaht(s.total_satang),
      paymentMethod: s.payment_method,
      cashReceivedSatang: Number(s.cash_received_satang) || 0,
      changeSatang: Number(s.change_satang) || 0,
      cashReceived: satangToBaht(s.cash_received_satang),
      change: satangToBaht(s.change_satang),
      status: s.status || 'completed',
      refundedAt: s.reversed_at,
      refundReason: s.void_reason,
      trackStock: s.track_stock !== false,
      payments: s.payment_parts || [],
      items: (s.sale_items || []).map((it) => ({
        productId: it.store_product_id,
        name: it.product_name_snapshot,
        unit: it.unit_name,
        conversionRate: Number(it.conversion_rate) || 1,
        qty: Number(it.qty_sold) || 1,
        qtyBaseDeducted: Number(it.qty_base_deducted) || 1,
        unitCostSatangSnapshot: Number(it.unit_cost_satang_snapshot) || 0,
        unitPriceSatangSnapshot: Number(it.unit_price_satang_snapshot) || 0,
        sellPrice: satangToBaht(it.unit_price_satang_snapshot),
        costPrice: satangToBaht(it.unit_cost_satang_snapshot),
        subtotalSatang: Number(it.line_total_satang) || 0,
        subtotal: satangToBaht(it.line_total_satang),
        isWeighted: Boolean(it.is_weighted),
      })),
    }));

    const expenses = (expRes.data || []).map((e) => ({
      id: e.id,
      category: e.category,
      description: e.description,
      amountSatang: Number(e.amount_satang) || 0,
      amount: satangToBaht(e.amount_satang),
      expenseDate: e.expense_date,
      createdAt: e.created_at,
    }));

    const onlineOrders = (ordRes.data || []).map((o) => ({
      id: o.id,
      storeId: o.store_id,
      orderNumber: o.order_number,
      customerName: o.customer_name,
      customerPhone: o.customer_phone,
      pickupNote: o.pickup_note || '',
      totalSatang: Number(o.total_satang) || 0,
      total: satangToBaht(o.total_satang),
      status: o.status,
      createdAt: o.created_at,
      items: (o.online_order_items || []).map((it) => ({
        productId: it.store_product_id,
        name: it.product_name_snapshot,
        qty: Number(it.qty_base) || 1,
        sellPrice: satangToBaht(it.unit_price_satang),
      })),
    }));

    return { ok: true, products, salesHistory, expenses, onlineOrders };
}

function attach(parents, children, key, field) {
  const grouped = new Map();
  for (const item of children) {
    if (!grouped.has(item[key])) grouped.set(item[key],[]);
    grouped.get(item[key]).push(item);
  }
  return parents.map(row=>({...row,[field]:grouped.get(row.id)||[]}));
}

// Keep the exact server representation (including bigint values) alongside
// the display data. The browser never reconstructs database rows for import.
export function archiveView(archive) {
  const {tables:t}=JSON.parse(archive.body);
  const data=mapRows(
    {data:attach(t.store_products,t.product_units,'store_product_id','product_units')},
    {data:attach(t.sales,t.sale_items,'sale_id','sale_items')},
    {data:t.expenses},
    {data:attach(t.online_orders,t.online_order_items,'online_order_id','online_order_items')});
  data.customers=t.customers.map(c=>({id:c.id,storeId:c.store_id,displayName:c.display_name,
    phone:c.phone,points:c.points_balance,memberCode:c.member_code,tier:c.tier,
    marketingConsent:c.marketing_consent,createdAt:c.created_at}));
  data.stockMovements=t.inventory_movements.map(m=>({id:m.id,productId:m.store_product_id,
    type:m.movement_type,qty:Number(m.qty_base_delta),reason:m.reason,timestamp:m.created_at,billRef:m.reference_id,unitCostSatang:Number(m.unit_cost_satang)}));
  return data;
}
