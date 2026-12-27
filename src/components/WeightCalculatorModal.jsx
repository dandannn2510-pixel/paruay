import React, { useState } from 'react';
import { Scale, Banknote, Check, X, ArrowRightLeft } from 'lucide-react';
import { ProductThumbnail } from './ProductThumbnail';
import { playClickSound } from '../utils/sound';
import { calcWeightFromBudget, calcPriceFromWeight, formatBaht } from '../utils/money';

export function WeightCalculatorModal(props) {
  if (!props.isOpen || !props.product) return null;
  return <WeightCalculatorModalInner {...props} />;
}

function WeightCalculatorModalInner({ product, onClose, onConfirm }) {
  const [mode, setMode] = useState('weight'); // 'weight' | 'price'
  const [weightKg, setWeightKg] = useState('0.500');
  const [targetPrice, setTargetPrice] = useState('50');
  const [gramStep, setGramStep] = useState(0.5); // 0.5g allows exact 312.5g for 50 THB / 160 THB/kg

  const pricePerKg = Number(product.sellPrice) || 0;
  const currentWeightNum = parseFloat(weightKg) || 0;
  const weightPriceRes = calcPriceFromWeight(currentWeightNum, pricePerKg);

  const currentPriceNum = parseFloat(targetPrice) || 0;
  const budgetWeightRes = calcWeightFromBudget(currentPriceNum, pricePerKg, gramStep);

  const quickWeights = [
    { label: '+100 กรัม', add: 0.1 },
    { label: '+250 กรัม', add: 0.25 },
    { label: '+500 กรัม', add: 0.5 },
    { label: '+1 กก.', add: 1.0 },
  ];

  const quickMoney = [10, 20, 30, 50, 100, 150, 200];

  const handleAddWeight = (delta) => {
    playClickSound();
    const nextVal = Math.max(0.005, Number((currentWeightNum + delta).toFixed(4)));
    setWeightKg(String(nextVal));
  };

  const handleConfirm = () => {
    playClickSound();
    if (mode === 'weight') {
      if (currentWeightNum <= 0) return;
      onConfirm({ product, weightInKg: currentWeightNum, priceTarget: null });
    } else {
      if (currentPriceNum <= 0) return;
      onConfirm({ product, weightInKg: budgetWeightRes.weightKg, priceTarget: currentPriceNum });
    }
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content weight-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="header-info">
            <ProductThumbnail product={product} size={46} className="product-modal-thumb" />
            <div>
              <h3 className="modal-title">{product.name}</h3>
              <p className="modal-subtitle tabular-nums">
                ราคา <strong className="text-primary">{formatBaht(pricePerKg)} บาท/กก.</strong>
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn close-btn" onClick={onClose} aria-label="ปิด">
            <X size={20} />
          </button>
        </div>

        <div className="mode-toggle-group">
          <button type="button" className={`mode-btn ${mode === 'weight' ? 'active' : ''}`} onClick={() => setMode('weight')}>
            <Scale size={18} />
            <span>ระบุน้ำหนัก (กก.)</span>
          </button>
          <button type="button" className={`mode-btn ${mode === 'price' ? 'active' : ''}`} onClick={() => setMode('price')}>
            <Banknote size={18} />
            <span>ขายตามจำนวนเงิน (บาท)</span>
          </button>
        </div>

        {mode === 'weight' && (
          <div className="calc-body">
            <div className="input-row">
              <label className="input-label">น้ำหนักจริง (กิโลกรัม)</label>
              <div className="big-input-wrapper">
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  className="big-number-input tabular-nums"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  autoFocus
                />
                <span className="unit-badge">กก. ({Number((currentWeightNum * 1000).toFixed(1))} ก.)</span>
              </div>
            </div>

            <div className="chips-container">
              <div className="chip-list">
                {quickWeights.map((w, idx) => (
                  <button key={idx} type="button" className="quick-chip" onClick={() => handleAddWeight(w.add)}>
                    {w.label}
                  </button>
                ))}
                <button type="button" className="quick-chip clear-chip" onClick={() => setWeightKg('0.100')}>
                  เริ่ม 100 ก.
                </button>
              </div>
            </div>

            <div className="result-highlight-card weight-result">
              <div className="result-row">
                <span className="result-label">ตัดสต็อกจริง</span>
                <span className="result-value tabular-nums">{currentWeightNum.toFixed(4)} กก.</span>
              </div>
              <div className="result-row main-total">
                <span className="result-label">รวมเป็นเงิน</span>
                <span className="result-value text-success text-giant tabular-nums">
                  {formatBaht(weightPriceRes.totalBaht)} <small>บาท</small>
                </span>
              </div>
            </div>
          </div>
        )}

        {mode === 'price' && (
          <div className="calc-body">
            <div className="notice-banner">
              <ArrowRightLeft size={16} />
              <span>เช่น หมู 160 บาท/กก. ซื้อ 50 บาท ระบบคำนวณได้ 312.5 กรัม และตัดสต็อกตามปริมาณจริง</span>
            </div>

            <div className="input-row">
              <label className="input-label">จำนวนเงินที่ลูกค้าซื้อ (บาท)</label>
              <div className="big-input-wrapper">
                <input
                  type="number"
                  step="1"
                  min="1"
                  className="big-number-input highlight-cash tabular-nums"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  autoFocus
                />
                <span className="unit-badge">บาท</span>
              </div>
            </div>

            <div className="chips-container">
              <div className="chip-list">
                {quickMoney.map((val) => (
                  <button
                    key={val}
                    type="button"
                    className={`quick-chip ${targetPrice === String(val) ? 'active' : ''}`}
                    onClick={() => {
                      playClickSound();
                      setTargetPrice(String(val));
                    }}
                  >
                    {val} ฿
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-muted">ความละเอียดเครื่องชั่ง:</span>
              <select
                className="form-control form-control-sm"
                style={{ width: '160px' }}
                value={gramStep}
                onChange={(e) => setGramStep(Number(e.target.value))}
              >
                <option value={0.5}>ละเอียด 0.5 กรัม</option>
                <option value={1}>ปัดเป็น 1 กรัม</option>
                <option value={5}>เครื่องชั่ง 5 กรัม</option>
                <option value={10}>เครื่องชั่ง 10 กรัม</option>
              </select>
            </div>

            <div className="result-highlight-card price-reverse-result">
              <div className="result-row">
                <span className="result-label">ยอดเงิน</span>
                <span className="result-value text-success tabular-nums">{formatBaht(currentPriceNum)} บาท</span>
              </div>
              <div className="result-row main-total">
                <span className="result-label">น้ำหนักที่ได้</span>
                <span className="result-value text-primary text-giant tabular-nums">
                  {budgetWeightRes.weightGrams} <small>กรัม</small>
                </span>
              </div>
              <p className="formula-text tabular-nums">
                ตัดสต็อก {budgetWeightRes.weightKg} กก. (คำนวณตรง {budgetWeightRes.exactGrams} กรัม)
              </p>
            </div>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button
            type="button"
            className="btn btn-primary btn-large flex-1"
            onClick={handleConfirm}
            disabled={mode === 'weight' ? currentWeightNum <= 0 : currentPriceNum <= 0}
          >
            <Check size={18} />
            <span>
              เพิ่มลงบิล ({mode === 'weight' ? formatBaht(weightPriceRes.totalBaht) : formatBaht(currentPriceNum)} ฿)
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
