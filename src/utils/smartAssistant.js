/**
 * smartAssistant.js
 * PARUAY Smart Assistant — Rule-Based Deterministic Retail Query Engine.
 *
 * STRICT ACCURACY RULES:
 * - Every number is computed directly from real store sales, products, expenses, and movements.
 * - NEVER fabricates sales, profits, or reorder forecasts.
 * - If cost price is missing or sales history is insufficient, states so honestly.
 * - Uses Asia/Bangkok timezone and integer Satang arithmetic.
 */

import {
  bahtToSatang,
  calcLineTotalSatang,
  satangToBaht,
  formatSatang,
  getBangkokDateKey,
  getDateRangeKeys,
  isDateInRange,
} from './money.js';

export const QUICK_ASSISTANT_QUESTIONS = [
  'วันนี้ขายได้เท่าไหร่',
  'วันนี้กำไรเท่าไหร่',
  'เมื่อวานขายดีกว่าวันนี้ไหม',
  'สินค้าอะไรขายดีที่สุด',
  'มีอะไรใกล้หมดบ้าง',
  'พรุ่งนี้ควรซื้ออะไรเพิ่ม',
  'สินค้าอะไรขายแล้วกำไรน้อย',
  'เดือนนี้มีค่าใช้จ่ายเท่าไหร่',
  'มีของอะไรที่ไม่ได้ขายมานานแล้ว',
];

export function computeStoreFinancials({
  salesHistory = [],
  expenses = [],
  products = [],
  preset = 'today',
  customStart = '',
  customEnd = '',
  now = new Date(),
}) {
  const { startKey, endKey } = getDateRangeKeys(preset, customStart, customEnd, now);

  const periodSales = salesHistory.filter(
    (s) => s && s.status !== 'voided' && isDateInRange(s.createdAt, startKey, endKey)
  );
  const completedSales = periodSales.filter((s) => s.status !== 'refunded');
  const refundedSales = salesHistory.filter(
    (s) => s && s.status === 'refunded' && isDateInRange(s.refundedAt || s.createdAt, startKey, endKey)
  );

  let grossSalesSatang = 0;
  let refundSatang = 0;
  let cogsSatang = 0;
  let cashSalesSatang = 0;
  let promptpaySalesSatang = 0;
  let totalItemsSold = 0;
  let hasIncompleteCost = false;

  const productPerf = new Map();

  for (const s of completedSales) {
    const saleTotal = s.totalSatang ?? bahtToSatang(s.total);
    grossSalesSatang += saleTotal;

    if (Array.isArray(s.payments) && s.payments.length > 0) {
      for (const p of s.payments) {
        const amt = p.amountSatang ?? bahtToSatang(p.amount);
        if (p.method === 'cash') cashSalesSatang += amt;
        else if (p.method === 'promptpay' || p.method === 'transfer') promptpaySalesSatang += amt;
      }
    } else if (s.paymentMethod === 'cash') {
      cashSalesSatang += saleTotal;
    } else if (s.paymentMethod === 'promptpay' || s.paymentMethod === 'transfer') {
      promptpaySalesSatang += saleTotal;
    }

    for (const item of s.items || []) {
      const qtyBase = Number(item.qtyBaseDeducted ?? (Number(item.qty || 1) * Number(item.conversionRate || 1)));
      const lineRev = item.subtotalSatang ?? bahtToSatang(item.subtotal);
      const unitCostSnap = item.unitCostSatangSnapshot ?? bahtToSatang(item.costPrice);
      const lineCost = calcLineTotalSatang(unitCostSnap, qtyBase);

      if (unitCostSnap <= 0) hasIncompleteCost = true;
      cogsSatang += lineCost;
      totalItemsSold += item.isWeighted ? 1 : Number(item.qty || 1);

      const key = item.productId || item.name;
      const cur = productPerf.get(key) || {
        id: item.productId,
        name: item.name,
        unit: item.unit || 'ชิ้น',
        qtySold: 0,
        revenueSatang: 0,
        cogsSatang: 0,
        profitSatang: 0,
        hasCost: unitCostSnap > 0,
      };
      cur.qtySold = Number((cur.qtySold + qtyBase).toFixed(4));
      cur.revenueSatang += lineRev;
      cur.cogsSatang += lineCost;
      cur.profitSatang = cur.revenueSatang - cur.cogsSatang;
      cur.hasCost = cur.hasCost && unitCostSnap > 0;
      productPerf.set(key, cur);
    }
  }

  for (const r of refundedSales) {
    refundSatang += r.refundAmountSatang ?? r.totalSatang ?? bahtToSatang(r.total);
  }

  // A refunded bill still contributes its original revenue on the day it was
  // sold. Deduct the refund once, on the day of the refund.
  for (const sale of periodSales) {
    if (sale.status !== 'refunded') continue;
    grossSalesSatang += sale.totalSatang ?? bahtToSatang(sale.total);
    cogsSatang += sale.cogsSatang || 0;
  }
  for (const refund of refundedSales) cogsSatang -= refund.cogsSatang || 0;
  const netSalesSatang = grossSalesSatang - refundSatang;
  const grossProfitSatang = netSalesSatang - cogsSatang;

  const periodExpenses = expenses.filter((e) => {
    const key = e.expenseDate || getBangkokDateKey(e.createdAt);
    return key >= startKey && key <= endKey;
  });
  const operatingExpensesSatang = periodExpenses.reduce(
    (sum, e) => sum + (e.amountSatang ?? bahtToSatang(e.amount)),
    0
  );

  const operatingProfitSatang = grossProfitSatang - operatingExpensesSatang;
  const billCount = completedSales.length;
  const avgBillSatang = billCount > 0 ? Math.round(netSalesSatang / billCount) : 0;

  // Inventory valuation (cost & retail)
  let inventoryCostValueSatang = 0;
  let inventoryRetailValueSatang = 0;
  for (const p of products) {
    if (p.active === false) continue;
    const stock = Math.max(0, Number(p.stock) || 0);
    inventoryCostValueSatang += calcLineTotalSatang(bahtToSatang(p.costPrice), stock);
    inventoryRetailValueSatang += calcLineTotalSatang(bahtToSatang(p.sellPrice), stock);
  }

  const perfList = Array.from(productPerf.values());
  const topByRevenue = [...perfList].sort((a, b) => b.revenueSatang - a.revenueSatang);
  const topByProfit = [...perfList].filter((p) => p.hasCost).sort((a, b) => b.profitSatang - a.profitSatang);

  return {
    startKey,
    endKey,
    billCount,
    totalItemsSold,
    grossSalesSatang,
    refundSatang,
    netSalesSatang,
    cogsSatang,
    grossProfitSatang,
    operatingExpensesSatang,
    operatingProfitSatang,
    avgBillSatang,
    cashSalesSatang,
    promptpaySalesSatang,
    hasIncompleteCost,
    inventoryCostValueSatang,
    inventoryRetailValueSatang,
    topByRevenue,
    topByProfit,
  };
}

/**
 * Smart Reorder Suggestions based on actual sales velocity over last 14 days.
 * Honest when sales history is insufficient.
 */
export function computeSmartReorder({ products = [], salesHistory = [], leadTimeDays = 2, targetCoverDays = 7, now = new Date() }) {
  const activeProducts = products.filter((p) => p.active !== false);
  const { startKey, endKey } = getDateRangeKeys('30d', '', '', now);
  const recentSales = salesHistory.filter(
    (s) => s && s.status === 'completed' && isDateInRange(s.createdAt, startKey, endKey)
  );

  const distinctDays = new Set(recentSales.map((s) => getBangkokDateKey(s.createdAt))).size;

  const soldMap = new Map();
  for (const s of recentSales) {
    for (const item of s.items || []) {
      if (!item.productId) continue;
      const qtyBase = Number(item.qtyBaseDeducted ?? (Number(item.qty || 1) * Number(item.conversionRate || 1)));
      soldMap.set(item.productId, (soldMap.get(item.productId) || 0) + qtyBase);
    }
  }

  const recommendations = [];
  for (const p of activeProducts) {
    const stock = Number(p.stock) || 0;
    const minAlert = Number(p.minStockAlert) || 5;
    const totalSold30d = soldMap.get(p.id) || 0;
    const avgDaily = distinctDays >= 3 ? totalSold30d / Math.max(distinctDays, 1) : null;
    const daysLeft = avgDaily && avgDaily > 0 ? Math.floor(stock / avgDaily) : null;

    const needsReorder =
      stock <= minAlert || (daysLeft !== null && daysLeft <= leadTimeDays + 2);

    if (needsReorder) {
      const suggestedQty = avgDaily
        ? Math.max(Math.ceil(avgDaily * targetCoverDays - stock), Math.ceil(minAlert * 2 - stock), 1)
        : Math.max(Math.ceil(minAlert * 2 - stock), 1);

      recommendations.push({
        productId: p.id,
        name: p.name,
        unit: p.unit || 'ชิ้น',
        currentStock: stock,
        minStockAlert: minAlert,
        avgDailySales: avgDaily !== null ? Number(avgDaily.toFixed(2)) : null,
        daysOfCover: daysLeft,
        suggestedOrderQty: suggestedQty,
        estimatedCostBaht: satangToBaht(Math.round(bahtToSatang(p.costPrice) * suggestedQty)),
      });
    }
  }

  return {
    hasEnoughVelocityData: distinctDays >= 3,
    observedSalesDays: distinctDays,
    recommendations: recommendations.sort((a, b) => a.currentStock - b.currentStock),
  };
}

/**
 * Answer Thai retail questions from real store state.
 */
export function askParuayAssistant(question, { products = [], salesHistory = [], expenses = [], now = new Date() }) {
  const q = String(question || '').trim().toLowerCase();
  if (!q) {
    return {
      answer: 'พิมพ์คำถามที่อยากรู้เกี่ยวกับยอดขาย กำไร สต็อก หรือค่าใช้จ่ายของร้านได้เลยครับ',
      metrics: [],
    };
  }

  const today = computeStoreFinancials({ salesHistory, expenses, products, preset: 'today', now });
  const yesterday = computeStoreFinancials({ salesHistory, expenses, products, preset: 'yesterday', now });
  const month = computeStoreFinancials({ salesHistory, expenses, products, preset: 'this_month', now });

  // 1. เมื่อวานเทียบวันนี้
  if (q.includes('เมื่อวาน') || q.includes('เทียบ')) {
    const diff = today.netSalesSatang - yesterday.netSalesSatang;
    const compareText =
      yesterday.billCount === 0 && today.billCount === 0
        ? 'ยังไม่มีรายการขายทั้งวันนี้และเมื่อวาน'
        : diff > 0
        ? `วันนี้ขายดีกว่าเมื่อวาน +${formatSatang(diff)} บาท`
        : diff < 0
        ? `วันนี้ยังน้อยกว่าเมื่อวาน ${formatSatang(Math.abs(diff))} บาท`
        : 'วันนี้มียอดขายเท่ากับเมื่อวานพอดี';
    return {
      answer: `${compareText}\n• วันนี้: ${formatSatang(today.netSalesSatang)} บาท (${today.billCount} บิล)\n• เมื่อวาน: ${formatSatang(yesterday.netSalesSatang)} บาท (${yesterday.billCount} บิล)`,
      metrics: [
        { label: 'ยอดขายวันนี้', value: `${formatSatang(today.netSalesSatang)} บาท` },
        { label: 'ยอดขายเมื่อวาน', value: `${formatSatang(yesterday.netSalesSatang)} บาท` },
      ],
    };
  }

  // 2. กำไรน้อย / Margin ต่ำ
  if (q.includes('กำไรน้อย') || q.includes('กำไรต่ำ') || q.includes('มาร์จิ้น')) {
    const withCost = products
      .filter((p) => p.active !== false && Number(p.costPrice) > 0 && Number(p.sellPrice) > 0)
      .map((p) => {
        const marginPct = ((Number(p.sellPrice) - Number(p.costPrice)) / Number(p.sellPrice)) * 100;
        return { name: p.name, sellPrice: Number(p.sellPrice), costPrice: Number(p.costPrice), marginPct };
      })
      .sort((a, b) => a.marginPct - b.marginPct)
      .slice(0, 5);

    if (withCost.length === 0) {
      return {
        answer: 'ยังคำนวณไม่ได้เพราะยังไม่มีสินค้าที่กรอกราคาทุนครบ กรุณาใส่ราคาทุนในเมนูสินค้าเพื่อวิเคราะห์กำไรต่อชิ้น',
        metrics: [],
      };
    }
    const lines = withCost.map(
      (p, i) => `${i + 1}. ${p.name} — ขาย ${p.sellPrice.toFixed(2)} ฿ / ทุน ${p.costPrice.toFixed(2)} ฿ (กำไร ${p.marginPct.toFixed(1)}%)`
    );
    return {
      answer: `สินค้าที่อัตรากำไรต่อชิ้นน้อยที่สุดในร้าน:\n${lines.join('\n')}`,
      metrics: [{ label: 'สินค้าที่มีข้อมูลทุน', value: `${withCost.length} รายการ` }],
    };
  }

  // 3. กำไรวันนี้
  if (q.includes('กำไร')) {
    if (today.billCount === 0) {
      return { answer: 'ยังไม่มีรายการขายวันนี้ จึงยังไม่มีกำไรที่คำนวณได้', metrics: [] };
    }
    const warn = today.hasIncompleteCost
      ? '\nหมายเหตุ: มีบางรายการที่ยังไม่ได้ใส่ราคาทุน กำไรขั้นต้นอาจยังคำนวณไม่ครบ'
      : '';
    return {
      answer: `สรุปกำไรวันนี้ (${today.startKey}):\n• ยอดขายสุทธิ: ${formatSatang(today.netSalesSatang)} บาท\n• ต้นทุนสินค้าที่ขาย: ${formatSatang(today.cogsSatang)} บาท\n• กำไรขั้นต้น: ${formatSatang(today.grossProfitSatang)} บาท\n• ค่าใช้จ่ายวันนี้: ${formatSatang(today.operatingExpensesSatang)} บาท\n• กำไรจากการดำเนินงานโดยประมาณ: ${formatSatang(today.operatingProfitSatang)} บาท${warn}`,
      metrics: [
        { label: 'กำไรขั้นต้นวันนี้', value: `${formatSatang(today.grossProfitSatang)} บาท` },
        { label: 'กำไรดำเนินงานประมาณ', value: `${formatSatang(today.operatingProfitSatang)} บาท` },
      ],
    };
  }

  // 4. ขายดีที่สุด
  if (q.includes('ขายดี') || q.includes('ยอดนิยม') || q.includes('อันดับ')) {
    const top = month.topByRevenue.slice(0, 5);
    if (top.length === 0) {
      return { answer: 'เดือนนี้ยังไม่มีข้อมูลการขายเพียงพอสำหรับจัดอันดับสินค้าขายดี', metrics: [] };
    }
    const lines = top.map(
      (p, i) => `${i + 1}. ${p.name} — ขายออก ${p.qtySold} ${p.unit} (${formatSatang(p.revenueSatang)} บาท)`
    );
    return {
      answer: `สินค้าขายดีที่สุดเดือนนี้:\n${lines.join('\n')}`,
      metrics: [{ label: 'อันดับ 1 เดือนนี้', value: top[0].name }],
    };
  }

  // 5. สินค้าใกล้หมด / หมดสต็อก
  if (q.includes('ใกล้หมด') || q.includes('หมดสต็อก') || q.includes('สต็อกต่ำ')) {
    const low = products.filter((p) => p.active !== false && Number(p.stock) <= Number(p.minStockAlert || 5));
    if (low.length === 0) {
      return { answer: 'ตอนนี้ยังไม่มีสินค้าที่ต่ำกว่าจุดเตือนสต็อกครับ', metrics: [] };
    }
    const lines = low.slice(0, 8).map(
      (p) => `• ${p.name}: เหลือ ${p.stock} ${p.unit} (จุดเตือน ${p.minStockAlert || 5})`
    );
    return {
      answer: `พบสินค้าใกล้หมดหรือหมดสต็อก ${low.length} รายการ:\n${lines.join('\n')}`,
      metrics: [{ label: 'ต้องเติมสต็อก', value: `${low.length} รายการ` }],
    };
  }

  // 6. พรุ่งนี้ควรซื้ออะไรเพิ่ม (Smart Reorder)
  if (q.includes('ซื้ออะไร') || q.includes('สั่งของ') || q.includes('เติมของ')) {
    const reorder = computeSmartReorder({ products, salesHistory, now });
    if (reorder.recommendations.length === 0) {
      return { answer: 'สต็อกสินค้าทุกรายการยังอยู่ในระดับเพียงพอ ยังไม่มีรายการที่ต้องสั่งเพิ่มด่วน', metrics: [] };
    }
    const caveat = reorder.hasEnoughVelocityData
      ? `อ้างอิงยอดขายเฉลี่ยจากข้อมูลจริง ${reorder.observedSalesDays} วัน:`
      : 'ข้อมูลประวัติการขายยังไม่ถึง 3 วัน จึงแนะนำจากจุดเตือนสต็อกขั้นต่ำแทนการพยากรณ์:';
    const lines = reorder.recommendations.slice(0, 8).map(
      (r) =>
        `• ${r.name} (เหลือ ${r.currentStock} ${r.unit}) -> แนะนำสั่งเพิ่ม ${r.suggestedOrderQty} ${r.unit}${
          r.daysOfCover !== null ? ` (พอขายอีก ~${r.daysOfCover} วัน)` : ''
        }`
    );
    return {
      answer: `${caveat}\n${lines.join('\n')}`,
      metrics: [{ label: 'รายการแนะนำสั่งซื้อ', value: `${reorder.recommendations.length} รายการ` }],
    };
  }

  // 7. ค่าใช้จ่ายเดือนนี้
  if (q.includes('ค่าใช้จ่าย') || q.includes('รายจ่าย')) {
    return {
      answer: `ค่าใช้จ่ายดำเนินงานเดือนนี้ (ไม่รวมต้นทุนซื้อสต็อกสินค้า):\n• รวมทั้งหมด: ${formatSatang(month.operatingExpensesSatang)} บาท\n• เทียบกับกำไรขั้นต้นเดือนนี้: ${formatSatang(month.grossProfitSatang)} บาท`,
      metrics: [{ label: 'ค่าใช้จ่ายเดือนนี้', value: `${formatSatang(month.operatingExpensesSatang)} บาท` }],
    };
  }

  // 8. สินค้าค้างสต็อก / ไม่ได้ขายนาน
  if (q.includes('ไม่ได้ขาย') || q.includes('ค้างสต็อก') || q.includes('ขายช้า')) {
    const { startKey, endKey } = getDateRangeKeys('30d', '', '', now);
    const soldIds = new Set();
    salesHistory
      .filter((s) => s.status === 'completed' && isDateInRange(s.createdAt, startKey, endKey))
      .forEach((s) => (s.items || []).forEach((it) => it.productId && soldIds.add(it.productId)));

    const deadStock = products.filter(
      (p) => p.active !== false && Number(p.stock) > 0 && !soldIds.has(p.id)
    );
    if (deadStock.length === 0) {
      return { answer: 'สินค้าที่มีสต็อกทั้งหมดมียอดเคลื่อนไหวภายใน 30 วันที่ผ่านมา', metrics: [] };
    }
    const lines = deadStock.slice(0, 8).map((p) => `• ${p.name} (คงเหลือ ${p.stock} ${p.unit})`);
    return {
      answer: `พบสินค้าที่มีสต็อกแต่ยังไม่มีการขายในช่วง 30 วันที่ผ่านมา ${deadStock.length} รายการ:\n${lines.join('\n')}`,
      metrics: [{ label: 'สินค้าไม่เคลื่อนไหว 30 วัน', value: `${deadStock.length} รายการ` }],
    };
  }

  // Default: ยอดขายวันนี้
  if (today.billCount === 0) {
    return {
      answer: 'ยังไม่มีรายการขายวันนี้ ลองเปิดหน้าขายสินค้า (POS) เพื่อเริ่มบันทึกบิลแรกของวัน',
      metrics: [{ label: 'ยอดขายวันนี้', value: '0.00 บาท' }],
    };
  }

  return {
    answer: `สรุปยอดขายวันนี้ (${today.startKey}):\n• ยอดขายสุทธิ: ${formatSatang(today.netSalesSatang)} บาท (${today.billCount} บิล)\n• เงินสด: ${formatSatang(today.cashSalesSatang)} บาท | พร้อมเพย์/โอน: ${formatSatang(today.promptpaySalesSatang)} บาท\n• เฉลี่ยต่อบิล: ${formatSatang(today.avgBillSatang)} บาท`,
    metrics: [
      { label: 'ยอดขายวันนี้', value: `${formatSatang(today.netSalesSatang)} บาท` },
      { label: 'จำนวนบิล', value: `${today.billCount} บิล` },
    ],
  };
}
