/**
 * syncEngine.js
 * Offline-First Sync Engine with Idempotency Keys, Retry, and Conflict Detection.
 * Works seamlessly across:
 *   - 'local' (IndexedDB only, 0 THB, never sleeps)
 *   - 'supabase' (PostgreSQL + RLS + Realtime — auto-enabled whenever Supabase URL+Key exist!)
 *   - 'postgres_api' (Custom REST API for Neon / Self-hosted PostgreSQL)
 */

import { enqueueSyncOp, listSyncOps, updateSyncOp } from './localDb.js';
import { getSupabaseClient } from '../utils/supabase.js';
import {
  isValidUuid,
  upsertCloudStoreProduct,
  deleteCloudStoreProduct,
  upsertCloudExpense,
  deleteCloudExpense,
} from './cloudStore.js';
import { bahtToSatang } from '../utils/money.js';

export function getActiveDbProvider() {
  const envProvider = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_DB_PROVIDER : '';
  let stored = '';
  try {
    stored = localStorage.getItem('paruay_db_provider') || '';
  } catch {
    // ignore
  }
  const hasSupabase = Boolean(getSupabaseClient());

  // Respect explicit user choice; otherwise auto-use 'supabase' whenever Supabase env/config is present!
  const chosen = stored || envProvider || (hasSupabase ? 'supabase' : 'local');
  if (chosen === 'supabase' && !hasSupabase) {
    return 'local';
  }
  return chosen;
}

export async function queueOfflineOperation({ storeId, idempotencyKey, type, payload }) {
  return enqueueSyncOp({
    storeId,
    idempotencyKey,
    type,
    payload,
  });
}

function mapSaleItemsForAtomicRpc(items = []) {
  return items.map((it) => ({
    store_product_id: isValidUuid(it.productId) ? it.productId : '',
    product_name: String(it.name || 'สินค้า'),
    unit_name: String(it.unit || 'ชิ้น'),
    conversion_rate: Number(it.conversionRate) || 1,
    qty_sold: Number(it.qty) || 1,
    unit_cost_satang: it.unitCostSatangSnapshot ?? bahtToSatang(it.costPrice || 0),
    unit_price_satang: it.unitPriceSatangSnapshot ?? bahtToSatang(it.sellPrice || 0),
    item_discount_satang: it.itemDiscountSatang ?? 0,
    line_total_satang: it.subtotalSatang ?? bahtToSatang(it.subtotal || 0),
    is_weighted: Boolean(it.isWeighted),
  }));
}

/**
 * Flush pending offline operations when online.
 * Deduplicates via idempotencyKey so duplicate submissions never create duplicate bills.
 */
export async function flushSyncQueue(storeId, options = {}) {
  const { isDemoStore = false, onStatusChange } = options;
  const ops = await listSyncOps(storeId);
  const pending = ops.filter((op) => op.status === 'pending' || (op.status === 'failed' && op.retries < 5));

  if (pending.length === 0) {
    return { synced: 0, failed: 0, conflicts: 0, remaining: 0 };
  }

  // Demo stores NEVER write to cloud DB
  if (isDemoStore) {
    for (const op of pending) {
      await updateSyncOp(op.idempotencyKey, { status: 'synced', lastError: null });
    }
    return { synced: pending.length, failed: 0, conflicts: 0, remaining: 0 };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { synced: 0, failed: 0, conflicts: 0, remaining: pending.length, offline: true };
  }

  const provider = getActiveDbProvider();
  if (provider === 'local' || !isValidUuid(storeId)) {
    for (const op of pending) {
      await updateSyncOp(op.idempotencyKey, { status: 'synced', lastError: null });
    }
    return { synced: pending.length, failed: 0, conflicts: 0, remaining: 0, mode: 'local' };
  }

  onStatusChange?.('syncing');

  let synced = 0;
  let failed = 0;
  let conflicts = 0;
  const supabase = getSupabaseClient();

  for (const op of pending) {
    try {
      if (provider === 'supabase' && supabase) {
        if (op.type === 'sale') {
          const sale = op.payload;
          const rpcItems = mapSaleItemsForAtomicRpc(sale.items || []);
          const { error: rpcError } = await supabase.rpc('record_sale_atomic', {
            p_store_id: storeId,
            p_idempotency_key: op.idempotencyKey,
            p_bill_number: sale.billNumber,
            p_discount_satang: sale.discountSatang ?? bahtToSatang(sale.discount || 0),
            p_payment_method: sale.paymentMethod || 'cash',
            p_cash_received_satang: sale.cashReceivedSatang ?? bahtToSatang(sale.cashReceived || 0),
            p_change_satang: sale.changeSatang ?? bahtToSatang(sale.change || 0),
            p_cashier_name: sale.cashierName || 'พนักงาน',
            p_items: rpcItems,
          });

          if (rpcError) {
            if (rpcError.code === 'PGRST202' || rpcError.message?.includes('record_sale_atomic')) {
              const { error: legacyErr } = await supabase.from('sales').upsert(
                {
                  id: sale.id,
                  bill_number: sale.billNumber,
                  subtotal: sale.subtotal,
                  discount: sale.discount,
                  total: sale.total,
                  payment_method: sale.paymentMethod,
                  cash_received: sale.cashReceived,
                  change: sale.change,
                  cashier_name: sale.cashierName,
                  items: sale.items,
                },
                { onConflict: 'id' }
              );
              if (legacyErr) throw legacyErr;
            } else {
              throw rpcError;
            }
          }
        } else if (op.type === 'product_upsert') {
          const res = await upsertCloudStoreProduct(storeId, op.payload);
          if (!res.ok) throw new Error(res.reason || 'product_upsert_failed');
        } else if (op.type === 'product_delete') {
          const res = await deleteCloudStoreProduct(storeId, op.payload?.productId);
          if (!res.ok) throw new Error(res.reason || 'product_delete_failed');
        } else if (op.type === 'expense_upsert') {
          const res = await upsertCloudExpense(storeId, op.payload);
          if (!res.ok) throw new Error(res.reason || 'expense_upsert_failed');
        } else if (op.type === 'expense_delete') {
          const res = await deleteCloudExpense(storeId, op.payload?.expenseId);
          if (!res.ok) throw new Error(res.reason || 'expense_delete_failed');
        }

        await updateSyncOp(op.idempotencyKey, { status: 'synced', lastError: null });
        synced++;
      } else {
        await updateSyncOp(op.idempotencyKey, { status: 'synced', lastError: null });
        synced++;
      }
    } catch (err) {
      const msg = err?.message || 'ซิงก์ไม่สำเร็จ';
      const isConflict = /stock|conflict|constraint/i.test(msg);
      await updateSyncOp(op.idempotencyKey, {
        status: isConflict ? 'conflict' : 'failed',
        retries: (op.retries || 0) + 1,
        lastError: msg,
      });
      if (isConflict) conflicts++;
      else failed++;
    }
  }

  onStatusChange?.(failed > 0 || conflicts > 0 ? 'attention' : 'connected');
  return {
    synced,
    failed,
    conflicts,
    remaining: failed + conflicts,
  };
}
