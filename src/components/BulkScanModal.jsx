import React, { useState, useRef } from 'react';
import {
  Barcode,
  Camera,
  CheckCircle2,
  AlertCircle,
  X,
  Plus,
  Clock,
  Trash2,
  ArrowRight,
  Search,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { lookupBarcodeWaterfall } from '../services/productHub';
import { CameraScannerModal } from './CameraScannerModal';
import { playScanBeep, playClickSound, playErrorBuzz, playCashRegisterChime } from '../utils/sound';

export function BulkScanModal(props) {
  if (!props.isOpen) return null;
  return <BulkScanModalInner {...props} />;
}

function BulkScanModalInner({ onClose }) {
  const {
    products,
    categories,
    addProduct,
    incompleteQueue,
    addToIncompleteQueue,
    removeFromIncompleteQueue,
  } = useStore();

  const [tab, setTab] = useState('scan'); // 'scan' | 'queue'
  const [barcodeInput, setBarcodeInput] = useState('');
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);

  // Current scanned item state
  const [currentScan, setCurrentScan] = useState(null);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [categoryId, setCategoryId] = useState('cat_dry_food');
  const [unit, setUnit] = useState('ชิ้น');
  const [costPrice, setCostPrice] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [stock, setStock] = useState('12');
  const [image, setImage] = useState('');

  // Session stats & duplicate protection
  const [sessionCount, setSessionCount] = useState(0);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');
  const [editingQueueId, setEditingQueueId] = useState(null);

  const inputRef = useRef(null);

  const resetFormForNext = () => {
    setBarcodeInput('');
    setCurrentScan(null);
    setName('');
    setBrand('');
    setCostPrice('');
    setSellPrice('');
    setStock('12');
    setImage('');
    setEditingQueueId(null);
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleLookupCode = async (rawCode) => {
    const code = String(rawCode || barcodeInput).trim();
    if (!code) return;

    setWarning('');
    setNotice('');
    setLookingUp(true);

    try {
      const res = await lookupBarcodeWaterfall(code, products, { allowExternalApi: true });

      // Duplicate check against store products
      if (res.found && (res.source === 'store_product' || res.source === 'store_product_unit')) {
        playErrorBuzz();
        setWarning(`สินค้านี้มีอยู่ในร้านแล้ว: "${res.product.name}" (คงเหลือ ${res.product.stock} ${res.product.unit})`);
        setCurrentScan(null);
        setBarcodeInput('');
        setTimeout(() => inputRef.current?.focus(), 80);
        return;
      }

      playScanBeep();
      setCurrentScan({ barcode: code, lookup: res });

      if (res.found && res.globalProduct) {
        const gp = res.globalProduct;
        setName(gp.productNameTh || '');
        setBrand(gp.brand || '');
        setCategoryId(gp.category || 'cat_dry_food');
        setUnit(gp.unit || 'ชิ้น');
        setImage(gp.imageUrl || '');
        setNotice(`พบข้อมูลสินค้าจาก: ${res.sourceLabel}`);
      } else {
        setName('');
        setBrand('');
        setCategoryId('cat_dry_food');
        setUnit('ชิ้น');
        setImage('');
        setWarning('ยังไม่พบในฐานข้อมูล กรอกชื่อและราคา หรือกด "เก็บเข้าคิวรอเติมข้อมูล" แล้วสแกนชิ้นต่อไปได้เลย');
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleSaveAndContinue = (e) => {
    e.preventDefault();
    if (!currentScan?.barcode || !name.trim() || !sellPrice || Number(sellPrice) <= 0) {
      setWarning('กรุณากรอกชื่อสินค้าและราคาขายให้ครบก่อนบันทึก');
      return;
    }
    addProduct({
      name: name.trim(),
      barcode: currentScan.barcode,
      categoryId,
      unit: unit || 'ชิ้น',
      baseUnit: unit || 'ชิ้น',
      costPrice: Number(costPrice) || 0,
      sellPrice: Number(sellPrice),
      stock: Number(stock) || 0,
      minStockAlert: 5,
      image: image || '',
      type: unit === 'กก.' ? 'fresh' : 'packaged',
      isWeighted: unit === 'กก.',
    });

    if (editingQueueId) {
      removeFromIncompleteQueue(editingQueueId);
    }

    playCashRegisterChime();
    setSessionCount((c) => c + 1);
    setNotice(`บันทึก "${name.trim()}" แล้ว — พร้อมสแกนชิ้นถัดไป`);
    setWarning('');
    resetFormForNext();
  };

  const handleParkToQueue = () => {
    if (!currentScan?.barcode) return;
    playClickSound();
    const res = addToIncompleteQueue({
      barcode: currentScan.barcode,
      name: name.trim(),
      brand: brand.trim(),
      image,
    });
    if (!res.success) {
      setWarning(res.error);
      return;
    }
    setNotice(`เก็บบาร์โค้ด ${currentScan.barcode} เข้าคิวรอเติมข้อมูลแล้ว — สแกนชิ้นต่อไปได้เลย`);
    setWarning('');
    resetFormForNext();
  };

  const handleLoadFromQueue = (item) => {
    playClickSound();
    setTab('scan');
    setEditingQueueId(item.id);
    setBarcodeInput(item.barcode);
    setCurrentScan({ barcode: item.barcode, lookup: null });
    setName(item.name || '');
    setBrand(item.brand || '');
    setImage(item.image || '');
    setSellPrice('');
    setCostPrice('');
    setStock('12');
    setNotice(`กำลังเติมข้อมูลจากคิว: ${item.barcode}`);
    setWarning('');
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: '620px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <Barcode size={20} className="text-primary" />
            <div>
              <h3 className="modal-title">สแกนเพิ่มสินค้าต่อเนื่อง</h3>
              <p className="modal-subtitle">
                เพิ่มรอบนี้แล้ว {sessionCount} รายการ · คิวรอเติมข้อมูล {incompleteQueue.length} รายการ
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>
        </div>

        <div className="p-4">
          {/* Sub-tabs */}
          <div className="mode-toggle-group mb-3">
            <button
              type="button"
              className={`mode-btn ${tab === 'scan' ? 'active' : ''}`}
              onClick={() => setTab('scan')}
            >
              <Barcode size={16} />
              <span>สแกนต่อเนื่อง</span>
            </button>
            <button
              type="button"
              className={`mode-btn ${tab === 'queue' ? 'active' : ''}`}
              onClick={() => setTab('queue')}
            >
              <Clock size={16} />
              <span>คิวรอเติมข้อมูล ({incompleteQueue.length})</span>
            </button>
          </div>

          {notice && (
            <div className="inline-alert inline-alert-success mb-3">
              <CheckCircle2 size={16} />
              <span>{notice}</span>
            </div>
          )}
          {warning && (
            <div className="inline-alert inline-alert-warning mb-3">
              <AlertCircle size={16} />
              <span>{warning}</span>
            </div>
          )}

          {tab === 'scan' && (
            <div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleLookupCode(barcodeInput);
                }}
                className="flex gap-2 mb-3"
              >
                <div className="search-input-wrapper flex-1">
                  <Search size={16} className="input-icon" />
                  <input
                    ref={inputRef}
                    type="text"
                    className="form-control font-mono"
                    placeholder="ยิงบาร์โค้ดด้วยเครื่องยิง หรือพิมพ์รหัสแล้วกด Enter..."
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    autoFocus
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={lookingUp || !barcodeInput.trim()}>
                  {lookingUp ? 'กำลังหา...' : 'ค้นหา'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsCameraOpen(true)}
                  title="เปิดกล้องสแกน"
                >
                  <Camera size={17} />
                </button>
              </form>

              {currentScan && (
                <form onSubmit={handleSaveAndContinue} className="p-3 rounded-lg border bg-gray-50">
                  <div className="flex items-center gap-3 mb-3">
                    {image && (
                      <img
                        src={image}
                        alt={name || 'สินค้า'}
                        style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8, border: '1px solid #E5E7EB' }}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="block text-xs text-muted font-mono">บาร์โค้ด: {currentScan.barcode}</span>
                      {brand && <span className="text-xs text-muted">ยี่ห้อ: {brand}</span>}
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">ชื่อสินค้า *</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="เช่น น้ำดื่ม 600 มล."
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-row">
                    <div className="form-group flex-1">
                      <label className="form-label">ราคาทุน (บาท)</label>
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        className="form-control tabular-nums"
                        placeholder="0.00"
                        value={costPrice}
                        onChange={(e) => setCostPrice(e.target.value)}
                      />
                    </div>
                    <div className="form-group flex-1">
                      <label className="form-label">ราคาขาย (บาท) *</label>
                      <input
                        type="number"
                        step="0.25"
                        min="0.25"
                        className="form-control tabular-nums"
                        placeholder="0.00"
                        value={sellPrice}
                        onChange={(e) => setSellPrice(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-group" style={{ width: '100px' }}>
                      <label className="form-label">สต็อกตั้งต้น</label>
                      <input
                        type="number"
                        min="0"
                        className="form-control tabular-nums"
                        value={stock}
                        onChange={(e) => setStock(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group flex-1">
                      <label className="form-label">หมวดหมู่</label>
                      <select className="form-control" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group" style={{ width: '110px' }}>
                      <label className="form-label">หน่วยขาย</label>
                      <input type="text" className="form-control" value={unit} onChange={(e) => setUnit(e.target.value)} />
                    </div>
                  </div>

                  <div className="flex gap-2 mt-2 flex-wrap">
                    <button type="button" className="btn btn-secondary" onClick={handleParkToQueue}>
                      <Clock size={15} />
                      <span>เก็บเข้าคิวไว้กรอกทีหลัง</span>
                    </button>
                    <button type="submit" className="btn btn-primary flex-1">
                      <Plus size={16} />
                      <span>บันทึกแล้วสแกนต่อ</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {tab === 'queue' && (
            <div className="max-h-80 overflow-y-auto flex flex-col gap-2">
              {incompleteQueue.length === 0 ? (
                <p className="text-center text-sm text-muted py-6">
                  ยังไม่มีสินค้าค้างในคิว — สามารถสแกนบาร์โค้ดต่อเนื่องแล้วเก็บไว้เติมราคาภายหลังได้
                </p>
              ) : (
                incompleteQueue.map((item) => (
                  <div key={item.id} className="alert-item-card">
                    <div className="min-w-0 flex-1">
                      <strong className="block font-mono text-sm">{item.barcode}</strong>
                      <span className="block text-xs text-muted">{item.name || 'ยังไม่ระบุชื่อสินค้า'}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        onClick={() => handleLoadFromQueue(item)}
                      >
                        เติมข้อมูล
                      </button>
                      <button
                        type="button"
                        className="inv-icon-action danger"
                        onClick={() => removeFromIncompleteQueue(item.id)}
                        aria-label="ลบจากคิว"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      <CameraScannerModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onDetected={(code) => {
          setIsCameraOpen(false);
          setBarcodeInput(code);
          handleLookupCode(code);
        }}
      />
    </div>
  );
}
