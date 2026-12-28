import React, { useState, useEffect } from 'react';
import { AlertCircle, ShoppingBag, PlusCircle, X, Check, Loader2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { lookupBarcodeWaterfall } from '../services/productHub';
import { FALLBACK_IMAGE_BY_CATEGORY } from '../data/productPresets';
import { playClickSound } from '../utils/sound';

export function UnregisteredItemModal(props) {
  if (!props.isOpen) return null;
  return <UnregisteredItemModalInner {...props} />;
}

function UnregisteredItemModalInner({ barcode, onClose, onQuickSale, onRegisterNew }) {
  const { categories, products, settings, findDuplicateProduct } = useStore();
  const stockTrackingOn = settings.stockTrackingEnabled !== false;

  // Default to 'register' so shops can "ขายไปเพิ่มไปใน 3 วินาที" without losing the product!
  const [activeTab, setActiveTab] = useState('register'); // 'register' | 'temp'

  // Fields for Quick Temp Sale
  const [tempName, setTempName] = useState(`สินค้านอกคลัง [${barcode || 'ชั่วคราว'}]`);
  const [tempPrice, setTempPrice] = useState('');
  const [tempQty, setTempQty] = useState('1');

  // Fields for 3-Second Register as New Product
  const [regName, setRegName] = useState('');
  const [regCategory, setRegCategory] = useState(categories[0]?.id || 'cat_dry_food');
  const [regSellPrice, setRegSellPrice] = useState('');
  const [regCostPrice, setRegCostPrice] = useState('');
  const [regStock, setRegStock] = useState('10');
  const [regUnit, setRegUnit] = useState('ชิ้น');
  const [regImage, setRegImage] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupHint, setLookupHint] = useState('');

  const duplicateMatch = barcode ? findDuplicateProduct({ barcode }) : null;

  useEffect(() => {
    let active = true;
    setTempName(`สินค้านอกคลัง [${barcode || 'ชั่วคราว'}]`);
    setRegName('');
    setTempPrice('');
    setRegSellPrice('');
    setRegImage('');
    setLookupHint('');

    if (barcode && /^\d{8,14}$/.test(String(barcode).trim())) {
      setLookupLoading(true);
      lookupBarcodeWaterfall(String(barcode).trim(), products, { allowExternalApi: true })
        .then((res) => {
          if (!active) return;
          if (res.found && res.globalProduct) {
            setRegName(res.globalProduct.productNameTh || '');
            if (res.globalProduct.unit) setRegUnit(res.globalProduct.unit);
            if (res.globalProduct.category) setRegCategory(res.globalProduct.category);
            if (res.globalProduct.imageUrl) setRegImage(res.globalProduct.imageUrl);
            setLookupHint(`ดึงชื่ออัตโนมัติจาก ${res.sourceLabel} — ใส่แค่ราคาขายแล้วกดบันทึกได้เลย`);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLookupLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [barcode]);

  const handleTempSubmit = (e) => {
    e.preventDefault();
    if (!tempPrice || parseFloat(tempPrice) <= 0) return;
    playClickSound();

    onQuickSale({
      customName: tempName.trim() || 'สินค้านอกคลัง',
      customPrice: parseFloat(tempPrice),
      customCost: 0,
      quantity: parseFloat(tempQty) || 1,
      barcode: barcode || 'UNREGISTERED',
    });
    onClose();
  };

  const handleRegisterSubmit = (e) => {
    e.preventDefault();
    if (!regName.trim() || !regSellPrice || parseFloat(regSellPrice) <= 0) return;
    if (duplicateMatch) return;
    playClickSound();

    onRegisterNew({
      name: regName.trim(),
      barcode: barcode || '',
      categoryId: regCategory,
      sellPrice: parseFloat(regSellPrice),
      costPrice: parseFloat(regCostPrice) || 0,
      stock: stockTrackingOn ? parseFloat(regStock) || 0 : 0,
      unit: regUnit,
      type: 'packaged',
      isWeighted: false,
      minStockAlert: stockTrackingOn ? 5 : 0,
      image: regImage || FALLBACK_IMAGE_BY_CATEGORY[regCategory] || '',
    });
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content unregistered-modal animate-scale-up" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="modal-header warning-header">
          <div className="header-info">
            <AlertCircle className="text-warning" size={24} />
            <div>
              <h3 className="modal-title">ยังไม่มีสินค้านี้ เพิ่มเข้าร้านเลยไหม?</h3>
              <p className="modal-subtitle">
                รหัสบาร์โค้ด: <strong className="text-primary font-mono">{barcode}</strong>
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn close-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {duplicateMatch && (
          <div className="inline-alert inline-alert-danger mx-4 mt-3 text-xs">
            <span>
              <strong>สินค้านี้มีอยู่ในร้านแล้ว:</strong> "{duplicateMatch.product.name}" (ราคา {Number(duplicateMatch.product.sellPrice).toFixed(2)} บาท)
            </span>
          </div>
        )}

        {/* Tab Switch */}
        <div className="mode-toggle-group">
          <button
            type="button"
            className={`mode-btn ${activeTab === 'register' ? 'active' : ''}`}
            onClick={() => {
              playClickSound();
              setActiveTab('register');
            }}
          >
            <PlusCircle size={18} />
            <span>1. บันทึกและลงบิลทันที (ครั้งหน้ายิงติดเลย)</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${activeTab === 'temp' ? 'active' : ''}`}
            onClick={() => {
              playClickSound();
              setActiveTab('temp');
            }}
          >
            <ShoppingBag size={18} />
            <span>2. ขายชั่วคราว (ไม่บันทึกชื่อสินค้า)</span>
          </button>
        </div>

        {/* Tab 1: 3-Second Register & Sell */}
        {activeTab === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="modal-form-body">
            {lookupLoading ? (
              <div className="inline-alert inline-alert-info mb-3 text-xs">
                <Loader2 size={15} className="animate-spin" />
                <span>กำลังค้นชื่อสินค้าจากฐานข้อมูลสินค้าไทย...</span>
              </div>
            ) : lookupHint ? (
              <div className="inline-alert inline-alert-success mb-3 text-xs">
                <span>{lookupHint}</span>
              </div>
            ) : (
              <p className="helper-text text-muted">
                กรอกแค่ชื่อกับราคาขาย ครั้งต่อไปยิงบาร์โค้ดนี้จะคิดเงินได้ทันทีไม่ต้องกรอกใหม่
              </p>
            )}

            <div className="form-group">
              <label className="form-label">ชื่อสินค้า *:</label>
              <input
                type="text"
                className="form-control"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="เช่น น้ำดื่ม 600 มล., นมถั่วเหลือง"
                required
                autoFocus={!regName}
              />
            </div>

            <div className="form-row">
              <div className="form-group flex-1">
                <label className="form-label">ราคาขายหน้าร้าน (บาท) *:</label>
                <input
                  type="number"
                  step="0.25"
                  min="0.25"
                  className="form-control big-number-input highlight-cash"
                  value={regSellPrice}
                  onChange={(e) => setRegSellPrice(e.target.value)}
                  placeholder="เช่น 15"
                  autoFocus={Boolean(regName)}
                  required
                />
              </div>
              {stockTrackingOn && (
                <>
                  <div className="form-group flex-1">
                    <label className="form-label">ราคาทุน (ไม่บังคับ):</label>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      className="form-control"
                      value={regCostPrice}
                      onChange={(e) => setRegCostPrice(e.target.value)}
                      placeholder="เช่น 11.50"
                    />
                  </div>
                  <div className="form-group" style={{ width: '96px' }}>
                    <label className="form-label">สต็อก:</label>
                    <input
                      type="number"
                      min="0"
                      className="form-control"
                      value={regStock}
                      onChange={(e) => setRegStock(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>

            <div className="form-row">
              <div className="form-group flex-1">
                <label className="form-label">หมวดหมู่:</label>
                <select
                  className="form-control"
                  value={regCategory}
                  onChange={(e) => setRegCategory(e.target.value)}
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group" style={{ width: '115px' }}>
                <label className="form-label">หน่วย:</label>
                <select
                  className="form-control"
                  value={regUnit}
                  onChange={(e) => setRegUnit(e.target.value)}
                >
                  <option value="ชิ้น">ชิ้น</option>
                  <option value="ซอง">ซอง</option>
                  <option value="ขวด">ขวด</option>
                  <option value="กระป๋อง">กระป๋อง</option>
                  <option value="กล่อง">กล่อง</option>
                  <option value="แพ็ก">แพ็ก</option>
                  <option value="ถุง">ถุง</option>
                </select>
              </div>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                ยกเลิก
              </button>
              <button type="submit" className="btn btn-primary btn-large flex-1" disabled={Boolean(duplicateMatch)}>
                <Check size={18} />
                <span>บันทึกสินค้า & ลงบิลทันที</span>
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Quick Temp Sale */}
        {activeTab === 'temp' && (
          <form onSubmit={handleTempSubmit} className="modal-form-body">
            <p className="helper-text text-muted">
              คิดเงินได้ทันทีโดยไม่บันทึกเข้ารายการสินค้า (นับเข้ายอดขายประจำวันตามปกติ)
            </p>

            <div className="form-group">
              <label className="form-label">ชื่อรายการในบิล:</label>
              <input
                type="text"
                className="form-control"
                value={tempName}
                onChange={(e) => setTempName(e.target.value)}
                placeholder="เช่น ขนม, ของใช้ทั่วไป"
                required
              />
            </div>

            <div className="form-row">
              <div className="form-group flex-1">
                <label className="form-label">ราคาขาย (บาท) *:</label>
                <input
                  type="number"
                  step="0.25"
                  min="0.25"
                  className="form-control big-number-input highlight-cash"
                  value={tempPrice}
                  onChange={(e) => setTempPrice(e.target.value)}
                  placeholder="0.00"
                  autoFocus
                  required
                />
              </div>
              <div className="form-group" style={{ width: '110px' }}>
                <label className="form-label">จำนวน:</label>
                <input
                  type="number"
                  min="1"
                  className="form-control"
                  value={tempQty}
                  onChange={(e) => setTempQty(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                ยกเลิก
              </button>
              <button type="submit" className="btn btn-primary btn-large flex-1">
                <Check size={18} />
                <span>เพิ่มลงบิลทันที</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
