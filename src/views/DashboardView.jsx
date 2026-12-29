import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  AlertTriangle,
  PackageX,
  ShoppingCart,
  PlusCircle,
  FileText,
  Copy,
  Check,
  ArrowRight,
  Layers,
  Banknote,
  QrCode,
  Wallet,
  MessageSquareText,
  Receipt,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ProductThumbnail } from '../components/ProductThumbnail';
import { playClickSound } from '../utils/sound';
import { computeStoreFinancials } from '../utils/smartAssistant';
import { formatSatang, getBangkokDateKey, getBangkokHour, bahtToSatang, satangToBaht } from '../utils/money';

const THAI_SHORT_DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

export function DashboardView({ onNavigate }) {
  const { products, salesHistory, expenses, activeShift } = useStore();
  const [copiedPo, setCopiedPo] = useState(false);

  const todayStats = computeStoreFinancials({
    salesHistory,
    expenses,
    products,
    preset: 'today',
  });
  const monthStats = computeStoreFinancials({
    salesHistory,
    expenses,
    products,
    preset: 'this_month',
  });

  // Build real 7-day sales series in Asia/Bangkok (strictly from real salesHistory)
  const weeklySeries = useMemo(() => {
    const todayKey = getBangkokDateKey();
    const [y, m, d] = todayKey.split('-').map(Number);
    const anchor = new Date(Date.UTC(y, m - 1, d));
    const buckets = [];

    for (let offset = -6; offset <= 0; offset++) {
      const dt = new Date(anchor.getTime() + offset * 86400000);
      const key = dt.toISOString().slice(0, 10);
      const dayLabel = THAI_SHORT_DAYS[dt.getUTCDay()];
      let cashSatang = 0;
      let qrSatang = 0;

      for (const s of salesHistory) {
        if (!s || s.status !== 'completed') continue;
        if (getBangkokDateKey(s.createdAt) !== key) continue;
        const amt = s.totalSatang ?? bahtToSatang(s.total);
        if (s.paymentMethod === 'cash') cashSatang += amt;
        else qrSatang += amt;
      }

      buckets.push({
        key,
        label: dayLabel,
        dateShort: `${dt.getUTCDate()}/${dt.getUTCMonth() + 1}`,
        cash: satangToBaht(cashSatang),
        qr: satangToBaht(qrSatang),
        total: satangToBaht(cashSatang + qrSatang),
      });
    }
    return buckets;
  }, [salesHistory]);

  const maxDaily = Math.max(...weeklySeries.map((b) => Math.max(b.cash, b.qr, b.total)), 100);
  const hasAnyWeeklySales = weeklySeries.some((b) => b.total > 0);

  // Payment mix for real donut visualization
  const totalPaySatang = monthStats.cashSalesSatang + monthStats.promptpaySalesSatang;
  const cashPct = totalPaySatang > 0 ? Math.round((monthStats.cashSalesSatang / totalPaySatang) * 100) : 0;
  const qrPct = totalPaySatang > 0 ? 100 - cashPct : 0;
  const ringCircumference = 2 * Math.PI * 52;
  const cashArc = (cashPct / 100) * ringCircumference;

  // Peak hour
  const hourCounts = {};
  salesHistory
    .filter((s) => s.status === 'completed')
    .forEach((s) => {
      const h = getBangkokHour(s.createdAt);
      hourCounts[h] = (hourCounts[h] || 0) + 1;
    });
  const peakHourEntry = Object.entries(hourCounts).sort((a, b) => b[1] - a[1])[0];
  const peakHourLabel = peakHourEntry
    ? `${String(peakHourEntry[0]).padStart(2, '0')}:00–${String((Number(peakHourEntry[0]) + 1) % 24).padStart(2, '0')}:00 น.`
    : 'ยังไม่มีข้อมูล';

  const outOfStockProducts = products.filter((p) => p.active !== false && Number(p.stock) <= 0);
  const lowStockProducts = products.filter(
    (p) => p.active !== false && Number(p.stock) > 0 && Number(p.stock) <= Number(p.minStockAlert || 5)
  );
  const alertCount = outOfStockProducts.length + lowStockProducts.length;
  const recentSales = salesHistory.slice(0, 5);

  const handleCopyPoList = () => {
    playClickSound();
    const needed = [...outOfStockProducts, ...lowStockProducts];
    if (needed.length === 0) return;

    let poText = `รายการสั่งซื้อของเข้าร้าน (${todayStats.startKey})\n`;
    poText += `------------------------------------\n`;
    needed.forEach((item, index) => {
      const status = item.stock <= 0 ? 'หมดสต็อก' : `เหลือ ${item.stock} ${item.unit}`;
      poText += `${index + 1}. ${item.name} (${status}) [รหัส: ${item.barcode || '-'}]\n`;
    });
    poText += `------------------------------------\nรวม ${needed.length} รายการ`;

    navigator.clipboard?.writeText(poText);
    setCopiedPo(true);
    setTimeout(() => setCopiedPo(false), 2000);
  };

  return (
    <div className="dashboard-layout">
      {/* Header Row */}
      <div className="dashboard-hero">
        <div className="hero-text">
          <h2>ภาพรวมร้านวันนี้</h2>
          <p className="hero-subtitle">
            {activeShift
              ? `กะเปิดอยู่โดย ${activeShift.cashierName} · เงินตั้งต้น ${Number(activeShift.startCash || 0).toLocaleString('th-TH')} บาท`
              : 'ยังไม่ได้เปิดกะการขาย'}
            {' · '}ช่วงเวลาขายดีที่สุด: {peakHourLabel}
          </p>
        </div>
        <div className="hero-actions">
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('assistant')}>
            <MessageSquareText size={17} />
            <span>ถามผู้ช่วยพารวย</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('pos')}>
            <ShoppingCart size={17} />
            <span>ไปหน้าขาย</span>
          </button>
        </div>
      </div>

      {todayStats.hasIncompleteCost && todayStats.billCount > 0 && (
        <div className="inline-alert inline-alert-warning mb-4">
          <AlertTriangle size={18} />
          <span>มีสินค้าบางรายการยังไม่ได้กรอกราคาทุน ตัวเลขกำไรขั้นต้นอาจยังคำนวณไม่ครบ</span>
        </div>
      )}

      {/* 4-Column KPI Row */}
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-icon-wrap">
            <TrendingUp size={20} />
          </div>
          <div className="metric-info">
            <span className="metric-label">ยอดขายสุทธิวันนี้</span>
            <strong className="metric-number tabular-nums">
              {formatSatang(todayStats.netSalesSatang)} <small>บาท</small>
            </strong>
            <span className="metric-meta">
              {todayStats.billCount === 0
                ? 'ยังไม่มีรายการขายวันนี้'
                : `${todayStats.billCount} บิล · เฉลี่ย ${formatSatang(todayStats.avgBillSatang)} ฿/บิล`}
            </span>
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-icon-wrap tone-green">
            <Wallet size={20} />
          </div>
          <div className="metric-info">
            <span className="metric-label">กำไรขั้นต้นวันนี้</span>
            <strong className="metric-number tabular-nums text-success">
              {formatSatang(todayStats.grossProfitSatang)} <small>บาท</small>
            </strong>
            <span className="metric-meta">
              ต้นทุนขาย {formatSatang(todayStats.cogsSatang)} ฿ · คืนสินค้า {formatSatang(todayStats.refundSatang)} ฿
            </span>
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-icon-wrap tone-slate">
            <Banknote size={20} />
          </div>
          <div className="metric-info">
            <span className="metric-label">ยอดขายเดือนนี้</span>
            <strong className="metric-number tabular-nums">
              {formatSatang(monthStats.netSalesSatang)} <small>บาท</small>
            </strong>
            <span className="metric-meta">
              ค่าใช้จ่าย {formatSatang(monthStats.operatingExpensesSatang)} ฿ · กำไรประมาณ {formatSatang(monthStats.operatingProfitSatang)} ฿
            </span>
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-icon-wrap tone-amber">
            <AlertTriangle size={20} />
          </div>
          <div className="metric-info">
            <span className="metric-label">ของใกล้หมด / หมดสต็อก</span>
            <strong className={`metric-number tabular-nums ${alertCount > 0 ? 'text-danger' : 'text-success'}`}>
              {alertCount} <small>รายการ</small>
            </strong>
            <span className="metric-meta">
              มูลค่าสต็อกราคาทุน {formatSatang(todayStats.inventoryCostValueSatang)} ฿
            </span>
          </div>
        </div>
      </div>

      {/* Charts & Payment Mix Row (Real Store Data Only) */}
      <div className="dashboard-charts-grid">
        {/* 7-Day Sales Activity Bar Chart */}
        <div className="dashboard-panel">
          <div className="panel-header">
            <h3>ยอดขาย 7 วันล่าสุด</h3>
            <div className="chart-legend">
              <span><i className="legend-dot red" />เงินสด</span>
              <span><i className="legend-dot slate" />พร้อมเพย์ / โอน</span>
            </div>
          </div>
          <div className="panel-body">
            {!hasAnyWeeklySales ? (
              <div className="empty-alert-message">
                <Receipt size={30} className="text-muted" />
                <p>ยังไม่มีรายการขายในช่วง 7 วันที่ผ่านมา</p>
                <span className="text-xs text-muted">เมื่อเริ่มบันทึกการขาย กราฟยอดขายรายวันจะแสดงจากข้อมูลจริงทันที</span>
              </div>
            ) : (
              <div className="chart-svg-wrap">
                <svg viewBox="0 0 560 200" width="100%" height="200" role="img" aria-label="กราฟยอดขาย 7 วันล่าสุด">
                  {/* Horizontal gridlines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                    const y = 165 - ratio * 135;
                    const val = Math.round(maxDaily * ratio);
                    return (
                      <g key={idx}>
                        <line x1="48" y1={y} x2="545" y2={y} stroke="#EEF0F4" strokeWidth="1" />
                        <text x="42" y={y + 4} textAnchor="end" fontSize="10" fill="#717784">
                          {val.toLocaleString('th-TH')}
                        </text>
                      </g>
                    );
                  })}

                  {/* Daily paired bars */}
                  {weeklySeries.map((day, idx) => {
                    const groupX = 72 + idx * 68;
                    const cashH = Math.max(day.cash > 0 ? 4 : 0, (day.cash / maxDaily) * 135);
                    const qrH = Math.max(day.qr > 0 ? 4 : 0, (day.qr / maxDaily) * 135);
                    return (
                      <g key={day.key}>
                        <rect
                          x={groupX}
                          y={165 - cashH}
                          width="16"
                          height={cashH}
                          rx="4"
                          fill="#C62828"
                        />
                        <rect
                          x={groupX + 20}
                          y={165 - qrH}
                          width="16"
                          height={qrH}
                          rx="4"
                          fill="#94A3B8"
                        />
                        <text x={groupX + 18} y="182" textAnchor="middle" fontSize="11" fontWeight="600" fill="#5F6672">
                          {day.label}
                        </text>
                        <text x={groupX + 18} y="195" textAnchor="middle" fontSize="9.5" fill="#94A3B8">
                          {day.dateShort}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>
        </div>

        {/* Payment Mix Donut + Recent Bills */}
        <div className="dashboard-panel">
          <div className="panel-header">
            <h3>สัดส่วนรับเงินเดือนนี้</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('reports')}>
              <span>ดูรายงานเต็ม</span>
              <ArrowRight size={14} />
            </button>
          </div>
          <div className="panel-body">
            <div className="donut-summary-wrap">
              <svg width="136" height="136" viewBox="0 0 136 136" role="img" aria-label="สัดส่วนวิธีชำระเงิน">
                <circle cx="68" cy="68" r="52" fill="none" stroke="#E6E8EC" strokeWidth="16" />
                {totalPaySatang > 0 && (
                  <>
                    <circle
                      cx="68"
                      cy="68"
                      r="52"
                      fill="none"
                      stroke="#94A3B8"
                      strokeWidth="16"
                      strokeDasharray={`${ringCircumference} ${ringCircumference}`}
                      transform="rotate(-90 68 68)"
                    />
                    <circle
                      cx="68"
                      cy="68"
                      r="52"
                      fill="none"
                      stroke="#C62828"
                      strokeWidth="16"
                      strokeDasharray={`${cashArc} ${ringCircumference}`}
                      strokeLinecap="round"
                      transform="rotate(-90 68 68)"
                    />
                  </>
                )}
                <text x="68" y="64" textAnchor="middle" fontSize="11" fill="#717784">บิลเดือนนี้</text>
                <text x="68" y="83" textAnchor="middle" fontSize="18" fontWeight="700" fill="#171717">
                  {monthStats.billCount}
                </text>
              </svg>

              <div className="donut-legend-list">
                <div className="donut-legend-row">
                  <span className="flex items-center gap-2">
                    <Banknote size={15} className="text-primary" />
                    <span>เงินสด ({cashPct}%)</span>
                  </span>
                  <strong className="tabular-nums">{formatSatang(monthStats.cashSalesSatang)} ฿</strong>
                </div>
                <div className="donut-legend-row">
                  <span className="flex items-center gap-2">
                    <QrCode size={15} className="text-muted" />
                    <span>พร้อมเพย์ / โอน ({qrPct}%)</span>
                  </span>
                  <strong className="tabular-nums">{formatSatang(monthStats.promptpaySalesSatang)} ฿</strong>
                </div>
                <div className="donut-legend-row border-t pt-2">
                  <span className="text-muted">รับเงินสดวันนี้</span>
                  <strong className="tabular-nums text-success">{formatSatang(todayStats.cashSalesSatang)} ฿</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Low Stock & Top Performers / Recent Bills */}
      <div className="dashboard-sections-grid">
        {/* Low Stock Alert Panel */}
        <div className="dashboard-panel">
          <div className="panel-header">
            <div className="flex items-center gap-2">
              <PackageX className="text-danger" size={19} />
              <h3>ของอะไรใกล้หมด</h3>
            </div>
            {alertCount > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyPoList}>
                {copiedPo ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                <span>{copiedPo ? 'คัดลอกแล้ว' : 'คัดลอกรายการสั่งของ'}</span>
              </button>
            )}
          </div>

          <div className="panel-body">
            {alertCount === 0 ? (
              <div className="empty-alert-message">
                <Check size={28} className="text-success" />
                <p>สต็อกสินค้าทุกรายการยังเพียงพอ</p>
              </div>
            ) : (
              <div className="alert-items-list">
                {[...outOfStockProducts, ...lowStockProducts].slice(0, 6).map((p) => (
                  <div key={p.id} className="alert-item-card">
                    <div className="alert-item-title flex items-center gap-3">
                      <ProductThumbnail product={p} size={38} />
                      <div className="min-w-0">
                        <strong className="block truncate">{p.name}</strong>
                        <span className="block text-muted text-xs font-mono">{p.barcode || '-'}</span>
                      </div>
                    </div>
                    <div className="alert-item-badge">
                      <span className={`status-pill ${p.stock <= 0 ? 'status-out' : 'status-low'}`}>
                        {p.stock <= 0
                          ? `หมด (0 ${p.unit})`
                          : `เหลือ ${p.isWeighted ? Number(p.stock).toFixed(4).replace(/0$/, '') : p.stock} ${p.unit}`}
                      </span>
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate('restock')}>
                        รับเข้า
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Best Sellers OR Recent Sales */}
        <div className="dashboard-panel">
          <div className="panel-header">
            <div className="flex items-center gap-2">
              <TrendingUp className="text-primary" size={19} />
              <h3>{monthStats.topByRevenue.length > 0 ? 'สินค้าขายดีเดือนนี้' : 'รายการขายล่าสุด'}</h3>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('reports')}>
              <span>ดูทั้งหมด</span>
              <ArrowRight size={14} />
            </button>
          </div>
          <div className="panel-body">
            {monthStats.topByRevenue.length > 0 ? (
              <div className="top-products-list">
                {monthStats.topByRevenue.slice(0, 5).map((p, idx) => (
                  <div key={idx} className="top-prod-row">
                    <div className="top-rank-badge">{idx + 1}</div>
                    <div className="flex-1 min-w-0">
                      <strong className="block truncate">{p.name}</strong>
                      <span className="block text-xs text-muted">
                        ขายออก {p.qtySold} {p.unit} · กำไร {p.hasCost ? `${formatSatang(p.profitSatang)} ฿` : 'ยังไม่กรอกทุน'}
                      </span>
                    </div>
                    <strong className="tabular-nums text-primary whitespace-nowrap">
                      {formatSatang(p.revenueSatang)} ฿
                    </strong>
                  </div>
                ))}
              </div>
            ) : recentSales.length > 0 ? (
              <div className="top-products-list">
                {recentSales.map((s) => (
                  <div key={s.id} className="top-prod-row">
                    <div className="min-w-0 flex-1">
                      <strong className="block font-mono">{s.billNumber}</strong>
                      <span className="block text-xs text-muted">
                        {new Date(s.createdAt).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })}
                      </span>
                    </div>
                    <strong className="tabular-nums text-primary">{Number(s.total).toFixed(2)} ฿</strong>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-alert-message">
                <ShoppingCart size={28} className="text-muted" />
                <p>ยังไม่มีรายการขายวันนี้</p>
                <button type="button" className="btn btn-secondary btn-sm mt-1" onClick={() => onNavigate('pos')}>
                  เปิดหน้าขายสินค้า
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Action Shortcuts */}
      <div className="dashboard-shortcuts-grid">
        <button type="button" className="shortcut-card" onClick={() => onNavigate('pos')}>
          <ShoppingCart size={20} className="text-primary" />
          <span className="shortcut-title">หน้าขายสินค้า</span>
          <span className="shortcut-desc">คิดเงินและสแกนบาร์โค้ด</span>
        </button>
        <button type="button" className="shortcut-card" onClick={() => onNavigate('restock')}>
          <PlusCircle size={20} className="text-success" />
          <span className="shortcut-title">รับของเข้า</span>
          <span className="shortcut-desc">เติมสต็อกและคำนวณต้นทุน</span>
        </button>
        <button type="button" className="shortcut-card" onClick={() => onNavigate('stockAudit')}>
          <Layers size={20} className="text-warning" />
          <span className="shortcut-title">ตรวจนับสินค้า</span>
          <span className="shortcut-desc">นับของจริงและบันทึกส่วนต่าง</span>
        </button>
        <button type="button" className="shortcut-card" onClick={() => onNavigate('reports')}>
          <FileText size={20} className="text-primary" />
          <span className="shortcut-title">ดูกำไรและปิดกะ</span>
          <span className="shortcut-desc">สรุปการเงินและนับเงินลิ้นชัก</span>
        </button>
      </div>
    </div>
  );
}
