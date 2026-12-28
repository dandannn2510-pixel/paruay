import React, { useState, useRef } from 'react';
import { Banknote, QrCode, CheckCircle2, X, Upload, AlertTriangle, RotateCcw, Split, Users, BookMarked, Zap } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { playClickSound, playErrorBuzz } from '../utils/sound';
import { bahtToSatang, satangToBaht, calcChangeSatang, formatSatang } from '../utils/money';
import { ROLES, PERMISSIONS, hasPermission } from '../utils/rbac';

export function PaymentModal(props) {
  if (!props.isOpen) return null;
  return <PaymentModalInner {...props} />;
}

function PaymentModalInner({ onClose, onCompleteSale }) {
  const { cart, settings, setSettings, userRole, verifyAdminPin, customers } = useStore();

  // Payment method: 'cash' | 'promptpay' | 'split' | 'credit' (ลงบัญชีเชื่อ)
  const [method, setMethod] = useState('cash');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [creditCustomerName, setCreditCustomerName] = useState('');
  const [creditCustomerPhone, setCreditCustomerPhone] = useState('');
  const [creditNote, setCreditNote] = useState('');

  // Discount
  const [discount, setDiscount] = useState('');
  const [discountUnlocked, setDiscountUnlocked] = useState(() =>
    hasPermission(userRole, PERMISSIONS.POS_DISCOUNT)
  );
  const [discountPinPrompt, setDiscountPinPrompt] = useState(false);
  const [adminPinInput, setAdminPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // Exact Satang calculation
  const rawSubtotalSatang = cart.reduce(
    (sum, item) => sum + (item.subtotalSatang ?? bahtToSatang(item.subtotal)),
    0
  );
  const discountSatang = Math.min(rawSubtotalSatang, Math.max(0, bahtToSatang(discount)));
  const netTotalSatang = Math.max(0, rawSubtotalSatang - discountSatang);
  const netTotal = satangToBaht(netTotalSatang);

  const [receivedCash, setReceivedCash] = useState('');
  const [splitCash, setSplitCash] = useState('');
  const [splitTransfer, setSplitTransfer] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const receivedCashSatang = bahtToSatang(receivedCash);
  const changeInfo = calcChangeSatang(receivedCashSatang, netTotalSatang);

  const splitCashSatang = bahtToSatang(splitCash);
  const splitTransferSatang = bahtToSatang(splitTransfer);
  const splitSumSatang = splitCashSatang + splitTransferSatang;
  const splitChangeInfo = calcChangeSatang(splitSumSatang, netTotalSatang);

  const qrFileInputRef = useRef(null);

  const additiveBills = [
    { label: '+20', val: 20 },
    { label: '+50', val: 50 },
    { label: '+100', val: 100 },
    { label: '+500', val: 500 },
    { label: '+1,000', val: 1000 },
  ];

  // Additive banknote tap: tapping +100 then +20 gives 120!
  const handleAddCashBill = (delta) => {
    playClickSound();
    setErrorMsg('');
    const current = parseFloat(receivedCash) || 0;
    setReceivedCash(String(Number((current + delta).toFixed(2))));
  };

  // 1-Tap Exact Cash Checkout (saves 2 clicks on every exact-cash sale!)
  const handleOneTapExactCash = () => {
    playClickSound();
    const sale = onCompleteSale({
      paymentMethod: 'cash',
      payments: null,
      cashReceived: netTotal,
      change: 0,
      discount: satangToBaht(discountSatang),
      customerId: selectedCustomerId || null,
      cashierName: userRole === ROLES.STORE_OWNER ? 'เจ้าของร้าน' : 'พนักงานขาย',
    });
    if (sale) {
      onClose();
    } else {
      setErrorMsg('บันทึกการขายไม่สำเร็จ ลองอีกครั้ง');
    }
  };

  const handleDiscountChange = (val) => {
    if (!discountUnlocked && parseFloat(val) > 0) {
      setDiscountPinPrompt(true);
      return;
    }
    setDiscount(val);
  };

  const handleVerifyPin = async (e) => {
    e.preventDefault();
    const ok = await verifyAdminPin(adminPinInput);
    if (ok) {
      setDiscountUnlocked(true);
      setDiscountPinPrompt(false);
      setPinError('');
      setAdminPinInput('');
    } else {
      playErrorBuzz();
      setPinError('รหัส PIN เจ้าของร้านไม่ถูกต้อง');
    }
  };

  const handleQrFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setSettings((prev) => ({ ...prev, permanentQrImage: String(event.target.result) }));
        playClickSound();
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmPayment = () => {
    setErrorMsg('');
    if (method === 'cash' && (!changeInfo.sufficient || receivedCashSatang === 0)) {
      playErrorBuzz();
      setErrorMsg('จำนวนเงินสดที่รับน้อยกว่ายอดชำระ');
      return;
    }
    if (method === 'split' && (!splitChangeInfo.sufficient || splitSumSatang === 0)) {
      playErrorBuzz();
      setErrorMsg('ยอดเงินสดและเงินโอนรวมกันยังน้อยกว่ายอดชำระ');
      return;
    }
    if (method === 'credit' && !creditCustomerName.trim() && !selectedCustomerId) {
      playErrorBuzz();
      setErrorMsg('กรุณาระบุชื่อลูกค้าที่ลงบัญชีเชื่อ');
      return;
    }

    const pickedCust = customers.find((c) => c.id === selectedCustomerId);
    const resolvedCreditName = creditCustomerName.trim() || pickedCust?.displayName || '';
    const resolvedCreditPhone = creditCustomerPhone.trim() || pickedCust?.phone || '';

    const payments =
      method === 'split'
        ? [
            ...(splitCashSatang > 0 ? [{ method: 'cash', amount: satangToBaht(splitCashSatang) }] : []),
            ...(splitTransferSatang > 0 ? [{ method: 'promptpay', amount: satangToBaht(splitTransferSatang) }] : []),
          ]
        : null;

    const sale = onCompleteSale({
      paymentMethod: method,
      payments,
      cashReceived:
        method === 'cash'
          ? satangToBaht(receivedCashSatang)
          : method === 'split'
          ? satangToBaht(splitSumSatang)
          : method === 'credit'
          ? 0
          : netTotal,
      change:
        method === 'cash'
          ? satangToBaht(changeInfo.changeSatang)
          : method === 'split'
          ? satangToBaht(splitChangeInfo.changeSatang)
          : 0,
      discount: satangToBaht(discountSatang),
      customerId: selectedCustomerId || null,
      creditCustomerName: resolvedCreditName,
      creditCustomerPhone: resolvedCreditPhone,
      creditNote: creditNote.trim(),
      cashierName: userRole === ROLES.STORE_OWNER ? 'เจ้าของร้าน' : 'พนักงานขาย',
    });

    if (sale) {
      onClose();
    } else {
      setErrorMsg('บันทึกการขายไม่สำเร็จ ลองอีกครั้ง');
    }
  };

  const currentQrSrc = settings.permanentQrImage || '/qr-promptpay.png';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content payment-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="header-info">
            <img src="/logo.png" alt="พารวย" className="modal-logo-header" />
            <div>
              <h3 className="modal-title">เก็บเงิน</h3>
              <p className="modal-subtitle">{cart.length} รายการในบิล</p>
            </div>
          </div>
          <button type="button" className="icon-btn close-btn" onClick={onClose} aria-label="ปิด">
            <X size={20} />
          </button>
        </div>

        {/* Net Total */}
        <div className="net-total-display">
          <span className="net-label">ยอดที่ต้องชำระ</span>
          <div className="net-number tabular-nums">
            {formatSatang(netTotalSatang)}
            <span className="currency"> บาท</span>
          </div>
          {discountSatang > 0 && (
            <span className="subtotal-note tabular-nums">
              ยอดสินค้า {formatSatang(rawSubtotalSatang)} ฿ - ส่วนลด {formatSatang(discountSatang)} ฿
            </span>
          )}
        </div>

        {errorMsg && (
          <div className="inline-alert inline-alert-danger mx-4 mt-2">
            <AlertTriangle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Method Tabs */}
        <div className="mode-toggle-group">
          <button type="button" className={`mode-btn ${method === 'cash' ? 'active' : ''}`} onClick={() => setMethod('cash')}>
            <Banknote size={17} />
            <span>เงินสด</span>
          </button>
          <button type="button" className={`mode-btn ${method === 'promptpay' ? 'active' : ''}`} onClick={() => setMethod('promptpay')}>
            <QrCode size={17} />
            <span>สแกน QR</span>
          </button>
          <button type="button" className={`mode-btn ${method === 'split' ? 'active' : ''}`} onClick={() => setMethod('split')}>
            <Split size={17} />
            <span>แบ่งจ่าย</span>
          </button>
          <button type="button" className={`mode-btn ${method === 'credit' ? 'active' : ''}`} onClick={() => setMethod('credit')}>
            <BookMarked size={17} />
            <span>ลงเชื่อ</span>
          </button>
        </div>

        {/* Cash */}
        {method === 'cash' && (
          <div className="cash-tab-body">
            {/* 1-Tap Exact Cash Finish */}
            <button
              type="button"
              className="btn btn-primary w-full mb-3"
              onClick={handleOneTapExactCash}
            >
              <Zap size={17} />
              <span>รับเงินสดพอดี ({formatSatang(netTotalSatang)} ฿) — จบเลยใน 1 แตะ</span>
            </button>

            <div className="form-group">
              <label className="form-label">หรือแตะบวกแบงก์ที่ลูกค้ารับมา (เช่น กด +100 แล้ว +20 = 120)</label>
              <div className="big-input-wrapper">
                <input
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  placeholder="0.00"
                  className="big-number-input highlight-cash tabular-nums"
                  value={receivedCash}
                  onChange={(e) => setReceivedCash(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && changeInfo.sufficient && receivedCashSatang > 0) {
                      handleConfirmPayment();
                    }
                  }}
                  autoFocus
                />
                <span className="unit-badge">บาท</span>
              </div>
            </div>

            <div className="chips-container">
              <div className="chip-list">
                <button
                  type="button"
                  className={`quick-chip exact-chip ${receivedCash === String(netTotal) ? 'active' : ''}`}
                  onClick={() => {
                    playClickSound();
                    setReceivedCash(String(netTotal));
                  }}
                >
                  พอดี
                </button>
                {additiveBills.map((bill, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="quick-chip"
                    onClick={() => handleAddCashBill(bill.val)}
                  >
                    {bill.label}
                  </button>
                ))}
                <button type="button" className="quick-chip clear-chip" onClick={() => setReceivedCash('')}>
                  <RotateCcw size={13} />
                  <span>ล้าง</span>
                </button>
              </div>
            </div>

            {!receivedCash || receivedCashSatang === 0 ? (
              <div className="change-display-card waiting">
                <div className="change-label">รอรับเงินจากลูกค้า</div>
                <div className="change-value text-muted tabular-nums">0.00 <small>บาท</small></div>
              </div>
            ) : !changeInfo.sufficient ? (
              <div className="change-display-card insufficient">
                <div className="change-label">ยังขาดอีก</div>
                <div className="change-value tabular-nums">{formatSatang(changeInfo.shortfallSatang)} <small>บาท</small></div>
              </div>
            ) : (
              <div className="change-display-card success">
                <div className="change-label">เงินทอน</div>
                <div className="change-value tabular-nums">{formatSatang(changeInfo.changeSatang)} <small>บาท</small></div>
              </div>
            )}
          </div>
        )}

        {/* QR PromptPay */}
        {method === 'promptpay' && (
          <div className="promptpay-tab-body text-center">
            <div className="permanent-qr-display-card">
              <div className="qr-image-container">
                <img
                  src={currentQrSrc}
                  alt="คิวอาร์โค้ดร้าน"
                  className="permanent-qr-img"
                  onError={(e) => { e.currentTarget.src = '/qr-promptpay.png'; }}
                />
              </div>
              <div className="qr-bottom-amount">
                <span className="text-muted text-xs">ยอดโอน</span>
                <div className="qr-target-price tabular-nums">{formatSatang(netTotalSatang)} <small>บาท</small></div>
              </div>
            </div>
            <p className="text-xs text-muted mt-2">
              กรุณาตรวจสอบสลิปหรือยอดเงินเข้าบัญชีธนาคารจริงก่อนกดบันทึก (ระบบยังไม่ได้เชื่อมตรวจสอบสลิปอัตโนมัติ)
            </p>
            <div className="qr-upload-tool mt-2">
              <input ref={qrFileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleQrFileUpload} />
              <button type="button" className="btn btn-ghost btn-sm text-xs" onClick={() => qrFileInputRef.current?.click()}>
                <Upload size={14} />
                <span>เปลี่ยนรูปป้าย QR ร้าน</span>
              </button>
            </div>
          </div>
        )}

        {/* Split Payment */}
        {method === 'split' && (
          <div className="cash-tab-body">
            <div className="form-row">
              <div className="form-group flex-1">
                <label className="form-label">เงินสด (บาท)</label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  className="form-control tabular-nums"
                  placeholder="0.00"
                  value={splitCash}
                  onChange={(e) => {
                    setSplitCash(e.target.value);
                    const rem = Math.max(0, netTotalSatang - bahtToSatang(e.target.value));
                    setSplitTransfer(rem > 0 ? String(satangToBaht(rem)) : '0');
                  }}
                />
              </div>
              <div className="form-group flex-1">
                <label className="form-label">โอน / พร้อมเพย์ (บาท)</label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  className="form-control tabular-nums"
                  placeholder="0.00"
                  value={splitTransfer}
                  onChange={(e) => setSplitTransfer(e.target.value)}
                />
              </div>
            </div>
            <div className="text-sm font-medium tabular-nums">
              รวมที่รับ: <strong>{formatSatang(splitSumSatang)} บาท</strong>
              {splitChangeInfo.sufficient
                ? ` · เงินทอน ${formatSatang(splitChangeInfo.changeSatang)} บาท`
                : ` · ขาดอีก ${formatSatang(splitChangeInfo.shortfallSatang)} บาท`}
            </div>
          </div>
        )}

        {/* Credit / Tab ("ลงบัญชีเชื่อ") */}
        {method === 'credit' && (
          <div className="cash-tab-body">
            <p className="text-xs text-muted mb-3">
              บันทึกเป็นยอดค้างจ่ายในเมนู <strong>ลูกค้าและแต้ม → บัญชีเงินเชื่อ</strong> เพื่อให้กดรับชำระเงินย้อนหลังได้
            </p>
            <div className="form-group">
              <label className="form-label">ชื่อลูกค้าที่ลงเชื่อ *:</label>
              <input
                type="text"
                className="form-control"
                placeholder="เช่น ป้าแดง ซอย 3, ลุงสมชาย"
                value={creditCustomerName}
                onChange={(e) => setCreditCustomerName(e.target.value)}
                autoFocus
              />
            </div>
            <div className="form-row">
              <div className="form-group flex-1">
                <label className="form-label">เบอร์โทร (ไม่บังคับ):</label>
                <input
                  type="tel"
                  className="form-control"
                  placeholder="08x-xxx-xxxx"
                  value={creditCustomerPhone}
                  onChange={(e) => setCreditCustomerPhone(e.target.value)}
                />
              </div>
              <div className="form-group flex-1">
                <label className="form-label">หมายเหตุ (ไม่บังคับ):</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="เช่น จ่ายสิ้นเดือน"
                  value={creditNote}
                  onChange={(e) => setCreditNote(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {/* Optional Customer & Bill Discount */}
        <div className="discount-collapsible flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <label className="form-label mb-0 text-sm">ส่วนลดท้ายบิล:</label>
            <input
              type="number"
              step="1"
              min="0"
              className="form-control form-control-sm tabular-nums"
              style={{ width: '90px' }}
              placeholder="0"
              value={discount}
              onChange={(e) => handleDiscountChange(e.target.value)}
            />
            <span className="text-sm">บาท</span>
          </div>

          {customers.length > 0 && (
            <div className="inline-flex items-center gap-1">
              <Users size={15} className="text-muted" />
              <select
                className="form-control form-control-sm"
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
              >
                <option value="">ลูกค้าทั่วไป (ไม่สะสมแต้ม)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName} ({c.points || 0} แต้ม)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {discountPinPrompt && (
          <div className="pin-prompt-box">
            <div className="flex items-center gap-2 text-warning mb-2 text-xs">
              <AlertTriangle size={16} />
              <span>ใส่รหัส PIN เจ้าของร้านเพื่ออนุมัติส่วนลด</span>
            </div>
            <form onSubmit={handleVerifyPin} className="flex gap-2">
              <input
                type="password"
                maxLength={6}
                className="form-control form-control-sm text-center font-mono"
                placeholder="PIN"
                value={adminPinInput}
                onChange={(e) => setAdminPinInput(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn btn-warning btn-sm">ยืนยัน</button>
            </form>
            {pinError && <p className="text-danger text-xs mt-1">{pinError}</p>}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button
            type="button"
            className="btn btn-success btn-large flex-1"
            onClick={handleConfirmPayment}
            disabled={
              (method === 'cash' && (!changeInfo.sufficient || receivedCashSatang === 0)) ||
              (method === 'split' && (!splitChangeInfo.sufficient || splitSumSatang === 0)) ||
              (method === 'credit' && !creditCustomerName.trim() && !selectedCustomerId)
            }
          >
            <CheckCircle2 size={20} />
            <span>
              {method === 'cash'
                ? 'บันทึกการรับเงินสด'
                : method === 'split'
                ? 'บันทึกการแบ่งจ่าย'
                : method === 'credit'
                ? `บันทึกยอดค้างจ่าย (${formatSatang(netTotalSatang)} ฿)`
                : 'ยืนยันเห็นยอดโอนแล้ว'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
