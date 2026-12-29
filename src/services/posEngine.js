/**
 * posEngine.js
 * Pure, deterministic POS & Inventory core business logic.
 * Used by StoreContext AND directly verified by unit/integration tests.
 *
 * Guarantees:
 * - All money uses integer Satang (zero floating-point error).
 * - Pack and single sales deduct from ONE unified base_unit stock pool.
 * - Cost & sell prices are snapshotted at sale time; future cost edits NEVER alter past profit.
 * - Idempotency keys prevent duplicate bills on retry or offline sync.
 * - Refunds restore exact base_unit quantities and record stock movements.
 */

import {
  bahtToSatang,
  satangToBaht,
  calcLineTotalSatang,
  calcChangeSatang,
  toBaseUnitQty,
  getBangkokDateKey,
} from '../utils/money.js';
import { generateIdempotencyKey } from '../utils/crypto.js';

/**
 * Create a normalized cart item supporting:
 *   - regular single unit
 *   - multi-unit pack (conversionRate > 1, e.g., 1 pack = 12 bottles)
 *   - weighted item (kg or reverse-calculated from budget Baht)
 *   - unregistered quick sale item
 *   - optional item-level discount
 */
export function buildCartItem(product, options = {}) {
  const {
    weightInKg = null,
    priceTarget = null,
    quantity = 1,
    selectedUnit = null, // { unitName, conversionRate, sellPrice, barcode }
    itemDiscountBaht = 0,
    isUnregistered = false,
    customName = '',
    customPrice = 0,
    customCost = 0,
    barcode = '',
  } = options;

  const cartItemId = 'item_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);

  if (isUnregistered) {
    const unitPriceSatang = bahtToSatang(customPrice);
    const unitCostSatang = bahtToSatang(customCost);
    const qty = Number(quantity) || 1;
    const itemDiscountSatang = bahtToSatang(itemDiscountBaht);
    const subtotalSatang = calcLineTotalSatang(unitPriceSatang, qty, itemDiscountSatang);
    return {
      cartItemId,
      productId: null,
      name: customName || 'สินค้านอกคลัง',
      sellPrice: satangToBaht(unitPriceSatang),
      costPrice: satangToBaht(unitCostSatang),
      unitPriceSatang,
      unitCostSatang,
      qty,
      unit: 'ชิ้น',
      baseUnit: 'ชิ้น',
      conversionRate: 1,
      qtyBaseDeducted: qty,
      itemDiscountSatang,
      subtotalSatang,
      subtotal: satangToBaht(subtotalSatang),
      isWeighted: false,
      isUnregistered: true,
      barcode: barcode || 'N/A',
    };
  }

  const baseUnit = product.baseUnit || product.unit || 'ชิ้น';
  const baseCostSatang = bahtToSatang(product.costPrice);

  // Weighted product
  if (product.isWeighted || product.type === 'fresh' || product.type === 'raw_bulk') {
    const pricePerKgSatang = bahtToSatang(product.sellPrice);
    let finalWeightKg = 1;
    let subtotalSatang = pricePerKgSatang;

    if (priceTarget !== null && priceTarget !== undefined && Number(priceTarget) > 0) {
      subtotalSatang = bahtToSatang(priceTarget);
      finalWeightKg =
        pricePerKgSatang > 0
          ? Number((weightInKg > 0 ? Number(weightInKg) : subtotalSatang / pricePerKgSatang).toFixed(4))
          : 0;
    } else if (weightInKg !== null && weightInKg !== undefined && Number(weightInKg) > 0) {
      finalWeightKg = Number(Number(weightInKg).toFixed(4));
      subtotalSatang = calcLineTotalSatang(pricePerKgSatang, finalWeightKg, bahtToSatang(itemDiscountBaht));
    }

    return {
      cartItemId,
      productId: product.id,
      name: product.name,
      sellPrice: satangToBaht(pricePerKgSatang),
      costPrice: satangToBaht(baseCostSatang),
      unitPriceSatang: pricePerKgSatang,
      unitCostSatang: baseCostSatang,
      qty: finalWeightKg,
      weightInKg: finalWeightKg,
      unit: baseUnit,
      baseUnit,
      conversionRate: 1,
      qtyBaseDeducted: finalWeightKg,
      itemDiscountSatang: bahtToSatang(itemDiscountBaht),
      subtotalSatang,
      subtotal: satangToBaht(subtotalSatang),
      isWeighted: true,
      isUnregistered: false,
      barcode: String(product.barcode || ''),
      image: product.image || '',
    };
  }

  // Packaged / Multi-unit item
  const conversionRate = Number(selectedUnit?.conversionRate) || 1;
  const unitName = selectedUnit?.unitName || baseUnit;
  const unitPriceSatang = bahtToSatang(
    selectedUnit?.sellPrice !== undefined ? selectedUnit.sellPrice : product.sellPrice
  );
  const qty = Number(quantity) || 1;
  const itemDiscountSatang = bahtToSatang(itemDiscountBaht);
  const subtotalSatang = calcLineTotalSatang(unitPriceSatang, qty, itemDiscountSatang);
  const qtyBaseDeducted = toBaseUnitQty(qty, conversionRate);

  return {
    cartItemId,
    productId: product.id,
    name: conversionRate > 1 ? `${product.name} (${unitName})` : product.name,
    baseProductName: product.name,
    sellPrice: satangToBaht(unitPriceSatang),
    costPrice: satangToBaht(baseCostSatang),
    unitPriceSatang,
    unitCostSatang: baseCostSatang, // ALWAYS per base_unit for accurate COGS
    qty,
    unit: unitName,
    baseUnit,
    conversionRate,
    qtyBaseDeducted,
    itemDiscountSatang,
    subtotalSatang,
    subtotal: satangToBaht(subtotalSatang),
    isWeighted: false,
    isUnregistered: false,
    barcode: String(selectedUnit?.barcode || product.barcode || ''),
    image: product.image || '',
  };
}

/**
 * Execute an atomic in-memory checkout transition:
 * - Rejects duplicate idempotencyKey without creating duplicate bill or double-deducting stock
 * - Optionally blocks sale if stock insufficient (or records negative warning when allowed)
 * - Snapshots cost & price at sale time so future cost changes NEVER mutate past profit
 * - Deducts unified base_unit stock for both packs and singles
 */
export function executeCheckout({
  storeId,
  cart,
  products,
  salesHistory = [],
  paymentMethod = 'cash',
  payments = null, // Support split payments: [{ method: 'cash', amount: 100 }, { method: 'promptpay', amount: 50 }]
  cashReceived = 0,
  discount = 0,
  cashierName = 'เจ้าของร้าน',
  customerId = null,
  idempotencyKey = null,
  allowNegativeStock = true,
  now = new Date(),
}) {
  if (!Array.isArray(cart) || cart.length === 0) {
    return { success: false, error: 'ยังไม่มีสินค้าในตะกร้า' };
  }

  const key = idempotencyKey || generateIdempotencyKey('sale');

  // 1. Idempotency check
  const duplicate = salesHistory.find((s) => s.idempotencyKey === key);
  if (duplicate) {
    return {
      success: true,
      duplicate: true,
      sale: duplicate,
      nextProducts: products,
      newMovements: [],
    };
  }

  // 2. Stock sufficiency check across unified base_unit totals per product
  const requiredBaseByProduct = new Map();
  for (const item of cart) {
    if (!item.productId || item.isUnregistered) continue;
    const qtyBase = toBaseUnitQty(item.qty, item.conversionRate || 1);
    requiredBaseByProduct.set(
      item.productId,
      Number(((requiredBaseByProduct.get(item.productId) || 0) + qtyBase).toFixed(4))
    );
  }

  const insufficientItems = [];
  for (const [productId, reqBase] of requiredBaseByProduct.entries()) {
    const prod = products.find((p) => p.id === productId);
    if (!prod) continue;
    const available = Number(prod.stock) || 0;
    if (available < reqBase) {
      insufficientItems.push({
        productId,
        name: prod.name,
        available,
        required: reqBase,
        unit: prod.baseUnit || prod.unit || 'ชิ้น',
      });
    }
  }

  if (!allowNegativeStock && insufficientItems.length > 0) {
    return {
      success: false,
      code: 'INSUFFICIENT_STOCK',
      error: `สต็อกไม่พอสำหรับ ${insufficientItems[0].name} (เหลือ ${insufficientItems[0].available} ${insufficientItems[0].unit})`,
      insufficientItems,
    };
  }

  // 3. Exact Satang totals & immutable cost snapshots
  let subtotalSatang = 0;
  let cogsSatang = 0;
  let hasIncompleteCost = false;

  const sanitizedItems = cart.map((item) => {
    const prod = item.productId ? products.find((p) => p.id === item.productId) : null;
    const conv = Number(item.conversionRate) || 1;
    const qtyBaseDeducted = toBaseUnitQty(item.qty, conv);
    const unitPriceSatang = item.unitPriceSatang ?? bahtToSatang(item.sellPrice);
    const unitCostSatangSnapshot = prod
      ? bahtToSatang(prod.costPrice)
      : item.unitCostSatang ?? bahtToSatang(item.costPrice);
    const itemDiscountSatang = item.itemDiscountSatang ?? 0;
    const lineTotalSatang =
      item.subtotalSatang !== undefined
        ? Math.round(item.subtotalSatang)
        : calcLineTotalSatang(unitPriceSatang, item.qty, itemDiscountSatang);

    if (unitCostSatangSnapshot <= 0) hasIncompleteCost = true;
    const lineCogsSatang = calcLineTotalSatang(unitCostSatangSnapshot, qtyBaseDeducted);

    subtotalSatang += lineTotalSatang;
    cogsSatang += lineCogsSatang;

    return {
      cartItemId: item.cartItemId,
      productId: item.productId || null,
      name: item.name || 'สินค้า',
      unit: item.unit || 'ชิ้น',
      baseUnit: prod?.baseUnit || prod?.unit || item.baseUnit || item.unit || 'ชิ้น',
      conversionRate: conv,
      qty: Number(item.qty) || 1,
      qtyBaseDeducted,
      sellPrice: satangToBaht(unitPriceSatang),
      costPrice: satangToBaht(unitCostSatangSnapshot),
      unitPriceSatangSnapshot: unitPriceSatang,
      unitCostSatangSnapshot,
      itemDiscountSatang,
      subtotalSatang: lineTotalSatang,
      subtotal: satangToBaht(lineTotalSatang),
      isWeighted: Boolean(item.isWeighted),
      isUnregistered: Boolean(item.isUnregistered),
      barcode: String(item.barcode || ''),
    };
  });

  const discountSatang = Math.min(subtotalSatang, Math.max(0, bahtToSatang(discount)));
  const totalSatang = Math.max(0, subtotalSatang - discountSatang);

  // Payment breakdown & change calculation
  let normalizedPayments = [];
  let cashReceivedSatang = totalSatang;
  let changeSatang = 0;

  if (Array.isArray(payments) && payments.length > 0) {
    normalizedPayments = payments.map((p) => ({
      method: p.method,
      amountSatang: bahtToSatang(p.amount),
      amount: satangToBaht(bahtToSatang(p.amount)),
      verified: p.method === 'cash', // NEVER claim transfer is bank-verified without bank API
    }));
    const paidSum = normalizedPayments.reduce((s, p) => s + p.amountSatang, 0);
    const ch = calcChangeSatang(paidSum, totalSatang);
    if (!ch.sufficient) {
      return { success: false, error: 'ยอดรับชำระรวมยังน้อยกว่ายอดที่ต้องชำระ' };
    }
    cashReceivedSatang = paidSum;
    changeSatang = ch.changeSatang;
    // The drawer receives only the cash kept after returning change.
    if (changeSatang) {
      const cash = normalizedPayments.find(p => p.method === 'cash');
      if (!cash || cash.amountSatang < changeSatang) return {success:false, error:'ยอดเงินโอนเกินยอดบิล'};
      cash.amountSatang -= changeSatang;
      cash.amount = satangToBaht(cash.amountSatang);
    }
  } else if (paymentMethod === 'cash') {
    cashReceivedSatang = bahtToSatang(cashReceived || satangToBaht(totalSatang));
    const ch = calcChangeSatang(cashReceivedSatang, totalSatang);
    if (!ch.sufficient) {
      return { success: false, error: 'จำนวนเงินที่รับน้อยกว่ายอดชำระ' };
    }
    changeSatang = ch.changeSatang;
    normalizedPayments = [{ method: 'cash', amountSatang: totalSatang, amount: satangToBaht(totalSatang), verified: true }];
  } else {
    normalizedPayments = [{ method: paymentMethod, amountSatang: totalSatang, amount: satangToBaht(totalSatang), verified: false }];
  }

  const bkkDate = getBangkokDateKey(now).replace(/-/g, '');
  const seq = String(salesHistory.length + 1).padStart(4, '0');
  const billNumber = `INV-${bkkDate}-${seq}`;

  // 4. Deduct unified base_unit stock
  const newMovements = [];
  const nextProducts = products.map((p) => {
    const deduct = requiredBaseByProduct.get(p.id);
    if (!deduct) return p;
    const currentStock = Number(p.stock) || 0;
    const nextStock = Number((currentStock - deduct).toFixed(4));
    newMovements.push({
      id: 'mov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      productId: p.id,
      productName: p.name,
      type: 'sale',
      qty: -deduct,
      unit: p.baseUnit || p.unit || 'ชิ้น',
      unitCostSatang: bahtToSatang(p.costPrice),
      reason: 'ขายหน้าร้าน',
      performedBy: cashierName,
      timestamp: now.toISOString(),
      billRef: billNumber,
    });
    return { ...p, stock: nextStock };
  });

  const sale = {
    id: 'sale_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
    storeId,
    idempotencyKey: key,
    billNumber,
    createdAt: now.toISOString(),
    cashierName,
    customerId,
    items: sanitizedItems,
    itemCount: sanitizedItems.length,
    subtotalSatang,
    discountSatang,
    totalSatang,
    cogsSatang,
    grossProfitSatang: totalSatang - cogsSatang,
    hasIncompleteCost,
    subtotal: satangToBaht(subtotalSatang),
    discount: satangToBaht(discountSatang),
    total: satangToBaht(totalSatang),
    paymentMethod: normalizedPayments.length > 1 ? 'split' : paymentMethod,
    payments: normalizedPayments,
    cashReceivedSatang,
    changeSatang,
    cashReceived: satangToBaht(cashReceivedSatang),
    change: satangToBaht(changeSatang),
    status: 'completed',
    stockWarnings: insufficientItems,
  };

  return {
    success: true,
    duplicate: false,
    sale,
    nextProducts,
    newMovements,
  };
}

/**
 * Execute Refund or Void Bill with mandatory reason & automatic base_unit stock restoration.
 */
export function executeRefundOrVoid({
  saleId,
  mode = 'refunded', // 'refunded' | 'voided'
  reason = '',
  restockItems = true,
  performedBy = 'เจ้าของร้าน',
  products = [],
  salesHistory = [],
  now = new Date(),
}) {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    return { success: false, error: 'กรุณาระบุเหตุผลในการคืนสินค้าหรือยกเลิกบิล' };
  }
  const target = salesHistory.find((s) => s.id === saleId);
  if (!target) {
    return { success: false, error: 'ไม่พบเลขที่บิลที่ต้องการทำรายการ' };
  }
  if (target.status !== 'completed') {
    return { success: false, error: 'บิลนี้ถูกคืนหรือยกเลิกไปแล้ว' };
  }

  const restoreMap = new Map();
  if (restockItems && target.trackStock !== false) {
    for (const item of target.items || []) {
      if (!item.productId || item.isUnregistered) continue;
      const qtyBase = Number(item.qtyBaseDeducted ?? toBaseUnitQty(item.qty, item.conversionRate || 1));
      restoreMap.set(item.productId, Number(((restoreMap.get(item.productId) || 0) + qtyBase).toFixed(4)));
    }
  }

  const newMovements = [];
  const nextProducts = products.map((p) => {
    const addBack = restoreMap.get(p.id);
    if (!addBack) return p;
    const nextStock = Number(((Number(p.stock) || 0) + addBack).toFixed(4));
    newMovements.push({
      id: 'mov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      productId: p.id,
      productName: p.name,
      type: mode === 'voided' ? 'void_restock' : 'refund',
      qty: addBack,
      unit: p.baseUnit || p.unit || 'ชิ้น',
      reason: `${mode === 'voided' ? 'ยกเลิกบิล' : 'คืนสินค้า'}: ${cleanReason}`,
      performedBy,
      timestamp: now.toISOString(),
      billRef: target.billNumber,
    });
    return { ...p, stock: nextStock };
  });

  const nextSalesHistory = salesHistory.map((s) =>
    s.id === saleId
      ? {
          ...s,
          status: mode,
          refundReason: cleanReason,
          refundAmountSatang: s.totalSatang ?? bahtToSatang(s.total),
          refundedAt: now.toISOString(),
          refundedBy: performedBy,
          restockedOnRefund: restockItems,
        }
      : s
  );

  return {
    success: true,
    nextProducts,
    nextSalesHistory,
    newMovements,
  };
}

/**
 * Restock product with conversion rate + weighted average cost calculation.
 */
export function executeRestock({
  productId,
  qty,
  conversionRate = 1,
  costPricePerPackOrUnit = null,
  newSellPrice = null,
  lotNumber = '',
  expiryDate = '',
  supplier = '',
  performedBy = 'เจ้าของร้าน',
  products = [],
  now = new Date(),
}) {
  const numQty = Number(qty);
  const rate = Number(conversionRate) || 1;
  if (!productId || !Number.isFinite(numQty) || numQty <= 0) {
    return { success: false, error: 'กรุณาระบุจำนวนรับเข้าที่ถูกต้อง' };
  }

  const qtyBaseAdded = toBaseUnitQty(numQty, rate);
  const target = products.find((p) => p.id === productId);
  if (!target) {
    return { success: false, error: 'ไม่พบสินค้าในระบบ' };
  }

  const oldStock = Math.max(0, Number(target.stock) || 0);
  const nextStock = Number((oldStock + qtyBaseAdded).toFixed(4));

  // Weighted average cost per base unit
  let nextCostPrice = Number(target.costPrice) || 0;
  if (costPricePerPackOrUnit !== null && costPricePerPackOrUnit !== '' && Number(costPricePerPackOrUnit) > 0) {
    const incomingBaseCostSatang = Math.round(bahtToSatang(costPricePerPackOrUnit) / rate);
    const oldCostSatang = bahtToSatang(target.costPrice);
    if (oldStock > 0 && oldCostSatang > 0) {
      const totalVal = oldStock * oldCostSatang + qtyBaseAdded * incomingBaseCostSatang;
      nextCostPrice = satangToBaht(Math.round(totalVal / (oldStock + qtyBaseAdded)));
    } else {
      nextCostPrice = satangToBaht(incomingBaseCostSatang);
    }
  }

  const nextProducts = products.map((p) => {
    if (p.id !== productId) return p;
    return {
      ...p,
      stock: nextStock,
      costPrice: nextCostPrice,
      sellPrice: newSellPrice && Number(newSellPrice) > 0 ? Number(newSellPrice) : p.sellPrice,
      lots: lotNumber || expiryDate
        ? [
            {
              id: 'lot_' + Date.now(),
              lotNumber: lotNumber || `LOT-${Date.now().toString().slice(-6)}`,
              qty: qtyBaseAdded,
              costPrice: nextCostPrice,
              expiryDate: expiryDate || null,
              supplier: supplier || '',
              receivedAt: now.toISOString(),
            },
            ...(p.lots || []),
          ]
        : p.lots || [],
    };
  });

  const movement = {
    id: 'mov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    productId: target.id,
    productName: target.name,
    type: 'restock',
    qty: qtyBaseAdded,
    unit: target.baseUnit || target.unit || 'ชิ้น',
    unitCostSatang: bahtToSatang(nextCostPrice),
    reason: supplier ? `รับเข้าจาก ${supplier}${lotNumber ? ` (${lotNumber})` : ''}` : 'รับสินค้าเข้าคลัง',
    performedBy,
    timestamp: now.toISOString(),
  };

  return {
    success: true,
    qtyBaseAdded,
    nextStock,
    nextCostPrice,
    nextProducts,
    movement,
  };
}
