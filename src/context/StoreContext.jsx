/**
 * StoreContext.jsx
 * Multi-Tenant, IndexedDB Local-First Store State & Operations Provider.
 *
 * Key Architectural Upgrades:
 *   1. Strict Multi-Tenant Store Isolation: Every state key is scoped to `activeStore.id`.
 *      Demo store (`store_demo`) NEVER touches real store data or cloud DB.
 *   2. Legacy v1 Data Preservation: If `store_legacy` is selected, reads existing `paruay_pos_*`
 *      data seamlessly without deleting any historical products or sales.
 *   3. Satang Integer Math & Unified Base-Unit Stock via `posEngine.js`.
 *   4. Offline-First Sync Queue with Idempotency Keys (`syncEngine.js` + `localDb.js`).
 *   5. Full support for Refunds/Voids, Operating Expenses (separate from stock purchases),
 *      Shift History, Store Customers & Loyalty Points, Promotions, Online Orders
 *      (with Stock Reservation & Cancel Release), and Full JSON Backup / Restore.
 *   6. SHA-256 PIN verification (never stores plain-text PIN).
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS, INITIAL_SETTINGS, INITIAL_SUPPLIERS } from '../data/initialData';
import { playScanBeep, playCashRegisterChime } from '../utils/sound';
import { getSupabaseClient, testSupabaseConnection } from '../utils/supabase';
import { hashSecret, verifySecret, generateIdempotencyKey } from '../utils/crypto';
import { bahtToSatang, satangToBaht, calcLineTotalSatang, getBangkokDateKey } from '../utils/money';
import { idbGet, idbSet, listSyncOps } from '../services/localDb';
import { queueOfflineOperation, flushSyncQueue, getActiveDbProvider } from '../services/syncEngine';
import { hydrateStoreFromCloud, upsertCloudStoreProduct } from '../services/cloudStore';
import { buildCartItem, executeCheckout, executeRefundOrVoid, executeRestock } from '../services/posEngine';
import { useAuth } from './AuthContext';
import { PERMISSIONS, hasPermission, normalizeRole } from '../utils/rbac';

const StoreContext = createContext(null);

function makePrefix(storeId) {
  if (!storeId || storeId === 'store_legacy') return 'paruay_pos_';
  return `paruay_store_${storeId}_`;
}

function readLs(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw !== null ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLsSafe(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // IndexedDB holds the full dataset when localStorage quota is tight
  }
}

export function StoreProvider({ children }) {
  const auth = useAuth();
  const boundaryKey = auth.activeStore?.id || (auth.isDemoMode ? 'store_demo' : 'guest');
  return (
    <StoreProviderInner key={boundaryKey} auth={auth}>
      {children}
    </StoreProviderInner>
  );
}

function StoreProviderInner({ children, auth }) {
  const { activeStore, activeRole, isDemoMode, setDemoRole, currentUser } = auth;
  const storeId = activeStore?.id || (isDemoMode ? 'store_demo' : 'guest');
  const prefix = makePrefix(storeId);
  const setupMethod = activeStore?.setupMethod || 'starter_pack';

  const loadInitialProducts = useCallback(
    (targetStoreId, targetPrefix, method) => {
      if (targetStoreId === 'guest') return [];
      const saved = readLs(targetPrefix + 'products', null);
      if (Array.isArray(saved)) {
        return saved
          .filter((p) => p && p.id)
          .map((p) => ({
            ...p,
            baseUnit: p.baseUnit || p.unit || 'ชิ้น',
            sellPrice: Number(p.sellPrice) || 0,
            costPrice: Number(p.costPrice) || 0,
            stock: Number(p.stock) || 0,
            minStockAlert: Number(p.minStockAlert) || 0,
            active: p.active !== false,
            units: Array.isArray(p.units) ? p.units : [],
          }));
      }
      if (targetStoreId !== 'store_demo' && method !== 'starter_pack') {
        return [];
      }
      return INITIAL_PRODUCTS;
    },
    []
  );

  // Store-scoped states
  const [products, setProducts] = useState(() => loadInitialProducts(storeId, prefix, setupMethod));
  const [categories] = useState(INITIAL_CATEGORIES);
  const [suppliers, setSuppliers] = useState(() => readLs(prefix + 'suppliers', INITIAL_SUPPLIERS));
  const [settings, setSettings] = useState(() => ({
    ...INITIAL_SETTINGS,
    shopName: activeStore?.name || INITIAL_SETTINGS.shopName,
    ...readLs(prefix + 'settings', {}),
  }));
  const [activeShift, setActiveShift] = useState(() => readLs(prefix + 'active_shift', null));
  const [shiftHistory, setShiftHistory] = useState(() => readLs(prefix + 'shift_history', []));
  const [cart, setCart] = useState(() => readLs(prefix + 'cart', []));
  const [parkedBills, setParkedBills] = useState(() => readLs(prefix + 'parked_bills', []));
  const [salesHistory, setSalesHistory] = useState(() => readLs(prefix + 'sales_history', []));
  const [stockMovements, setStockMovements] = useState(() => readLs(prefix + 'stock_movements', []));
  const [expenses, setExpenses] = useState(() => readLs(prefix + 'expenses', []));
  const [customers, setCustomers] = useState(() => readLs(prefix + 'customers', []));
  const [promotions, setPromotions] = useState(() => readLs(prefix + 'promotions', []));
  const [onlineOrders, setOnlineOrders] = useState(() => readLs(prefix + 'online_orders', []));
  const [incompleteQueue, setIncompleteQueue] = useState(() => readLs(prefix + 'incomplete_queue', []));
  const [lastImportBatch, setLastImportBatch] = useState(null);

  // Sync & Online Status
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [isCloudConnected, setIsCloudConnected] = useState(() => Boolean(getSupabaseClient()));
  const [cloudSyncStatus, setCloudSyncStatus] = useState('local'); // 'local' | 'connected' | 'syncing' | 'offline' | 'attention'
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [activeBranchId, setActiveBranchId] = useState(
    () => activeStore?.branches?.[0]?.id || 'branch_main'
  );

  const [hydratedStoreId, setHydratedStoreId] = useState(null);

  // Reload all tenant state cleanly whenever activeStore changes (strict multi-tenant boundary!)
  useEffect(() => {
    setHydratedStoreId(null);
    let cancelled = false;

    async function hydrateTenant() {
      const idbBundle = await idbGet(`tenant_bundle_${storeId}`);
      if (cancelled) return;

      if (idbBundle && idbBundle.storeId === storeId) {
        setProducts(Array.isArray(idbBundle.products) ? idbBundle.products : loadInitialProducts(storeId, prefix, setupMethod));
        setSuppliers(Array.isArray(idbBundle.suppliers) ? idbBundle.suppliers : INITIAL_SUPPLIERS);
        setSettings({
          ...INITIAL_SETTINGS,
          ...(idbBundle.settings || {}),
          shopName: idbBundle.settings?.shopName || activeStore?.name || INITIAL_SETTINGS.shopName,
        });
        setActiveShift(idbBundle.activeShift ?? null);
        setShiftHistory(Array.isArray(idbBundle.shiftHistory) ? idbBundle.shiftHistory : []);
        setCart(Array.isArray(idbBundle.cart) ? idbBundle.cart : []);
        setParkedBills(Array.isArray(idbBundle.parkedBills) ? idbBundle.parkedBills : []);
        setSalesHistory(Array.isArray(idbBundle.salesHistory) ? idbBundle.salesHistory : []);
        setStockMovements(Array.isArray(idbBundle.stockMovements) ? idbBundle.stockMovements : []);
        setExpenses(Array.isArray(idbBundle.expenses) ? idbBundle.expenses : []);
        setCustomers(Array.isArray(idbBundle.customers) ? idbBundle.customers : []);
        setPromotions(Array.isArray(idbBundle.promotions) ? idbBundle.promotions : []);
        setOnlineOrders(Array.isArray(idbBundle.onlineOrders) ? idbBundle.onlineOrders : []);
        setIncompleteQueue(Array.isArray(idbBundle.incompleteQueue) ? idbBundle.incompleteQueue : []);
      } else {
        const lsSettings = readLs(prefix + 'settings', {});
        setProducts(loadInitialProducts(storeId, prefix, setupMethod));
        setSuppliers(readLs(prefix + 'suppliers', INITIAL_SUPPLIERS));
        setSettings({
          ...INITIAL_SETTINGS,
          ...lsSettings,
          shopName: lsSettings.shopName || activeStore?.name || INITIAL_SETTINGS.shopName,
        });
        setActiveShift(readLs(prefix + 'active_shift', null));
        setShiftHistory(readLs(prefix + 'shift_history', []));
        setCart(readLs(prefix + 'cart', []));
        setParkedBills(readLs(prefix + 'parked_bills', []));
        setSalesHistory(readLs(prefix + 'sales_history', []));
        setStockMovements(readLs(prefix + 'stock_movements', []));
        setExpenses(readLs(prefix + 'expenses', []));
        setCustomers(readLs(prefix + 'customers', []));
        setPromotions(readLs(prefix + 'promotions', []));
        setOnlineOrders(readLs(prefix + 'online_orders', []));
        setIncompleteQueue(readLs(prefix + 'incomplete_queue', []));
      }
      // If store is backed by real Supabase Cloud, hydrate cross-device records
      if (activeStore?.cloudBacked && !cancelled) {
        const cloud = await hydrateStoreFromCloud(storeId);
        if (cloud.ok && !cancelled) {
          if (cloud.products.length > 0) setProducts(cloud.products);
          if (cloud.salesHistory.length > 0) setSalesHistory(cloud.salesHistory);
          if (cloud.expenses.length > 0) setExpenses(cloud.expenses);
          if (cloud.onlineOrders.length > 0) setOnlineOrders(cloud.onlineOrders);
          setCloudSyncStatus('connected');
        }
      }
      setActiveBranchId(activeStore?.branches?.[0]?.id || 'branch_main');
      const ops = await listSyncOps(storeId);
      if (!cancelled) {
        setPendingSyncCount(ops.filter((o) => o.status !== 'synced').length);
        setHydratedStoreId(storeId);
      }
    }

    hydrateTenant();
    return () => {
      cancelled = true;
    };
  }, [storeId, prefix, setupMethod, activeStore?.name, activeStore?.branches, activeStore?.cloudBacked, loadInitialProducts]);

  // Persist tenant bundle to IndexedDB + lightweight localStorage mirror (DEBOUNCED 450ms to prevent mobile UI freeze on every tap!)
  const persistTimerRef = useRef(null);
  const latestBundleRef = useRef(null);

  useEffect(() => {
    if (!storeId || storeId === 'guest' || hydratedStoreId !== storeId) return;
    const bundle = {
      storeId,
      products,
      suppliers,
      settings,
      activeShift,
      shiftHistory,
      cart,
      parkedBills,
      salesHistory,
      stockMovements,
      expenses,
      customers,
      promotions,
      onlineOrders,
      incompleteQueue,
      updatedAt: new Date().toISOString(),
    };
    latestBundleRef.current = { storeId, prefix, bundle };

    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      const snap = latestBundleRef.current;
      if (!snap) return;
      idbSet(`tenant_bundle_${snap.storeId}`, snap.bundle);
      writeLsSafe(snap.prefix + 'products', snap.bundle.products);
      writeLsSafe(snap.prefix + 'settings', snap.bundle.settings);
      writeLsSafe(snap.prefix + 'sales_history', snap.bundle.salesHistory.slice(0, 100));
      writeLsSafe(snap.prefix + 'online_orders', snap.bundle.onlineOrders.slice(0, 50));
      writeLsSafe(snap.prefix + 'incomplete_queue', snap.bundle.incompleteQueue.slice(0, 200));
    }, 450);

    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    };
  }, [
    hydratedStoreId,
    storeId,
    prefix,
    products,
    suppliers,
    settings,
    activeShift,
    shiftHistory,
    cart,
    parkedBills,
    salesHistory,
    stockMovements,
    expenses,
    customers,
    promotions,
    onlineOrders,
    incompleteQueue,
  ]);

  // Flush any pending debounced write cleanly when user closes/switches away on mobile
  useEffect(() => {
    const flushNow = () => {
      const snap = latestBundleRef.current;
      if (!snap) return;
      idbSet(`tenant_bundle_${snap.storeId}`, snap.bundle);
      writeLsSafe(snap.prefix + 'products', snap.bundle.products);
      writeLsSafe(snap.prefix + 'settings', snap.bundle.settings);
      writeLsSafe(snap.prefix + 'sales_history', snap.bundle.salesHistory.slice(0, 100));
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
    };
  }, []);

  // Online / Offline listeners + Two-way Cloud Sync (Push Queue + Pull Latest Products/Sales)
  const triggerSyncNow = useCallback(async () => {
    const res = await flushSyncQueue(storeId, {
      isDemoStore: isDemoMode,
      onStatusChange: (st) => setCloudSyncStatus(st),
    });
    if (!isDemoMode && activeStore?.cloudBacked && /^[0-9a-f-]{36}$/i.test(String(storeId))) {
      const cloud = await hydrateStoreFromCloud(storeId);
      if (cloud.ok) {
        if (cloud.products.length > 0) setProducts(cloud.products);
        if (cloud.salesHistory.length > 0) setSalesHistory(cloud.salesHistory);
        if (cloud.expenses.length > 0) setExpenses(cloud.expenses);
        if (cloud.onlineOrders.length > 0) setOnlineOrders(cloud.onlineOrders);
        setCloudSyncStatus('connected');
      }
    }
    const ops = await listSyncOps(storeId);
    setPendingSyncCount(ops.filter((o) => o.status !== 'synced').length);
    if (!isDemoMode && getActiveDbProvider() === 'local') {
      setCloudSyncStatus('local');
    }
    return res;
  }, [storeId, isDemoMode, activeStore?.cloudBacked]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      triggerSyncNow();
    };
    const onOffline = () => {
      setIsOnline(false);
      setCloudSyncStatus('offline');
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && activeStore?.cloudBacked && !isDemoMode) {
        triggerSyncNow();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [triggerSyncNow, activeStore?.cloudBacked, isDemoMode]);

  // SECURITY: Only Demo mode uses a default PIN ('1234'). Real stores require owner to set their own PIN!
  useEffect(() => {
    if (!settings.adminPinHash && isDemoMode) {
      hashSecret('1234', `pin_${storeId}`).then((hashed) => {
        setSettings((prev) => {
          const copy = { ...prev, adminPinHash: hashed };
          delete copy.adminPin;
          return copy;
        });
      });
    } else if (settings.adminPin && !settings.adminPinHash) {
      // Migrate any legacy plain-text PIN to PBKDF2 hash immediately
      const legacyPlain = settings.adminPin;
      hashSecret(legacyPlain, `pin_${storeId}`).then((hashed) => {
        setSettings((prev) => {
          const copy = { ...prev, adminPinHash: hashed };
          delete copy.adminPin;
          return copy;
        });
      });
    }
  }, [settings.adminPinHash, settings.adminPin, storeId, isDemoMode]);

  const userRole = normalizeRole(activeRole);
  const setUserRole = (nextRole) => {
    if (isDemoMode) {
      setDemoRole(nextRole);
    }
  };

  // ---------- DEMO RESET ----------
  const resetDemoStore = () => {
    if (!isDemoMode) return false;
    setProducts(INITIAL_PRODUCTS);
    setCart([]);
    setParkedBills([]);
    setSalesHistory([]);
    setStockMovements([]);
    setExpenses([]);
    setCustomers([]);
    setOnlineOrders([]);
    setActiveShift({
      id: 'shift_demo_' + Date.now(),
      cashierName: 'ผู้ทดลองใช้งาน',
      openedAt: new Date().toISOString(),
      startCash: 1000,
      startCashSatang: 100000,
      status: 'open',
      totalSales: 0,
      cashSales: 0,
      promptpaySales: 0,
      billCount: 0,
    });
    return true;
  };

  // ---------- CLOUD CONNECTION ----------
  const connectSupabase = async (url, key) => {
    const test = await testSupabaseConnection(url, key);
    if (!test.success) {
      return { success: false, message: test.message };
    }
    localStorage.setItem('paruay_supabase_url', url);
    localStorage.setItem('paruay_supabase_anon_key', key);
    localStorage.setItem('paruay_db_provider', 'supabase');
    setIsCloudConnected(true);
    setCloudSyncStatus('connected');
    return { success: true, schemaVersion: test.schemaVersion };
  };

  const disconnectSupabase = () => {
    localStorage.removeItem('paruay_supabase_url');
    localStorage.removeItem('paruay_supabase_anon_key');
    localStorage.setItem('paruay_db_provider', 'local');
    setIsCloudConnected(false);
    setCloudSyncStatus('local');
  };

  // ---------- CART OPERATIONS ----------
  const addToCart = (product, options = {}) => {
    const built = buildCartItem(product, options);
    setCart((prevCart) => {
      if (built.isUnregistered || built.isWeighted) {
        if (settings.soundEnabled) playScanBeep();
        return [...prevCart, built];
      }

      const existingIdx = prevCart.findIndex(
        (it) =>
          it.productId === built.productId &&
          !it.isWeighted &&
          !it.isUnregistered &&
          it.unit === built.unit &&
          Number(it.conversionRate || 1) === Number(built.conversionRate || 1)
      );

      if (existingIdx > -1) {
        const updated = [...prevCart];
        const cur = updated[existingIdx];
        const nextQty = Number((cur.qty + built.qty).toFixed(3));
        const nextItem = buildCartItem(product, {
          ...options,
          quantity: nextQty,
          itemDiscountBaht: satangToBaht(cur.itemDiscountSatang || 0),
        });
        updated[existingIdx] = { ...nextItem, cartItemId: cur.cartItemId };
        if (settings.soundEnabled) playScanBeep();
        return updated;
      }

      if (settings.soundEnabled) playScanBeep();
      return [...prevCart, built];
    });
  };

  const updateCartItemQty = (cartItemId, newQty) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.cartItemId !== cartItemId) return item;
          const parsed = Number(newQty);
          if (!Number.isFinite(parsed) || parsed <= 0) return null;
          const qty = item.isWeighted ? Number(parsed.toFixed(4)) : Math.round(parsed);
          const conv = Number(item.conversionRate) || 1;
          const unitPriceSatang = item.unitPriceSatang ?? bahtToSatang(item.sellPrice);
          const itemDiscountSatang = item.itemDiscountSatang ?? 0;
          const subtotalSatang = Math.max(
            0,
            Math.round((unitPriceSatang * Math.round(qty * 1000)) / 1000) - itemDiscountSatang
          );
          return {
            ...item,
            qty,
            weightInKg: item.isWeighted ? qty : undefined,
            qtyBaseDeducted: Number((qty * conv).toFixed(4)),
            subtotalSatang,
            subtotal: satangToBaht(subtotalSatang),
          };
        })
        .filter(Boolean)
    );
  };

  const updateCartItemDiscount = (cartItemId, discountBaht) => {
    const discSatang = Math.max(0, bahtToSatang(discountBaht));
    setCart((prev) =>
      prev.map((item) => {
        if (item.cartItemId !== cartItemId) return item;
        const unitPriceSatang = item.unitPriceSatang ?? bahtToSatang(item.sellPrice);
        const gross = Math.round((unitPriceSatang * Math.round(item.qty * 1000)) / 1000);
        const capped = Math.min(gross, discSatang);
        const subtotalSatang = gross - capped;
        return {
          ...item,
          itemDiscountSatang: capped,
          subtotalSatang,
          subtotal: satangToBaht(subtotalSatang),
        };
      })
    );
  };

  const removeFromCart = (cartItemId) => {
    setCart((prev) => prev.filter((item) => item.cartItemId !== cartItemId));
  };

  const clearCart = () => setCart([]);

  const parkBill = (note = '') => {
    if (cart.length === 0) return false;
    const totalSatang = cart.reduce((s, it) => s + (it.subtotalSatang ?? bahtToSatang(it.subtotal)), 0);
    const parked = {
      id: 'park_' + Date.now(),
      createdAt: new Date().toISOString(),
      note: note || `บิลพัก #${parkedBills.length + 1} (${cart.length} รายการ)`,
      items: [...cart],
      totalSatang,
      total: satangToBaht(totalSatang),
    };
    setParkedBills((prev) => [parked, ...prev]);
    setCart([]);
    return true;
  };

  const restoreParkedBill = (parkedId) => {
    const target = parkedBills.find((b) => b.id === parkedId);
    if (!target) return false;
    setCart(target.items);
    setParkedBills((prev) => prev.filter((b) => b.id !== parkedId));
    return true;
  };

  const deleteParkedBill = (parkedId) => {
    setParkedBills((prev) => prev.filter((b) => b.id !== parkedId));
  };

  // ---------- CHECKOUT, REFUND & VOID ----------
  const checkoutSale = ({
    paymentMethod = 'cash',
    payments = null,
    cashReceived = 0,
    discount = 0,
    cashierName = currentUser?.fullName || 'เจ้าของร้าน',
    customerId = null,
    creditCustomerName = '',
    creditCustomerPhone = '',
    creditNote = '',
    idempotencyKey = null,
  }) => {
    if (!hasPermission(userRole, PERMISSIONS.POS_SELL)) {
      return null;
    }

    const stockTrackingOn = settings.stockTrackingEnabled !== false;
    const res = executeCheckout({
      storeId,
      cart,
      products,
      salesHistory,
      paymentMethod,
      payments,
      cashReceived,
      discount,
      cashierName,
      customerId,
      idempotencyKey: idempotencyKey || generateIdempotencyKey('sale'),
      allowNegativeStock: !stockTrackingOn || settings.allowNegativeStock !== false,
    });

    if (!res.success) {
      return null;
    }

    const enrichedSale =
      paymentMethod === 'credit'
        ? {
            ...res.sale,
            creditStatus: 'unpaid',
            creditCustomerName: String(creditCustomerName || '').trim() || 'ลูกค้าเงินเชื่อ',
            creditCustomerPhone: String(creditCustomerPhone || '').trim(),
            creditNote: String(creditNote || '').trim(),
          }
        : res.sale;

    if (!res.duplicate) {
      if (stockTrackingOn) {
        setProducts(res.nextProducts);
        if (res.newMovements.length > 0) {
          setStockMovements((prev) => [...res.newMovements, ...prev]);
        }
      }
      setSalesHistory((prev) => [enrichedSale, ...prev]);

      // Award loyalty points (1 point per 25 Baht spent) if customer attached
      if (customerId) {
        const earnedPoints = Math.floor(res.sale.total / 25);
        if (earnedPoints > 0) {
          setCustomers((prev) =>
            prev.map((c) => {
              if (c.id !== customerId) return c;
              const nextPoints = (c.points || 0) + earnedPoints;
              const nextTier = nextPoints >= 500 ? 'gold' : nextPoints >= 150 ? 'silver' : 'member';
              return {
                ...c,
                points: nextPoints,
                tier: nextTier,
                totalSpent: Number(((c.totalSpent || 0) + res.sale.total).toFixed(2)),
                visitCount: (c.visitCount || 0) + 1,
                lastPurchaseAt: res.sale.createdAt,
              };
            })
          );
        }
      }

      // Update active shift accurately in Satang (unpaid credit bills do NOT add to cash/promptpay until settled!)
      if (activeShift && activeShift.status === 'open') {
        const isCreditSale = paymentMethod === 'credit';
        const saleCashSatang = isCreditSale
          ? 0
          : (res.sale.payments || [])
              .filter((p) => p.method === 'cash')
              .reduce((s, p) => s + p.amountSatang, 0);
        const salePromptSatang = isCreditSale
          ? 0
          : (res.sale.payments || [])
              .filter((p) => p.method === 'promptpay' || p.method === 'transfer')
              .reduce((s, p) => s + p.amountSatang, 0);

        setActiveShift((prev) => {
          if (!prev) return prev;
          const nextTotalSatang = (prev.totalSalesSatang ?? bahtToSatang(prev.totalSales)) + res.sale.totalSatang;
          const nextCashSatang = (prev.cashSalesSatang ?? bahtToSatang(prev.cashSales)) + saleCashSatang;
          const nextPromptSatang = (prev.promptpaySalesSatang ?? bahtToSatang(prev.promptpaySales)) + salePromptSatang;
          return {
            ...prev,
            totalSalesSatang: nextTotalSatang,
            cashSalesSatang: nextCashSatang,
            promptpaySalesSatang: nextPromptSatang,
            totalSales: satangToBaht(nextTotalSatang),
            cashSales: satangToBaht(nextCashSatang),
            promptpaySales: satangToBaht(nextPromptSatang),
            billCount: (prev.billCount || 0) + 1,
          };
        });
      }

      // Queue for offline-first sync
      queueOfflineOperation({
        storeId,
        idempotencyKey: enrichedSale.idempotencyKey,
        type: 'sale',
        payload: enrichedSale,
      }).then(() => triggerSyncNow());
    }

    if (settings.soundEnabled) playCashRegisterChime();
    setCart([]);
    return enrichedSale;
  };

  const refundOrVoidSale = ({ saleId, mode = 'refunded', reason, restockItems = true }) => {
    if (!hasPermission(userRole, PERMISSIONS.POS_REFUND_VOID)) {
      return { success: false, error: 'ไม่มีสิทธิ์คืนสินค้าหรือยกเลิกบิล' };
    }
    const res = executeRefundOrVoid({
      saleId,
      mode,
      reason,
      restockItems,
      performedBy: currentUser?.fullName || 'เจ้าของร้าน',
      products,
      salesHistory,
    });
    if (!res.success) return res;
    setProducts(res.nextProducts);
    setSalesHistory(res.nextSalesHistory);
    if (res.newMovements.length > 0) {
      setStockMovements((prev) => [...res.newMovements, ...prev]);
    }
    return { success: true };
  };

  // ---------- INVENTORY & PRODUCTS ----------
  const restockProduct = ({
    productId,
    qty,
    conversionRate = 1,
    costPrice,
    newSellPrice,
    lotNumber,
    expiryDate,
    supplier,
    performedBy = currentUser?.fullName || 'เจ้าของร้าน',
  }) => {
    if (!hasPermission(userRole, PERMISSIONS.RESTOCK)) return false;
    const res = executeRestock({
      productId,
      qty,
      conversionRate,
      costPricePerPackOrUnit: costPrice,
      newSellPrice,
      lotNumber,
      expiryDate,
      supplier,
      performedBy,
      products,
    });
    if (!res.success) return false;
    setProducts(res.nextProducts);
    setStockMovements((prev) => [res.movement, ...prev]);
    return true;
  };

  const adjustStock = ({
    productId,
    countedStock,
    reason = 'ตรวจนับสต็อกประจำงวด',
    movementType = null,
    performedBy = currentUser?.fullName || 'เจ้าของร้าน',
  }) => {
    if (!hasPermission(userRole, PERMISSIONS.STOCK_AUDIT)) return false;
    const parsedCounted = Number(countedStock);
    if (!Number.isFinite(parsedCounted) || parsedCounted < 0) return false;

    const targetProduct = products.find((p) => p.id === productId);
    if (!targetProduct) return false;

    const oldStock = Number(targetProduct.stock) || 0;
    const diff = Number((parsedCounted - oldStock).toFixed(4));

    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, stock: parsedCounted } : p))
    );

    if (diff !== 0) {
      setStockMovements((prev) => [
        {
          id: 'mov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          productId,
          productName: targetProduct.name,
          type: movementType || (diff > 0 ? 'adjustment_in' : 'adjustment_out'),
          qty: diff,
          unit: targetProduct.baseUnit || targetProduct.unit || 'ชิ้น',
          reason,
          performedBy,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
    return true;
  };

  const findDuplicateProduct = useCallback(
    ({ barcode = '', name = '', excludeId = null } = {}) => {
      const cleanBarcode = String(barcode || '').trim();
      const cleanName = String(name || '').trim().toLowerCase();
      if (cleanBarcode) {
        for (const p of products) {
          if (excludeId && p.id === excludeId) continue;
          if (String(p.barcode || '').trim() === cleanBarcode) {
            return { type: 'barcode', product: p };
          }
          if (Array.isArray(p.aliasBarcodes) && p.aliasBarcodes.some((b) => String(b || '').trim() === cleanBarcode)) {
            return { type: 'alias_barcode', product: p };
          }
          if (Array.isArray(p.units) && p.units.some((u) => String(u.barcode || '').trim() === cleanBarcode)) {
            return { type: 'unit_barcode', product: p };
          }
        }
      }
      if (cleanName) {
        const nameMatch = products.find(
          (p) => (!excludeId || p.id !== excludeId) && String(p.name || '').trim().toLowerCase() === cleanName
        );
        if (nameMatch) {
          return { type: 'name', product: nameMatch };
        }
      }
      return null;
    },
    [products]
  );

  const addProduct = (productData) => {
    if (!hasPermission(userRole, PERMISSIONS.PRODUCT_CREATE_EDIT)) return null;
    const cleanBarcode = String(productData.barcode || '').trim();
    if (cleanBarcode) {
      const dup = findDuplicateProduct({ barcode: cleanBarcode });
      if (dup && (dup.type === 'barcode' || dup.type === 'alias_barcode' || dup.type === 'unit_barcode')) {
        return { ...dup.product, _duplicate: true, _duplicateType: dup.type };
      }
    }
    const newId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'prod_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
    const newProduct = {
      id: newId,
      active: true,
      publishOnline: false,
      units: [],
      aliasBarcodes: [],
      ...productData,
      baseUnit: productData.baseUnit || productData.unit || 'ชิ้น',
      unit: productData.unit || productData.baseUnit || 'ชิ้น',
      barcode: cleanBarcode,
      sellPrice: Number(productData.sellPrice) || 0,
      costPrice: Number(productData.costPrice) || 0,
      stock: Number(productData.stock) || 0,
      minStockAlert: Number(productData.minStockAlert) || 0,
    };
    setProducts((prev) => [newProduct, ...prev]);
    if (activeStore?.cloudBacked) {
      upsertCloudStoreProduct(storeId, newProduct).catch(() => {});
    }
    return newProduct;
  };

  /**
   * Link an extra barcode (e.g. different scent/flavor at the SAME price) to an existing store product.
   * Example: 15 scents of fabric softener all share 1 product record with 15 barcodes!
   */
  const linkBarcodeToProduct = (productId, rawBarcode) => {
    if (!hasPermission(userRole, PERMISSIONS.PRODUCT_CREATE_EDIT)) {
      return { success: false, error: 'ไม่มีสิทธิ์แก้ไขสินค้า' };
    }
    const cleanBarcode = String(rawBarcode || '').trim();
    if (!cleanBarcode) return { success: false, error: 'ไม่มีรหัสบาร์โค้ด' };

    const dup = findDuplicateProduct({ barcode: cleanBarcode });
    if (dup && dup.product.id !== productId) {
      return {
        success: false,
        duplicate: true,
        error: `บาร์โค้ดนี้ผูกอยู่กับ "${dup.product.name}" แล้ว`,
      };
    }

    let linkedProduct = null;
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== productId) return p;
        const existing = Array.isArray(p.aliasBarcodes) ? p.aliasBarcodes : [];
        const nextAliases =
          String(p.barcode || '').trim() === cleanBarcode || existing.includes(cleanBarcode)
            ? existing
            : [...existing, cleanBarcode];
        linkedProduct = { ...p, aliasBarcodes: nextAliases };
        return linkedProduct;
      })
    );

    if (!linkedProduct) {
      linkedProduct = products.find((p) => p.id === productId) || null;
    }
    if (linkedProduct && activeStore?.cloudBacked) {
      upsertCloudStoreProduct(storeId, linkedProduct).catch(() => {});
    }
    return { success: Boolean(linkedProduct), product: linkedProduct };
  };

  // ---------- INCOMPLETE PRODUCT QUEUE (FOR BULK SCAN MODE) ----------
  const addToIncompleteQueue = (entry) => {
    const cleanBarcode = String(entry.barcode || '').trim();
    if (!cleanBarcode) return { success: false, error: 'ไม่มีรหัสบาร์โค้ด' };
    if (incompleteQueue.some((i) => i.barcode === cleanBarcode)) {
      return { success: false, duplicate: true, error: 'บาร์โค้ดนี้อยู่ในคิวรอเติมข้อมูลแล้ว' };
    }
    const item = {
      id: 'inq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 4),
      barcode: cleanBarcode,
      name: String(entry.name || '').trim(),
      brand: String(entry.brand || '').trim(),
      image: entry.image || '',
      note: String(entry.note || '').trim(),
      createdAt: new Date().toISOString(),
    };
    setIncompleteQueue((prev) => [item, ...prev]);
    return { success: true, item };
  };

  const removeFromIncompleteQueue = (queueId) => {
    setIncompleteQueue((prev) => prev.filter((q) => q.id !== queueId));
  };

  const bulkImportProducts = (validRows) => {
    if (!hasPermission(userRole, PERMISSIONS.PRODUCT_HUB_IMPORT)) return null;
    const batchId = 'imp_' + Date.now();
    const created = validRows.map((row, idx) => ({
      id: `prod_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 4)}`,
      importBatchId: batchId,
      name: row.name,
      barcode: String(row.barcode || '').trim(),
      categoryId: row.categoryId || 'cat_dry_food',
      type: row.type || 'packaged',
      isWeighted: Boolean(row.isWeighted),
      unit: row.unit || 'ชิ้น',
      baseUnit: row.unit || 'ชิ้น',
      sellPrice: Number(row.sellPrice) || 0,
      costPrice: Number(row.costPrice) || 0,
      stock: Number(row.stock) || 0,
      minStockAlert: 5,
      units: Array.isArray(row.units) ? row.units : [],
      active: true,
      publishOnline: false,
    }));
    setProducts((prev) => [...created, ...prev]);
    setLastImportBatch({ batchId, count: created.length, createdAt: new Date().toISOString() });
    return { batchId, count: created.length };
  };

  const undoLastImport = () => {
    if (!lastImportBatch) return false;
    setProducts((prev) => prev.filter((p) => p.importBatchId !== lastImportBatch.batchId));
    setLastImportBatch(null);
    return true;
  };

  const updateProduct = (productId, updates) => {
    if (!hasPermission(userRole, PERMISSIONS.PRODUCT_CREATE_EDIT)) return false;
    let updatedItem = null;
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== productId) return p;
        updatedItem = {
          ...p,
          ...updates,
          barcode: updates.barcode !== undefined ? String(updates.barcode).trim() : p.barcode,
          baseUnit: updates.baseUnit || updates.unit || p.baseUnit || p.unit,
        };
        return updatedItem;
      })
    );
    if (updatedItem && activeStore?.cloudBacked) {
      upsertCloudStoreProduct(storeId, updatedItem).catch(() => {});
    }
    return true;
  };

  const toggleProductActive = (productId) => {
    let nextActive = false;
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id === productId) {
          nextActive = p.active === false;
          return { ...p, active: nextActive };
        }
        return p;
      })
    );
    return nextActive;
  };

  const updateProductPrice = (productId, newSellPrice, newCostPrice = null) => {
    const parsedSell = Number(newSellPrice);
    if (!Number.isFinite(parsedSell) || parsedSell <= 0) return false;
    let updatedItem = null;
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== productId) return p;
        updatedItem = {
          ...p,
          sellPrice: parsedSell,
          ...(newCostPrice !== null && newCostPrice !== '' && Number.isFinite(Number(newCostPrice))
            ? { costPrice: Number(newCostPrice) }
            : {}),
        };
        return updatedItem;
      })
    );
    if (updatedItem && activeStore?.cloudBacked) {
      upsertCloudStoreProduct(storeId, updatedItem).catch(() => {});
    }
    return true;
  };

  // Mark an unpaid credit ("ลงบัญชีเชื่อ") sale as settled (paid by cash or promptpay)
  const settleCreditSale = (saleId, settledMethod = 'cash') => {
    const target = salesHistory.find((s) => s.id === saleId && s.paymentMethod === 'credit' && s.creditStatus !== 'paid');
    if (!target) return false;
    const paidAt = new Date().toISOString();
    setSalesHistory((prev) =>
      prev.map((s) =>
        s.id === saleId
          ? {
              ...s,
              creditStatus: 'paid',
              settledMethod,
              paidAt,
            }
          : s
      )
    );
    if (activeShift) {
      const amtSatang = target.totalSatang ?? bahtToSatang(target.total || 0);
      setActiveShift((prev) => {
        if (!prev) return prev;
        const nextCash = (prev.cashSalesSatang || 0) + (settledMethod === 'cash' ? amtSatang : 0);
        const nextPp = (prev.promptpaySalesSatang || 0) + (settledMethod === 'promptpay' ? amtSatang : 0);
        return {
          ...prev,
          cashSalesSatang: nextCash,
          promptpaySalesSatang: nextPp,
          cashSales: satangToBaht(nextCash),
          promptpaySales: satangToBaht(nextPp),
        };
      });
    }
    return true;
  };

  const deleteProduct = async (productId) => {
    if (!hasPermission(userRole, PERMISSIONS.PRODUCT_DELETE) || !productId) return false;
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    setCart((prev) => prev.filter((item) => item.productId !== productId));
    return true;
  };

  // ---------- OPERATING EXPENSES (STRICTLY SEPARATE FROM INVENTORY PURCHASES) ----------
  const addExpense = ({ category, description, amount, expenseDate }) => {
    if (!hasPermission(userRole, PERMISSIONS.EXPENSES_MANAGE)) return null;
    const amountSatang = bahtToSatang(amount);
    if (amountSatang <= 0 || !String(description || '').trim()) return null;
    const record = {
      id: 'exp_' + Date.now(),
      category: category || 'other',
      description: String(description).trim(),
      amountSatang,
      amount: satangToBaht(amountSatang),
      expenseDate: expenseDate || getBangkokDateKey(),
      recordedBy: currentUser?.fullName || 'เจ้าของร้าน',
      createdAt: new Date().toISOString(),
    };
    setExpenses((prev) => [record, ...prev]);
    return record;
  };

  const deleteExpense = (expenseId) => {
    if (!hasPermission(userRole, PERMISSIONS.EXPENSES_MANAGE)) return false;
    setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
    return true;
  };

  // ---------- SHIFTS ----------
  const openNewShift = (startCash = 1000, cashierName = currentUser?.fullName || 'เจ้าของร้าน') => {
    const startSatang = bahtToSatang(startCash);
    const newShift = {
      id: 'shift_' + Date.now(),
      cashierName,
      openedAt: new Date().toISOString(),
      startCashSatang: startSatang,
      startCash: satangToBaht(startSatang),
      cashOutSatang: 0,
      cashOut: 0,
      status: 'open',
      totalSalesSatang: 0,
      cashSalesSatang: 0,
      promptpaySalesSatang: 0,
      totalSales: 0,
      cashSales: 0,
      promptpaySales: 0,
      billCount: 0,
    };
    setActiveShift(newShift);
    return newShift;
  };

  const recordShiftCashOut = (amountBaht, note = '') => {
    if (!activeShift) return false;
    const outSatang = bahtToSatang(amountBaht);
    if (outSatang <= 0) return false;
    setActiveShift((prev) => {
      if (!prev) return prev;
      const nextOut = (prev.cashOutSatang || 0) + outSatang;
      return {
        ...prev,
        cashOutSatang: nextOut,
        cashOut: satangToBaht(nextOut),
        cashOutLogs: [...(prev.cashOutLogs || []), { amount: satangToBaht(outSatang), note, at: new Date().toISOString() }],
      };
    });
    return true;
  };

  const closeShift = ({ actualCash = 0, note = '' }) => {
    if (!activeShift) return null;
    const now = new Date().toISOString();
    const startSatang = activeShift.startCashSatang ?? bahtToSatang(activeShift.startCash);
    const cashSalesSatang = activeShift.cashSalesSatang ?? bahtToSatang(activeShift.cashSales);
    const cashOutSatang = activeShift.cashOutSatang ?? 0;
    const expectedSatang = startSatang + cashSalesSatang - cashOutSatang;
    const actualSatang = bahtToSatang(actualCash);
    const diffSatang = actualSatang - expectedSatang;

    const closed = {
      ...activeShift,
      closedAt: now,
      actualCashSatang: actualSatang,
      expectedCashSatang: expectedSatang,
      cashDifferenceSatang: diffSatang,
      actualCash: satangToBaht(actualSatang),
      expectedCash: satangToBaht(expectedSatang),
      cashDifference: satangToBaht(diffSatang),
      note,
      status: 'closed',
    };

    setShiftHistory((prev) => [closed, ...prev]);
    setActiveShift(null);
    return closed;
  };

  // ---------- CUSTOMERS & PROMOTIONS ----------
  const addCustomer = ({ displayName, phone = '', marketingConsent = false }) => {
    const name = String(displayName || '').trim();
    if (!name) return null;
    const memberCode = 'M' + String(Date.now()).slice(-6);
    const next = {
      id: 'cust_' + Date.now(),
      storeId,
      memberCode,
      displayName: name,
      phone: String(phone || '').trim(),
      points: 0,
      tier: 'member',
      totalSpent: 0,
      visitCount: 0,
      marketingConsent: Boolean(marketingConsent),
      consentUpdatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    setCustomers((prev) => [next, ...prev]);
    return next;
  };

  const redeemCustomerPoints = (customerId, pointsToRedeem) => {
    const pts = Math.floor(Number(pointsToRedeem) || 0);
    const target = customers.find((c) => c.id === customerId);
    if (!target || pts <= 0 || target.points < pts) return { success: false, discountBaht: 0 };
    // 10 points = 1 Baht discount
    const discountBaht = satangToBaht(pts * 10);
    setCustomers((prev) =>
      prev.map((c) => (c.id === customerId ? { ...c, points: c.points - pts } : c))
    );
    return { success: true, discountBaht };
  };

  const addPromotion = ({ name, promoType, minQty = 2, bundlePrice = 0, thresholdBaht = 0, discountBaht = 0 }) => {
    const promo = {
      id: 'promo_' + Date.now(),
      name: String(name || '').trim(),
      promoType,
      minQty: Number(minQty) || 2,
      bundlePrice: Number(bundlePrice) || 0,
      thresholdBaht: Number(thresholdBaht) || 0,
      discountBaht: Number(discountBaht) || 0,
      active: true,
      createdAt: new Date().toISOString(),
    };
    setPromotions((prev) => [promo, ...prev]);
    return promo;
  };

  // ---------- ONLINE ORDERS (WITH STOCK RESERVATION & RELEASE ON CANCEL) ----------
  const createOnlineOrder = ({ customerName, customerPhone, pickupNote = '', items = [] }) => {
    if (!items.length) return { success: false, error: 'กรุณาเลือกสินค้าอย่างน้อย 1 รายการ' };

    // Verify stock availability before reserving
    for (const it of items) {
      const prod = products.find((p) => p.id === it.productId && p.publishOnline && p.active !== false);
      if (!prod) return { success: false, error: `ไม่พบสินค้า ${it.name}` };
      if ((Number(prod.stock) || 0) < Number(it.qty)) {
        return { success: false, error: `สินค้า ${prod.name} เหลือไม่พอสำหรับสั่งจอง` };
      }
    }

    const totalSatang = items.reduce(
      (sum, it) => sum + calcLineTotalSatang(bahtToSatang(it.sellPrice), it.qty),
      0
    );
    const orderNumber = `ONL-${getBangkokDateKey().replace(/-/g, '')}-${String(onlineOrders.length + 1).padStart(3, '0')}`;

    // Reserve stock immediately to prevent double selling between POS and Online Store
    setProducts((prev) =>
      prev.map((p) => {
        const hit = items.find((i) => i.productId === p.id);
        if (!hit) return p;
        return {
          ...p,
          stock: Number(((Number(p.stock) || 0) - Number(hit.qty)).toFixed(3)),
          reservedStock: Number(((Number(p.reservedStock) || 0) + Number(hit.qty)).toFixed(3)),
        };
      })
    );

    const newOrder = {
      id: 'ord_' + Date.now(),
      storeId,
      orderNumber,
      customerName: String(customerName || '').trim(),
      customerPhone: String(customerPhone || '').trim(),
      pickupNote: String(pickupNote || '').trim(),
      items,
      totalSatang,
      total: satangToBaht(totalSatang),
      status: 'pending_confirmation', // pending_confirmation | confirmed | preparing | ready_for_pickup | completed | cancelled
      createdAt: new Date().toISOString(),
    };
    setOnlineOrders((prev) => [newOrder, ...prev]);
    return { success: true, order: newOrder };
  };

  const updateOnlineOrderStatus = (orderId, nextStatus) => {
    const target = onlineOrders.find((o) => o.id === orderId);
    if (!target || target.status === nextStatus) return false;

    // Release reserved stock if cancelled from an active reserved status
    if (nextStatus === 'cancelled' && target.status !== 'cancelled' && target.status !== 'completed') {
      setProducts((prev) =>
        prev.map((p) => {
          const hit = (target.items || []).find((i) => i.productId === p.id);
          if (!hit) return p;
          return {
            ...p,
            stock: Number(((Number(p.stock) || 0) + Number(hit.qty)).toFixed(3)),
            reservedStock: Math.max(0, Number(((Number(p.reservedStock) || 0) - Number(hit.qty)).toFixed(3))),
          };
        })
      );
    }

    // Clear reservation flag when completed
    if (nextStatus === 'completed' && target.status !== 'completed') {
      setProducts((prev) =>
        prev.map((p) => {
          const hit = (target.items || []).find((i) => i.productId === p.id);
          if (!hit) return p;
          return {
            ...p,
            reservedStock: Math.max(0, Number(((Number(p.reservedStock) || 0) - Number(hit.qty)).toFixed(3))),
          };
        })
      );
    }

    setOnlineOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus, updatedAt: new Date().toISOString() } : o))
    );
    return true;
  };

  // ---------- PIN SECURITY (HASHED) ----------
  const setAdminPin = async (newPin) => {
    const clean = String(newPin || '').trim();
    if (!/^\d{4,6}$/.test(clean)) return false;
    const hashed = await hashSecret(clean, `pin_${storeId}`);
    setSettings((prev) => {
      const next = { ...prev, adminPinHash: hashed };
      delete next.adminPin;
      return next;
    });
    return true;
  };

  const verifyAdminPin = async (enteredPin) => {
    if (settings.adminPinHash) {
      return verifySecret(String(enteredPin), settings.adminPinHash, `pin_${storeId}`);
    }
    // Real stores with no PIN configured cannot be bypassed with '1234'
    return false;
  };

  // ---------- FULL STORE BACKUP & RESTORE (DATA PORTABILITY / PDPA) ----------
  const exportStoreBackup = () => {
    return {
      schemaVersion: 'paruay_backup_v2',
      exportedAt: new Date().toISOString(),
      storeId,
      storeName: activeStore?.name || settings.shopName,
      products,
      suppliers,
      settings: { ...settings, adminPinHash: undefined }, // Never export credential hashes
      salesHistory,
      stockMovements,
      expenses,
      shiftHistory,
      customers,
      promotions,
      onlineOrders,
    };
  };

  const restoreStoreBackup = (backupObj) => {
    if (!backupObj || backupObj.schemaVersion !== 'paruay_backup_v2' || !Array.isArray(backupObj.products)) {
      return { success: false, error: 'ไฟล์สำรองข้อมูลไม่ถูกต้องหรือไม่รองรับ' };
    }
    setProducts(backupObj.products);
    if (Array.isArray(backupObj.suppliers)) setSuppliers(backupObj.suppliers);
    if (Array.isArray(backupObj.salesHistory)) setSalesHistory(backupObj.salesHistory);
    if (Array.isArray(backupObj.stockMovements)) setStockMovements(backupObj.stockMovements);
    if (Array.isArray(backupObj.expenses)) setExpenses(backupObj.expenses);
    if (Array.isArray(backupObj.shiftHistory)) setShiftHistory(backupObj.shiftHistory);
    if (Array.isArray(backupObj.customers)) setCustomers(backupObj.customers);
    if (Array.isArray(backupObj.promotions)) setPromotions(backupObj.promotions);
    if (Array.isArray(backupObj.onlineOrders)) setOnlineOrders(backupObj.onlineOrders);
    return { success: true, restoredProducts: backupObj.products.length, restoredSales: (backupObj.salesHistory || []).length };
  };

  return (
    <StoreContext.Provider
      value={{
        storeId,
        isDemoMode,
        activeBranchId,
        setActiveBranchId,
        products,
        categories,
        suppliers,
        settings,
        userRole,
        activeShift,
        shiftHistory,
        cart,
        parkedBills,
        salesHistory,
        stockMovements,
        expenses,
        customers,
        promotions,
        onlineOrders,
        incompleteQueue,
        lastImportBatch,
        isOnline,
        isCloudConnected,
        cloudSyncStatus,
        pendingSyncCount,
        triggerSyncNow,
        connectSupabase,
        disconnectSupabase,
        resetDemoStore,
        setUserRole,
        setSettings,
        setSuppliers,
        addToCart,
        updateCartItemQty,
        updateCartItemDiscount,
        removeFromCart,
        clearCart,
        parkBill,
        restoreParkedBill,
        deleteParkedBill,
        checkoutSale,
        refundOrVoidSale,
        settleCreditSale,
        restockProduct,
        adjustStock,
        updateProductPrice,
        addProduct,
        findDuplicateProduct,
        linkBarcodeToProduct,
        addToIncompleteQueue,
        removeFromIncompleteQueue,
        bulkImportProducts,
        undoLastImport,
        updateProduct,
        deleteProduct,
        toggleProductActive,
        addExpense,
        deleteExpense,
        openNewShift,
        recordShiftCashOut,
        closeShift,
        addCustomer,
        redeemCustomerPoints,
        addPromotion,
        createOnlineOrder,
        updateOnlineOrderStatus,
        setAdminPin,
        verifyAdminPin,
        exportStoreBackup,
        restoreStoreBackup,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within StoreProvider');
  }
  return context;
}

// Helper for public Online Storefront (/shop/:slug) to read ONLY published items safely
export async function loadPublicStoreCatalog(storeId) {
  const bundle = await idbGet(`tenant_bundle_${storeId}`);
  const rawProducts = Array.isArray(bundle?.products)
    ? bundle.products
    : storeId === 'store_demo'
    ? INITIAL_PRODUCTS
    : readLs(makePrefix(storeId) + 'products', []);

  // STRICT PRIVACY: Strip costPrice, internal stock count, supplier, and margins!
  return rawProducts
    .filter((p) => p && p.active !== false && p.publishOnline !== false)
    .map((p) => ({
      id: p.id,
      name: p.name,
      categoryId: p.categoryId,
      sellPrice: Number(p.sellPrice) || 0,
      unit: p.unit || 'ชิ้น',
      isWeighted: Boolean(p.isWeighted),
      inStock: (Number(p.stock) || 0) > 0,
      image: p.image || '',
    }));
}
