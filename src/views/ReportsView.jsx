import React, { useState } from 'react';
import {
  TrendingUp,
  Download,
  Printer,
  Lock,
  Unlock,
  CheckCircle2,
  Banknote,
  QrCode,
  RotateCcw,
  Plus,
  Trash2,
  AlertTriangle,
  Wallet,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ReceiptModal } from '../components/ReceiptModal';
import { playClickSound, playCashRegisterChime } from '../utils/sound';
import { computeStoreFinancials } from '../utils/smartAssistant';
import { formatSatang, bahtToSatang, satangToBaht, getBangkokDateKey } from '../utils/money';

const PERIOD_OPTIONS = [
  { id: 'today', label: 'วันนี้' },
  { id: 'yesterday', label: 'เมื่อวาน' },
  { id: '7d', label: '7 วัน' },
  { id: '30d', label: '30 วัน' },
  { id: 'this_month', label: 'เดือนนี้' },
  { id: 'this_year', label: 'ปีนี้' },
  { id: 'custom', label: 'เลือกวันที่เอง' },
];

const EXPENSE_CATEGORIES = [
  { id: 'rent', label: 'ค่าเช่าร้าน' },
  { id: 'utilities', label: 'ค่าน้ำ ค่าไฟ อินเทอร์เน็ต' },
  { id: 'wages', label: 'ค่าแรงพนักงาน' },
  { id: 'packaging', label: 'ถุงและบรรจุภัณฑ์' },
  { id: 'transport', label: 'ค่าขนส่ง / ค่าน้ำมัน' },
  { id: 'other', label: 'ค่าใช้จ่ายดำเนินงานอื่น' },
];

export function ReportsView() {
  const {
    products,
    salesHistory,
    expenses,
    activeShift,
    shiftHistory,
    openNewShift,
    recordShiftCashOut,
    closeShift,
    refundOrVoidSale,
    addExpense,
    deleteExpense,
  } = useStore();

  const [period, setPeriod] = useState('today');
  const [customStart, setCustomStart] = useState(() => getBangkokDateKey());
  const [customEnd, setCustomEnd] = useState(() => getBangkokDateKey());
  const [selectedReceiptSale, setSelectedReceiptSale] = useState(null);

  // Shift forms
  const [actualCashInput, setActualCashInput] = useState('');
  const [shiftNote, setShiftNote] = useState('');
  const [closedShiftResult, setClosedShiftResult] = useState(null);
  const [newShiftStartCash, setNewShiftStartCash] = useState('1000');
  const [newShiftCashierName, setNewShiftCashierName] = useState('เจ้าของร้าน');
  const [cashOutInput, setCashOutInput] = useState('');
  const [cashOutNote, setCashOutNote] = useState('');

  // Operating expense form
  const [expCategory, setExpCategory] = useState('utilities');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');

  // Refund modal state
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundMode, setRefundMode] = useState('refunded');
  const [refundReason, setRefundReason] = useState('');
  const [restockOnRefund, setRestockOnRefund] = useState(true);
  const [feedback, setFeedback] = useState('');

  const fin = computeStoreFinancials({
    salesHistory,
    expenses,
    products,
    preset: period,
    customStart,
    customEnd,
  });

  const filteredSales = salesHistory.filter((s) => {
    const k = getBangkokDateKey(s.createdAt);
    return k >= fin.startKey && k <= fin.endKey;
  });

  const handleExportCSV = () => {
    playClickSound();
    if (filteredSales.length === 0) return;

    let csv = '\uFEFFเลขที่บิล,วันที่เวลา,แคชเชียร์,สถานะ,ยอดรวม(บาท),ต้นทุนขาย(บาท),กำไรขั้นต้น(บาท),วิธีชำระ\n';
    filteredSales.forEach((s) => {
      const dt = new Date(s.createdAt).toLocaleString('th-TH');
      const method = s.paymentMethod === 'cash' ? 'เงินสด' : s.paymentMethod === 'split' ? 'หลายช่องทาง' : 'พร้อมเพย์';
      const cogs = satangToBaht(s.cogsSatang || 0);
      const profit = satangToBaht((s.totalSatang ?? bahtToSatang(s.total)) - (s.cogsSatang || 0));
      csv += `"${s.billNumber}","${dt}","${s.cashierName}","${s.status}","${Number(s.total).toFixed(2)}","${cogs.toFixed(2)}","${profit.toFixed(2)}","${method}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `paruay_report_${fin.startKey}_${fin.endKey}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleAddExpense = (e) => {
    e.preventDefault();
    const res = addExpense({
      category: expCategory,
      description: expDesc,
      amount: expAmount,
      expenseDate: getBangkokDateKey(),
    });
    if (res) {
      setExpDesc('');
      setExpAmount('');
      setFeedback('บันทึกค่าใช้จ่ายแล้ว');
      setTimeout(() => setFeedback(''), 3000);
    }
  };

  const handleConfirmRefund = (e) => {
    e.preventDefault();
    if (!refundTarget) return;
    const res = refundOrVoidSale({
      saleId: refundTarget.id,
      mode: refundMode,
      reason: refundReason,
      restockItems: restockOnRefund,
    });
    if (!res.success) {
      setFeedback(res.error);
      return;
    }
    setRefundTarget(null);
    setRefundReason('');
    setFeedback(refundMode === 'voided' ? 'ยกเลิกบิลและบันทึกเหตุผลแล้ว' : 'บันทึกการคืนสินค้าแล้ว');
    setTimeout(() => setFeedback(''), 3500);
  };

  const handleCloseShift = (e) => {
    e.preventDefault();
    if (!activeShift) return;
    const result = closeShift({ actualCash: parseFloat(actualCashInput) || 0, note: shiftNote });
    playCashRegisterChime();
    setClosedShiftResult(result);
    setActualCashInput('');
    setShiftNote('');
  };

  const handleOpenShift = (e) => {
    e.preventDefault();
    openNewShift(newShiftStartCash, newShiftCashierName);
    setClosedShiftResult(null);
  };

  const expectedCashSatang = activeShift
    ? (activeShift.startCashSatang ?? bahtToSatang(activeShift.startCash)) +
      (activeShift.cashSalesSatang ?? bahtToSatang(activeShift.cashSales)) -
      (activeShift.cashOutSatang ?? 0)
    : 0;
  const countedDiffSatang = actualCashInput
    ? bahtToSatang(actualCashInput) - expectedCashSatang
    : 0;

  return (
    <div className="reports-layout">
      <div className="section-header">
        <div>
          <h2>รายงานการเงิน กำไร และปิดกะ</h2>
          <p className="section-subtitle">
            สรุปยอดขายตามเวลาไทย (Asia/Bangkok) ใช้หน่วยสตางค์แม่นยำ และเก็บต้นทุน ณ เวลาขายไม่เปลี่ยนย้อนหลัง
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
            <Printer size={16} />
            <span>พิมพ์ / PDF</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleExportCSV}
            disabled={filteredSales.length === 0}
          >
            <Download size={16} />
            <span>ส่งออก CSV / Excel</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="inline-alert inline-alert-success mb-4">
          <CheckCircle2 size={18} />
          <span>{feedback}</span>
        </div>
      )}

      {/* Period Filter Bar */}
      <div className="filter-controls-bar mb-4">
        <div className="flex flex-wrap gap-1 flex-1">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`btn btn-sm ${period === opt.id ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setPeriod(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {period === 'custom' && (
          <div className="flex items-center gap-2">
            <input type="date" className="form-control form-control-sm" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
            <span>ถึง</span>
            <input type="date" className="form-control form-control-sm" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
          </div>
        )}
      </div>

      {fin.hasIncompleteCost && fin.billCount > 0 && (
        <div className="inline-alert inline-alert-warning mb-4">
          <AlertTriangle size={18} />
          <span>มีสินค้าบางรายการไม่มีราคาทุน ตัวเลขกำไรขั้นต้นและกำไรดำเนินงานยังคำนวณไม่ครบ</span>
        </div>
      )}

      {/* Financial KPI Grid */}
      <div className="metrics-grid mb-6">
        <div className="metric-card">
          <div className="metric-icon-wrap"><TrendingUp size={20} /></div>
          <div className="metric-info">
            <span className="metric-label">ยอดขายสุทธิ ({fin.startKey === fin.endKey ? fin.startKey : `${fin.startKey} - ${fin.endKey}`})</span>
            <h3 className="metric-number tabular-nums">{formatSatang(fin.netSalesSatang)} <small>บาท</small></h3>
            <span className="metric-meta">{fin.billCount} บิล · คืนสินค้า {formatSatang(fin.refundSatang)} ฿</span>
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-icon-wrap"><Wallet size={20} /></div>
          <div className="metric-info">
            <span className="metric-label">กำไรขั้นต้น</span>
            <h3 className="metric-number tabular-nums text-success">{formatSatang(fin.grossProfitSatang)} <small>บาท</small></h3>
            <span className="metric-meta">ต้นทุนสินค้าที่ขาย (COGS) {formatSatang(fin.cogsSatang)} ฿</span>
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-icon-wrap"><Banknote size={20} /></div>
          <div className="metric-info">
            <span className="metric-label">ค่าใช้จ่ายดำเนินงาน</span>
            <h3 className="metric-number tabular-nums text-danger">{formatSatang(fin.operatingExpensesSatang)} <small>บาท</small></h3>
            <span className="metric-meta">แยกจากการซื้อสต็อกสินค้า</span>
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-icon-wrap"><QrCode size={20} /></div>
          <div className="metric-info">
            <span className="metric-label">กำไรจากการดำเนินงานโดยประมาณ</span>
            <h3 className="metric-number tabular-nums text-primary">{formatSatang(fin.operatingProfitSatang)} <small>บาท</small></h3>
            <span className="metric-meta">เฉลี่ยต่อบิล {formatSatang(fin.avgBillSatang)} ฿</span>
          </div>
        </div>
      </div>

      {/* Shift Management & Operating Expenses */}
      <div className="dashboard-sections-grid mb-6">
        <div className="dashboard-panel">
          <div className="panel-header">
            <div className="flex items-center gap-2">
              <Lock size={18} className="text-primary" />
              <h3>เปิดกะและปิดกะลิ้นชัก</h3>
            </div>
            <span className={`status-pill ${activeShift ? 'status-normal' : 'status-out'}`}>
              {activeShift ? 'กะกำลังเปิดอยู่' : 'ปิดกะแล้ว'}
            </span>
          </div>
          <div className="panel-body">
            {activeShift ? (
              <div>
                <div className="shift-stats-box mb-4 text-sm">
                  <div className="flex justify-between py-1 border-b">
                    <span className="text-muted">พนักงานประจำกะ</span>
                    <strong>{activeShift.cashierName}</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b">
                    <span className="text-muted">เงินตั้งต้น</span>
                    <span className="tabular-nums">{formatSatang(activeShift.startCashSatang ?? bahtToSatang(activeShift.startCash))} ฿</span>
                  </div>
                  <div className="flex justify-between py-1 border-b">
                    <span className="text-muted">เงินสดรับจากการขาย</span>
                    <strong className="text-success tabular-nums">+{formatSatang(activeShift.cashSalesSatang ?? bahtToSatang(activeShift.cashSales))} ฿</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b">
                    <span className="text-muted">เงินสดจ่ายออกระหว่างกะ</span>
                    <span className="text-danger tabular-nums">-{formatSatang(activeShift.cashOutSatang || 0)} ฿</span>
                  </div>
                  <div className="flex justify-between py-2 font-bold">
                    <span>เงินสดที่ควรเหลือในลิ้นชัก</span>
                    <span className="text-primary tabular-nums">{formatSatang(expectedCashSatang)} ฿</span>
                  </div>
                </div>

                {/* Record Cash Out */}
                <div className="flex gap-2 mb-4">
                  <input
                    type="number"
                    min="1"
                    className="form-control form-control-sm"
                    style={{ width: '110px' }}
                    placeholder="จ่ายออก (฿)"
                    value={cashOutInput}
                    onChange={(e) => setCashOutInput(e.target.value)}
                  />
                  <input
                    type="text"
                    className="form-control form-control-sm flex-1"
                    placeholder="เหตุผล เช่น ซื้อน้ำแข็ง"
                    value={cashOutNote}
                    onChange={(e) => setCashOutNote(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      if (recordShiftCashOut(cashOutInput, cashOutNote)) {
                        setCashOutInput('');
                        setCashOutNote('');
                      }
                    }}
                  >
                    บันทึกจ่ายสด
                  </button>
                </div>

                <form onSubmit={handleCloseShift} className="border-t pt-3">
                  <div className="form-group">
                    <label className="form-label">เงินสดที่ตรวจนับจริงในลิ้นชัก (บาท)</label>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      className="form-control big-number-input"
                      placeholder="0.00"
                      value={actualCashInput}
                      onChange={(e) => setActualCashInput(e.target.value)}
                      required
                    />
                  </div>
                  {actualCashInput && (
                    <div className="text-sm font-bold mb-2 tabular-nums">
                      {countedDiffSatang === 0
                        ? 'ยอดเงินสดตรงพอดี (ไม่ขาดไม่เกิน)'
                        : countedDiffSatang > 0
                        ? `เงินเกิน +${formatSatang(countedDiffSatang)} บาท`
                        : `เงินขาด ${formatSatang(countedDiffSatang)} บาท`}
                    </div>
                  )}
                  <div className="form-group">
                    <label className="form-label">หมายเหตุปิดกะ</label>
                    <input type="text" className="form-control" value={shiftNote} onChange={(e) => setShiftNote(e.target.value)} />
                  </div>
                  <button type="submit" className="btn btn-primary w-full btn-large">
                    <Lock size={16} />
                    <span>ยืนยันปิดกะ</span>
                  </button>
                </form>
              </div>
            ) : (
              <div>
                {closedShiftResult && (
                  <div className="inline-alert inline-alert-success mb-4">
                    <CheckCircle2 size={18} />
                    <span>
                      ปิดกะล่าสุดแล้ว — ควรมี {closedShiftResult.expectedCash.toFixed(2)} ฿ | นับจริง {closedShiftResult.actualCash.toFixed(2)} ฿ (ส่วนต่าง {closedShiftResult.cashDifference.toFixed(2)} ฿)
                    </span>
                  </div>
                )}
                <form onSubmit={handleOpenShift}>
                  <div className="form-group">
                    <label className="form-label">พนักงานประจำกะ</label>
                    <input type="text" className="form-control" value={newShiftCashierName} onChange={(e) => setNewShiftCashierName(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">เงินตั้งต้นในลิ้นชัก (บาท)</label>
                    <input type="number" min="0" className="form-control" value={newShiftStartCash} onChange={(e) => setNewShiftStartCash(e.target.value)} required />
                  </div>
                  <button type="submit" className="btn btn-success w-full btn-large">
                    <Unlock size={16} />
                    <span>เปิดกะใหม่</span>
                  </button>
                </form>
              </div>
            )}

            {shiftHistory.length > 0 && (
              <div className="mt-4 pt-3 border-t">
                <strong className="text-xs text-muted block mb-2">ประวัติปิดกะล่าสุด ({shiftHistory.length})</strong>
                {shiftHistory.slice(0, 3).map((sh) => (
                  <div key={sh.id} className="flex justify-between text-xs py-1 border-b tabular-nums">
                    <span>{sh.cashierName} · {new Date(sh.closedAt).toLocaleDateString('th-TH')}</span>
                    <span>นับจริง {Number(sh.actualCash).toFixed(2)} ฿ (ต่าง {Number(sh.cashDifference).toFixed(2)} ฿)</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Operating Expenses Panel */}
        <div className="dashboard-panel">
          <div className="panel-header">
            <h3>บันทึกค่าใช้จ่ายดำเนินงาน (แยกจากการซื้อสต็อก)</h3>
          </div>
          <div className="panel-body">
            <form onSubmit={handleAddExpense} className="mb-4">
              <div className="form-group">
                <label className="form-label">หมวดค่าใช้จ่าย</label>
                <select className="form-control" value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group flex-1">
                  <label className="form-label">รายละเอียด *</label>
                  <input type="text" className="form-control" placeholder="เช่น ค่าไฟฟ้าประจำเดือน" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} required />
                </div>
                <div className="form-group" style={{ width: '130px' }}>
                  <label className="form-label">จำนวนเงิน (฿) *</label>
                  <input type="number" step="0.25" min="0.25" className="form-control" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} required />
                </div>
              </div>
              <button type="submit" className="btn btn-secondary w-full">
                <Plus size={16} />
                <span>เพิ่มค่าใช้จ่าย</span>
              </button>
            </form>

            {expenses.length === 0 ? (
              <p className="text-sm text-muted text-center py-4">ยังไม่มีรายการค่าใช้จ่ายที่บันทึก</p>
            ) : (
              <div className="flex flex-col gap-2">
                {expenses.slice(0, 6).map((ex) => (
                  <div key={ex.id} className="flex items-center justify-between text-sm border-b pb-2">
                    <div>
                      <strong>{ex.description}</strong>
                      <span className="block text-xs text-muted">{ex.expenseDate}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <strong className="tabular-nums text-danger">-{formatSatang(ex.amountSatang)} ฿</strong>
                      <button type="button" className="icon-btn text-danger" onClick={() => deleteExpense(ex.id)} aria-label="ลบค่าใช้จ่าย">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sales History with Receipt Print & Refund/Void */}
      <div className="dashboard-panel">
        <div className="panel-header">
          <h3>ประวัติบิลขาย ({filteredSales.length} บิล)</h3>
        </div>
        <div className="table-responsive-wrapper">
          <table className="pos-table text-sm">
            <thead>
              <tr>
                <th>เลขที่บิล</th>
                <th>เวลา</th>
                <th>พนักงาน</th>
                <th>วิธีชำระ</th>
                <th>สถานะ</th>
                <th className="text-right">ยอดรวม</th>
                <th className="text-center">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan="7" className="text-center py-8 text-muted">ยังไม่มีรายการขายในช่วงเวลานี้</td>
                </tr>
              ) : (
                filteredSales.map((s) => (
                  <tr key={s.id}>
                    <td className="font-mono font-bold">{s.billNumber}</td>
                    <td>{new Date(s.createdAt).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td>{s.cashierName}</td>
                    <td>{s.paymentMethod === 'cash' ? 'เงินสด' : s.paymentMethod === 'split' ? 'หลายช่องทาง' : 'พร้อมเพย์'}</td>
                    <td>
                      <span className={`status-pill ${s.status === 'completed' ? 'status-normal' : 'status-out'}`}>
                        {s.status === 'completed' ? 'สำเร็จ' : s.status === 'voided' ? 'ยกเลิกบิล' : 'คืนสินค้า'}
                      </span>
                    </td>
                    <td className="text-right tabular-nums font-bold">
                      {Number(s.total).toLocaleString('th-TH', { minimumFractionDigits: 2 })} ฿
                    </td>
                    <td>
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setSelectedReceiptSale(s)}
                        >
                          <Printer size={14} />
                          <span>ใบเสร็จ</span>
                        </button>
                        {s.status === 'completed' && (
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => {
                              setRefundTarget(s);
                              setRefundMode('refunded');
                              setRefundReason('');
                            }}
                          >
                            <RotateCcw size={14} />
                            <span>คืน/ยกเลิก</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Receipt Preview Modal */}
      <ReceiptModal
        sale={selectedReceiptSale}
        isOpen={Boolean(selectedReceiptSale)}
        onClose={() => setSelectedReceiptSale(null)}
      />

      {/* Refund / Void Modal */}
      {refundTarget && (
        <div className="modal-overlay" onClick={() => setRefundTarget(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">คืนสินค้า / ยกเลิกบิล</h3>
                <p className="modal-subtitle">บิล {refundTarget.billNumber} — ยอด {Number(refundTarget.total).toFixed(2)} บาท</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setRefundTarget(null)}>X</button>
            </div>
            <form onSubmit={handleConfirmRefund} className="modal-form-body">
              <div className="form-group">
                <label className="form-label">ประเภทการทำรายการ</label>
                <div className="mode-toggle-group">
                  <button type="button" className={`mode-btn ${refundMode === 'refunded' ? 'active' : ''}`} onClick={() => setRefundMode('refunded')}>
                    คืนสินค้า
                  </button>
                  <button type="button" className={`mode-btn ${refundMode === 'voided' ? 'active' : ''}`} onClick={() => setRefundMode('voided')}>
                    ยกเลิกบิล
                  </button>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">เหตุผล (จำเป็นต้องระบุ) *</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="เช่น คิดเงินผิดรายการ หรือลูกค้าเปลี่ยนสินค้า"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <label className="flex items-center gap-2 text-sm mb-3 cursor-pointer">
                <input type="checkbox" checked={restockOnRefund} onChange={(e) => setRestockOnRefund(e.target.checked)} />
                <span>คืนจำนวนสินค้ากลับเข้าสต็อกอัตโนมัติ</span>
              </label>
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setRefundTarget(null)}>ยกเลิก</button>
                <button type="submit" className="btn btn-danger flex-1">ยืนยันทำรายการ</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
