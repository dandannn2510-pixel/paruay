import React, { useState, useEffect, useRef } from 'react';
import { AlertCircle, ShoppingBag, PlusCircle, X, Check, Loader2, Mic, MicOff, Link2, Sparkles } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { lookupBarcodeWaterfall } from '../services/productHub';
import { analyzeProductWithAI, getActiveGeminiApiKey } from '../utils/aiVisionScanner';
import { FALLBACK_IMAGE_BY_CATEGORY } from '../data/productPresets';
import { formatBaht } from '../utils/money';
import { playClickSound, playScanBeep } from '../utils/sound';
import { isVoiceInputSupported, startThaiVoiceInput } from '../utils/voiceInput';

const QUICK_PRICES = [5, 7, 10, 12, 15, 20, 25, 30, 35, 40, 50, 60];

export function UnregisteredItemModal(props) {
  if (!props.isOpen) return null;
  return <UnregisteredItemModalInner {...props} />;
}

function UnregisteredItemModalInner({ barcode, onClose, onQuickSale, onRegisterNew }) {
  const { categories, products, settings, findDuplicateProduct, linkBarcodeToProduct, addToCart } = useStore();
  const stockTrackingOn = settings.stockTrackingEnabled !== false;

  // 'register' | 'link' (ผูกหลายกลิ่น/รสเข้าสินค้าเดิม) | 'temp'
  const [activeTab, setActiveTab] = useState('register');
  const [linkSearch, setLinkSearch] = useState('');
  const [aiReading, setAiReading] = useState(false);
  const aiPhotoRef = useRef(null);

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
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const voiceSupported = isVoiceInputSupported();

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

  const commitRegisterWithPrice = (overridePrice = null) => {
    const priceNum = parseFloat(overridePrice ?? regSellPrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) return;
    if (duplicateMatch) return;
    playClickSound();

    const cleanName = regName.trim();
    const shortTail = String(barcode || '').slice(-4);
    const finalName = cleanName || `สินค้า ${priceNum}฿${shortTail ? ` (#${shortTail})` : ''}`;

    onRegisterNew({
      name: finalName,
      barcode: barcode || '',
      categoryId: regCategory,
      sellPrice: priceNum,
      costPrice: parseFloat(regCostPrice) || 0,
      stock: stockTrackingOn ? parseFloat(regStock) || 0 : 0,
      unit: regUnit,
      type: 'packaged',
      isWeighted: false,
      minStockAlert: stockTrackingOn ? 5 : 0,
      image: regImage || FALLBACK_IMAGE_BY_CATEGORY[regCategory] || '',
      needsNameUpdate: !cleanName,
    });
    onClose();
  };

  const handleRegisterSubmit = (e) => {
    e.preventDefault();
    commitRegisterWithPrice();
  };

  const handleVoiceName = () => {
    if (isListeningVoice) return;
    setIsListeningVoice(true);
    startThaiVoiceInput({
      onResult: (text) => {
        setRegName(text);
        setIsListeningVoice(false);
      },
      onError: () => setIsListeningVoice(false),
      onEnd: () => setIsListeningVoice(false),
    });
  };

  const handleAiPhotoRead = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiReading(true);
    setLookupHint(
      getActiveGeminiApiKey()
        ? 'AI Gemini กำลังอ่านชื่อสินค้าจากรูป...'
        : 'กำลังอ่านชื่อจากฉลากด้วย OCR ออฟไลน์...'
    );
    try {
      const res = await analyzeProductWithAI(file);
      if (res?.name && !res.name.includes('โปรดระบุชื่อ')) {
        setRegName(res.name);
        if (res.categoryId) setRegCategory(res.categoryId);
        if (res.unit) setRegUnit(res.unit);
        setLookupHint(
          res.aiEngine === 'gemini'
            ? 'AI Gemini อ่านชื่อสินค้าให้แล้ว — แตะราคาขายด้านบนได้เลย!'
            : 'อ่านชื่อจากฉลากด้วย OCR แล้ว (ใส่ Gemini API Key ในตั้งค่าร้านเพื่อความแม่นยำสูงสุด)'
        );
      } else {
        setLookupHint('อ่านชื่อจากภาพไม่ชัด สามารถแตะราคาขายได้เลย');
      }
    } catch {
      setLookupHint('อ่านรูปไม่สำเร็จ แตะราคาขายได้เลย');
    } finally {
      setAiReading(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleLinkExisting = (prod) => {
    const res = linkBarcodeToProduct(prod.id, barcode);
    if (!res.success) {
      alert(res.error || 'ผูกบาร์โค้ดไม่สำเร็จ');
      return;
    }
    addToCart(res.product || prod, { quantity: 1 });
    playScanBeep();
    onClose();
  };

  const linkableProducts = products
    .filter((p) => p.active !== false && !p.isWeighted)
    .filter((p) => {
      const q = linkSearch.trim().toLowerCase();
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || String(p.sellPrice).includes(q);
    })
    .slice(0, 15);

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
            <PlusCircle size={17} />
            <span>1. บันทึกใหม่ (1 แตะ)</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${activeTab === 'link' ? 'active' : ''}`}
            onClick={() => {
              playClickSound();
              setActiveTab('link');
            }}
          >
            <Link2 size={17} />
            <span>2. ผูกสินค้าเดิม (หลายกลิ่น/รส)</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${activeTab === 'temp' ? 'active' : ''}`}
            onClick={() => {
              playClickSound();
              setActiveTab('temp');
            }}
          >
            <ShoppingBag size={17} />
            <span>3. ขายชั่วคราว</span>
          </button>
        </div>

        {/* Tab 2: Link to Existing Product (Multi-Scent / Multi-Flavor Same Price) */}
        {activeTab === 'link' && (
          <div className="modal-form-body">
            <p className="helper-text text-muted">
              เหมาะกับน้ำยาปรับผ้านุ่มหลายกลิ่น หรือขนมหลายรสที่ราคาเท่ากัน — ผูกบาร์โค้ดนี้เข้ากับสินค้าเดิมได้เลย ไม่ต้องสร้างสินค้าซ้ำ!
            </p>
            <input
              type="text"
              className="form-control mb-3"
              placeholder="ค้นหาชื่อสินค้าเดิม หรือราคา เช่น น้ำยาปรับผ้านุ่ม, 20..."
              value={linkSearch}
              onChange={(e) => setLinkSearch(e.target.value)}
              autoFocus
            />
            <div className="flex flex-col gap-2 mb-3" style={{ maxHeight: 240, overflowY: 'auto' }}>
              {linkableProducts.length === 0 ? (
                <p className="text-sm text-muted text-center py-4">ไม่พบสินค้าเดิมที่ตรงกัน</p>
              ) : (
                linkableProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="fast-scan-row"
                    style={{ cursor: 'pointer', textAlign: 'left', width: '100%' }}
                    onClick={() => handleLinkExisting(p)}
                  >
                    <div className="min-w-0 flex-1">
                      <strong className="block text-sm truncate">{p.name}</strong>
                      <span className="text-xs text-muted">
                        ราคา {formatBaht(p.sellPrice)} · ผูกอยู่ {(p.aliasBarcodes?.length || 0) + 1} บาร์โค้ด
                      </span>
                    </div>
                    <span className="btn btn-primary btn-sm">ผูก + ลงบิล</span>
                  </button>
                ))
              )}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary w-full" onClick={onClose}>
                ปิด
              </button>
            </div>
          </div>
        )}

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

            {/* 1-Tap Quick Price Chips -> 1 second save without typing name! */}
            <div className="form-group">
              <label className="form-label">แตะราคาขายเพื่อบันทึกและลงบิลทันที (ไม่ต้องพิมพ์ชื่อก็ได้):</label>
              <div className="quick-price-chips">
                {QUICK_PRICES.map((pr) => (
                  <button
                    key={pr}
                    type="button"
                    className="quick-price-chip"
                    disabled={Boolean(duplicateMatch)}
                    onClick={() => commitRegisterWithPrice(pr)}
                  >
                    {pr}฿
                  </button>
                ))}
              </div>
            </div>

            <div className="form-row">
              <div className="form-group flex-1">
                <label className="form-label">หรือพิมพ์ราคาขายเอง (บาท) *:</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.25"
                  min="0.25"
                  className="form-control big-number-input highlight-cash"
                  value={regSellPrice}
                  onChange={(e) => setRegSellPrice(e.target.value)}
                  placeholder="เช่น 15"
                  autoFocus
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

            <div className="form-group">
              <label className="form-label">ชื่อสินค้า (ไม่บังคับ — ถ่ายรูปให้ AI อ่าน หรือกดพูดได้เลย):</label>
              <input
                ref={aiPhotoRef}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={handleAiPhotoRead}
              />
              <div className="flex gap-2 flex-wrap">
                <input
                  type="text"
                  className="form-control flex-1"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="เว้นว่างได้ ระบบตั้งชื่อตามราคาให้ก่อน"
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={aiReading}
                  onClick={() => aiPhotoRef.current?.click()}
                >
                  <Sparkles size={14} />
                  <span>{aiReading ? 'กำลังอ่าน...' : 'AI อ่านรูป'}</span>
                </button>
                {voiceSupported && (
                  <button
                    type="button"
                    className={`btn btn-sm ${isListeningVoice ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={handleVoiceName}
                  >
                    {isListeningVoice ? <MicOff size={15} /> : <Mic size={15} />}
                    <span>{isListeningVoice ? 'กำลังฟัง...' : 'พูดชื่อ'}</span>
                  </button>
                )}
              </div>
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
