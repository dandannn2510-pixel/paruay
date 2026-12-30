import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Search,
  Camera,
  Barcode,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  PauseCircle,
  CheckCircle2,
  Scale,
  ArrowRight,
  RotateCcw,
  Edit,
  Smartphone,
  Printer,
  Package,
  ScanBarcode,
  Calculator,
  ChevronDown,
  Undo2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useHardwareScanner } from '../hooks/useHardwareScanner';
import { WeightCalculatorModal } from '../components/WeightCalculatorModal';
import { CameraScannerModal } from '../components/CameraScannerModal';
import { FastScanCheckoutModal } from '../components/FastScanCheckoutModal';
import { RemoteScannerPairModal } from '../components/RemoteScannerPairModal';
import { UnregisteredItemModal } from '../components/UnregisteredItemModal';
import { PaymentModal } from '../components/PaymentModal';
import { ParkedBillsModal } from '../components/ParkedBillsModal';
import { EasyAddProductModal } from '../components/EasyAddProductModal';
import { TwoShotAddProductModal } from '../components/TwoShotAddProductModal';
import { QuickPriceModal } from '../components/QuickPriceModal';
import { ReceiptModal } from '../components/ReceiptModal';
import { BulkScanModal } from '../components/BulkScanModal';
import { getProductPhotoUrl, handleImageFallback } from '../utils/imageUtils';
import { playErrorBuzz, playClickSound, playCashRegisterChime, unlockAudio } from '../utils/sound';
import { bahtToSatang, formatSatang, formatStockBreakdown } from '../utils/money';
import {
  getOrCreatePairCode,
  generateNewPairCode,
  createScannerHost,
} from '../services/remoteScannerService';

import { hasPermission, PERMISSIONS } from '../utils/rbac';

export function PosView() {
  const {
    products,
    userRole,
    categories,
    cart,
    parkedBills,
    incompleteQueue,
    settings,
    setSettings,
    addToCart,
    updateCartItemQty,
    removeFromCart,
    clearCart,
    parkBill,
    checkoutSale,
    refundOrVoidSale,
    addProduct,
  } = useStore();

  const canEdit = hasPermission(userRole, PERMISSIONS.PRODUCT_CREATE_EDIT);
  const canRefund = hasPermission(userRole, PERMISSIONS.POS_REFUND_VOID);
  const stockTrackingOn = settings.stockTrackingEnabled !== false;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [quickFilter, setQuickFilter] = useState('all'); // 'all' | 'bestseller'
  const searchInputRef = useRef(null);

  // Modals
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isFastScanOpen, setIsFastScanOpen] = useState(false);
  const [isWeightModalOpen, setIsWeightModalOpen] = useState(false);
  const [selectedWeightProduct, setSelectedWeightProduct] = useState(null);
  const [isUnregisteredModalOpen, setIsUnregisteredModalOpen] = useState(false);
  const [unregisteredBarcode, setUnregisteredBarcode] = useState('');
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isParkedModalOpen, setIsParkedModalOpen] = useState(false);
  const [isEasyAddOpen, setIsEasyAddOpen] = useState(false);
  const [isTwoShotOpen, setIsTwoShotOpen] = useState(false);
  const [isBulkScanOpen, setIsBulkScanOpen] = useState(false);
  const [isQuickCalcOpen, setIsQuickCalcOpen] = useState(false);
  const [quickCalcPrice, setQuickCalcPrice] = useState('');
  const [quickCalcLabel, setQuickCalcLabel] = useState('สินค้าทั่วไป');
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const [qtyPickerCartId, setQtyPickerCartId] = useState(null);
  const [editingPriceProduct, setEditingPriceProduct] = useState(null);
  const [receiptSale, setReceiptSale] = useState(null);
  const [checkoutSuccessToast, setCheckoutSuccessToast] = useState(null);
  const [voidNotice, setVoidNotice] = useState('');

  // Remote Handheld Scanner (stays alive after closing QR modal; never torn down on scan/cart updates!)
  const [pairCode, setPairCode] = useState(getOrCreatePairCode);
  const [isRemotePairModalOpen, setIsRemotePairModalOpen] = useState(false);
  const [isRemoteHostEnabled, setIsRemoteHostEnabled] = useState(false);
  const [remoteChannelState, setRemoteChannelState] = useState('idle'); // 'idle' | 'connecting' | 'ready' | 'error' | 'unavailable'
  const [remoteClientStatus, setRemoteClientStatus] = useState({ connected: false, count: 0, deviceName: '' });
  const [recentRemoteScans, setRecentRemoteScans] = useState([]);
  const hostServiceRef = useRef(null);

  // Mobile cart bottom sheet
  const [isMobileCartExpanded, setIsMobileCartExpanded] = useState(false);

  const cartSubtotalSatang = cart.reduce(
    (sum, item) => sum + (item?.subtotalSatang ?? bahtToSatang(item?.subtotal || 0)),
    0
  );
  const cartTotalUnits = cart.reduce(
    (sum, item) => sum + (item?.isWeighted ? 1 : Number(item?.qty) || 1),
    0
  );
  const cartTotalBaseStock = cart.reduce(
    (sum, item) => sum + (item?.isWeighted ? 0 : Number(item?.qtyBaseDeducted ?? item?.qty ?? 1)),
    0
  );

  // Barcode scan handler (checks BOTH base barcode AND pack/unit barcodes!)
  const handleBarcodeScanned = useCallback(
    (scannedCode) => {
      if (!scannedCode) return;
      const cleanCode = String(scannedCode).trim();

      for (const p of products) {
        if (p.active === false) continue;
        if (
          String(p.barcode || '').trim() === cleanCode ||
          (Array.isArray(p.aliasBarcodes) && p.aliasBarcodes.some((b) => String(b || '').trim() === cleanCode))
        ) {
          if (p.isWeighted || p.type === 'fresh' || p.type === 'raw_bulk') {
            setSelectedWeightProduct(p);
            setIsWeightModalOpen(true);
          } else {
            addToCart(p, { quantity: 1 });
          }
          return;
        }
        if (Array.isArray(p.units)) {
          const matchedUnit = p.units.find((u) => String(u.barcode || '').trim() === cleanCode);
          if (matchedUnit) {
            addToCart(p, { quantity: 1, selectedUnit: matchedUnit });
            return;
          }
        }
      }

      playErrorBuzz();
      setUnregisteredBarcode(cleanCode);
      setIsUnregisteredModalOpen(true);
    },
    [products, addToCart]
  );

  // Keyboard shortcuts: F2 search, F4 park bill, F9 checkout
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F4' && cart.length > 0) {
        e.preventDefault();
        parkBill();
      } else if (e.key === 'F9' && cart.length > 0) {
        e.preventDefault();
        setIsPaymentModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cart.length, parkBill]);

  // Keep latest POS state in a ref so the Remote Scanner Host channel NEVER tears down on scan or cart changes!
  const latestRemotePosRef = useRef({ products, cartTotalUnits, handleBarcodeScanned });
  latestRemotePosRef.current = { products, cartTotalUnits, handleBarcodeScanned };

  // Remote Scanner Host Bridge — stays active while enabled (even after closing QR modal)
  useEffect(() => {
    if (!isRemoteHostEnabled) {
      setRemoteChannelState('idle');
      setRemoteClientStatus({ connected: false, count: 0, deviceName: '' });
      return undefined;
    }

    const host = createScannerHost({
      pairCode,
      hostName: settings.shopName ? `จอขาย ${settings.shopName}` : 'หน้าจอขาย (POS)',
      onChannelStateChange: (st) => setRemoteChannelState(st),
      onClientStatusChange: (status) => setRemoteClientStatus(status),
      onBarcodeReceived: (scannedCode) => {
        const clean = String(scannedCode).trim();
        const { products: liveProducts, cartTotalUnits: liveUnits, handleBarcodeScanned: liveScan } =
          latestRemotePosRef.current;

        let matched = null;
        let matchedUnitPrice = 0;
        for (const p of liveProducts) {
          if (p.active === false) continue;
          if (
            String(p.barcode || '').trim() === clean ||
            (Array.isArray(p.aliasBarcodes) && p.aliasBarcodes.some((b) => String(b || '').trim() === clean))
          ) {
            matched = p;
            matchedUnitPrice = Number(p.sellPrice) || 0;
            break;
          }
          if (Array.isArray(p.units)) {
            const u = p.units.find((unitItem) => String(unitItem.barcode || '').trim() === clean);
            if (u) {
              matched = p;
              matchedUnitPrice = Number(u.sellPrice) || Number(p.sellPrice) || 0;
              break;
            }
          }
        }

        liveScan(clean);
        const timeStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        setRecentRemoteScans((prev) => [
          {
            barcode: clean,
            productName: matched?.name || 'ยังไม่พบในร้าน (เปิดหน้าเพิ่มด่วนแล้ว)',
            price: matchedUnitPrice,
            time: timeStr,
          },
          ...prev.slice(0, 19),
        ]);
        return {
          found: Boolean(matched),
          productName: matched?.name || 'ยังไม่พบในร้าน — ดูที่จอขาย',
          price: matchedUnitPrice,
          cartCount: liveUnits + 1,
        };
      },
    });
    hostServiceRef.current = host;
    return () => {
      if (hostServiceRef.current) {
        hostServiceRef.current.destroy();
        hostServiceRef.current = null;
      }
    };
  }, [isRemoteHostEnabled, pairCode, settings.shopName]);

  useHardwareScanner((code) => handleBarcodeScanned(code));

  const handleProductClick = (product, selectedUnit = null) => {
    playClickSound();
    if (!selectedUnit && (product.isWeighted || product.type === 'fresh' || product.type === 'raw_bulk')) {
      setSelectedWeightProduct(product);
      setIsWeightModalOpen(true);
    } else {
      addToCart(product, { quantity: 1, selectedUnit });
    }
  };

  const filteredProducts = products.filter((p) => {
    if (p.active === false) return false;
    const matchesCategory = selectedCategory === 'all' || p.categoryId === selectedCategory;
    const matchesQuick = quickFilter === 'all' || Boolean(p.isBestSeller);
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.barcode && String(p.barcode).toLowerCase().includes(q)) ||
      (Array.isArray(p.aliasBarcodes) && p.aliasBarcodes.some((b) => String(b || '').toLowerCase().includes(q))) ||
      (Array.isArray(p.units) && p.units.some((u) => String(u.barcode || '').toLowerCase().includes(q)));
    return matchesCategory && matchesQuick && matchesSearch;
  });

  const handleCompleteSale = async (paymentData) => {
    const saleResult = await checkoutSale(paymentData);
    if (saleResult) {
      playCashRegisterChime();
      setCheckoutSuccessToast({
        sale: saleResult,
        billNumber: saleResult.billNumber,
        totalSatang: saleResult.totalSatang ?? bahtToSatang(saleResult.total),
        changeSatang: saleResult.changeSatang ?? bahtToSatang(saleResult.change || 0),
        paymentMethod: saleResult.paymentMethod,
      });
      setIsMobileCartExpanded(false);
      setTimeout(() => setCheckoutSuccessToast(null), 12000);
    }
    return saleResult;
  };

  const handleQuickUndoLastSale = () => {
    if (!checkoutSuccessToast?.sale?.id) return;
    if (!window.confirm(`ยืนยันยกเลิกบิล ${checkoutSuccessToast.billNumber} (${formatSatang(checkoutSuccessToast.totalSatang)} ฿)?`)) {
      return;
    }
    const res = refundOrVoidSale({
      saleId: checkoutSuccessToast.sale.id,
      mode: 'voided',
      reason: 'ยกเลิกบิลด่วนจากหน้าขาย',
      restockItems: stockTrackingOn,
    });
    if (res?.success) {
      setCheckoutSuccessToast(null);
      setVoidNotice(`ยกเลิกบิล ${checkoutSuccessToast.billNumber} เรียบร้อยแล้ว`);
      setTimeout(() => setVoidNotice(''), 3500);
    }
  };

  const handleQuickCalcAdd = (priceValue, labelOverride = null) => {
    const p = parseFloat(priceValue);
    if (!Number.isFinite(p) || p <= 0) return;
    playClickSound();
    addToCart(null, {
      isUnregistered: true,
      customName: labelOverride || quickCalcLabel || 'สินค้าทั่วไป',
      customPrice: p,
      customCost: 0,
      quantity: 1,
      barcode: 'QUICK_PRICE',
    });
    setQuickCalcPrice('');
  };

  return (
    <div className="pos-layout">
      {voidNotice && (
        <div className="floating-sale-toast" style={{ background: '#334155' }}>
          <CheckCircle2 size={20} />
          <div className="toast-content flex-1">
            <h4 className="font-bold">{voidNotice}</h4>
          </div>
        </div>
      )}

      {checkoutSuccessToast && (
        <div className="floating-sale-toast">
          <CheckCircle2 size={22} />
          <div className="toast-content flex-1">
            <h4 className="font-bold">
              {checkoutSuccessToast.paymentMethod === 'credit' ? 'ลงบัญชีเชื่อแล้ว' : 'บันทึกบิลในเครื่องแล้ว'}
            </h4>
            <p className="text-xs tabular-nums">
              ยอด {formatSatang(checkoutSuccessToast.totalSatang)} บาท
              {checkoutSuccessToast.changeSatang > 0 && ` · เงินทอน ${formatSatang(checkoutSuccessToast.changeSatang)} ฿`}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {canRefund && <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleQuickUndoLastSale}
              title="ยกเลิกบิลที่เพิ่งบันทึกเมื่อกี้ทันที"
            >
              <Undo2 size={14} />
              <span>ยกเลิกบิลนี้</span>
            </button>}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setReceiptSale(checkoutSuccessToast.sale);
                setCheckoutSuccessToast(null);
              }}
            >
              <Printer size={14} />
              <span>ใบเสร็จ</span>
            </button>
          </div>
        </div>
      )}

      {/* LEFT: Catalog & Scanner */}
      <div className="pos-catalog-panel">
        <div className="pos-top-bar">
          <div className="search-and-scan-group">
            <div className="pos-search-wrapper">
              <Search className="search-icon" size={18} />
              <input
                ref={searchInputRef}
                type="text"
                className="pos-search-input"
                aria-label="ค้นหาชื่อสินค้าหรือบาร์โค้ด" placeholder="ค้นหาสินค้าหรือบาร์โค้ด"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim()) {
                    handleBarcodeScanned(searchQuery.trim());
                    setSearchQuery('');
                  }
                }}
              />
              {searchQuery && (
                <button type="button" className="clear-search-btn" onClick={() => setSearchQuery('')} aria-label="ล้างคำค้น">
                  X
                </button>
              )}
            </div>

            <button
              type="button"
              className="btn btn-primary btn-pos-tool"
              onClick={() => {
                unlockAudio();
                playClickSound();
                setIsFastScanOpen(true);
              }}
              title="สแกนคิดเงินเร็ว (สแกน -> ตรวจบิล -> รับเงิน)"
            >
              <ScanBarcode size={18} />
              <span className="btn-text-responsive">สแกนคิดเงิน</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-pos-tool"
              onClick={() => {
                playClickSound();
                setIsQuickCalcOpen(true);
              }}
              title="กดราคาด่วนสำหรับสินค้าไม่มีบาร์โค้ด (เช่น น้ำแข็ง ผักกำ ขนม)"
            >
              <Calculator size={17} />
              <span className="btn-text-responsive">กดราคาด่วน</span>
            </button>

            <div className="pos-tools-dropdown-wrap">
              <button
                type="button"
                className="btn btn-secondary btn-pos-tool"
                onClick={() => {
                  playClickSound();
                  setIsToolsMenuOpen((v) => !v);
                }}
              >
                <Plus size={17} />
                <span className="btn-text-responsive">
                  {canEdit ? 'เพิ่มของ' : 'เครื่องมือ'}{canEdit && incompleteQueue.length > 0 ? ` (${incompleteQueue.length})` : ''}
                </span>
                <ChevronDown size={14} />
              </button>

              {isToolsMenuOpen && (
                <div className="pos-tools-menu" onClick={() => setIsToolsMenuOpen(false)}>
                  {canEdit && <><button type="button" className="pos-tools-item" onClick={() => setIsEasyAddOpen(true)}>
                    <Plus size={15} />
                    <span>เพิ่มสินค้าใหม่เข้าร้าน</span>
                  </button>
                  <button type="button" className="pos-tools-item" onClick={() => setIsBulkScanOpen(true)}>
                    <Barcode size={15} />
                    <span>สแกนเพิ่มสินค้าต่อเนื่อง{incompleteQueue.length > 0 ? ` (${incompleteQueue.length})` : ''}</span>
                  </button>
                  <button type="button" className="pos-tools-item" onClick={() => setIsTwoShotOpen(true)}>
                    <Camera size={15} />
                    <span>ถ่ายฉลากและบาร์โค้ด</span>
                  </button></>}
                  <button
                    type="button"
                    className="pos-tools-item"
                    onClick={() => {
                      setIsRemoteHostEnabled(true);
                      setIsRemotePairModalOpen(true);
                    }}
                  >
                    <Smartphone size={15} />
                    <span>
                      {remoteClientStatus.connected
                        ? `มือถือสแกน: เชื่อมแล้ว (${pairCode})`
                        : 'ต่อมือถือเป็นปืนสแกนไร้สาย'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="pos-tools-item"
                    onClick={() => {
                      unlockAudio();
                      setIsCameraOpen(true);
                    }}
                  >
                    <Camera size={15} />
                    <span>กล้องสแกนแบบยิงลงบิลตรง</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {isRemoteHostEnabled && (
            <button
              type="button"
              className="badge-btn"
              style={{
                background: remoteClientStatus.connected ? '#ECFDF5' : '#FFFBEB',
                color: remoteClientStatus.connected ? '#047857' : '#B45309',
                border: `1px solid ${remoteClientStatus.connected ? '#A7F3D0' : '#FDE68A'}`,
              }}
              onClick={() => setIsRemotePairModalOpen(true)}
              title="ดูสถานะและ QR เชื่อมต่อปืนสแกนมือถือ"
            >
              <Smartphone size={14} />
              <span>
                {remoteClientStatus.connected
                  ? `ปืนมือถือพร้อม (${pairCode})`
                  : `รอปืนมือถือ (${pairCode})`}
              </span>
            </button>
          )}

          {parkedBills.length > 0 && (
            <button type="button" className="badge-btn badge-parked" onClick={() => setIsParkedModalOpen(true)}>
              <PauseCircle size={15} />
              <span>บิลพัก ({parkedBills.length})</span>
            </button>
          )}
        </div>

        {/* Category Strip */}
        <div className="category-scroll-bar">
          <button
            type="button"
            className={`cat-pill ${selectedCategory === 'all' && quickFilter === 'all' ? 'active' : ''}`}
            onClick={() => { setSelectedCategory('all'); setQuickFilter('all'); }}
          >
            ทั้งหมด ({products.filter((p) => p.active !== false).length})
          </button>
          <button
            type="button"
            className={`cat-pill ${quickFilter === 'bestseller' ? 'active' : ''}`}
            onClick={() => { setSelectedCategory('all'); setQuickFilter('bestseller'); }}
          >
            ขายประจำ
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`cat-pill ${selectedCategory === cat.id ? 'active' : ''}`}
              onClick={() => { setSelectedCategory(cat.id); setQuickFilter('all'); }}
            >
              {cat.name}
            </button>
          ))}
          {hasPermission(userRole, PERMISSIONS.SETTINGS_MANAGE) && <button
            type="button"
            className={`pos-mode-pill ${!stockTrackingOn ? 'is-pos-only' : ''}`}
            onClick={() => {
              playClickSound();
              setSettings((prev) => ({
                ...prev,
                stockTrackingEnabled: prev.stockTrackingEnabled === false ? true : false,
              }));
            }}
            title="สลับระหว่างโหมดคุมสต็อก กับ โหมดคิดเงินอย่างเดียว (ไม่นับชิ้น)"
          >
            <span>{stockTrackingOn ? 'โหมด: คุมสต็อก' : 'โหมด: คิดเงินอย่างเดียว (ไม่คุมสต็อก)'}</span>
          </button>}
        </div>

        {/* Product Grid */}
        <div className="product-grid-container">
          {filteredProducts.length === 0 ? (
            <div className="empty-catalog-message">
              <Barcode size={40} className="text-muted" />
              <p>{searchQuery ? `ยังไม่มีสินค้า "${searchQuery}" เพิ่มเข้าร้านเลยไหม?` : 'ยังไม่มีสินค้าในหมวดนี้'}</p>
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setUnregisteredBarcode(searchQuery);
                    setIsUnregisteredModalOpen(true);
                  }}
                >
                  เพิ่มหรือขายรายการนี้
                </button>
              </div>
            </div>
          ) : (
            <div className="product-cards-grid">
              {filteredProducts.map((p) => {
                const isFresh = p.isWeighted || p.type === 'fresh' || p.type === 'raw_bulk';
                const isLowStock = stockTrackingOn && Number(p.stock) <= Number(p.minStockAlert || 5);
                const isOutOfStock = stockTrackingOn && Number(p.stock) <= 0;
                const firstPack = Array.isArray(p.units) && p.units.length > 0 ? p.units[0] : null;

                return (
                  <div
                    key={p.id}
                    className={`product-pos-card ${isOutOfStock ? 'out-of-stock' : ''}`}
                  >
                    <button type="button" className="select-product" onClick={() => handleProductClick(p)}
                      aria-label={'เลือก ' + p.name + ' ' + p.sellPrice + ' บาทต่อ' + p.unit} />
                    <div className="card-image-wrap">
                      <img
                        src={getProductPhotoUrl(p)}
                        alt={p.name}
                        className="product-card-photo"
                        loading="lazy"
                        onError={(e) => handleImageFallback(e, p.categoryId)}
                      />
                      <div className="badge-group-overlay">
                        {isFresh && (
                          <span className="badge-tag tag-scale">
                            <Scale size={11} /> ชั่ง นน.
                          </span>
                        )}
                        {isOutOfStock ? (
                          <span className="badge-tag tag-out">หมด</span>
                        ) : isLowStock ? (
                          <span className="badge-tag tag-low">ใกล้หมด</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="card-info">
                      <h4 className="prod-name" title={p.name}>{p.name}</h4>
                      <div className="prod-price-row">
                        <span className="prod-price tabular-nums">
                          {Number(p.sellPrice || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                          <small className="unit-label"> ฿/{p.unit}</small>
                        </span>
                        {canEdit && <button
                          type="button"
                          className="btn-quick-price-edit"
                          aria-label={'แก้ราคา ' + p.name} title="แก้ราคาเร็ว"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingPriceProduct(p);
                          }}
                        >
                          <Edit size={12} />
                        </button>}
                      </div>

                      {stockTrackingOn && (() => {
                        const sb = formatStockBreakdown(
                          p.stock,
                          p.baseUnit || p.unit,
                          firstPack?.unitName,
                          firstPack?.conversionRate
                        );
                        return (
                          <div className="prod-stock-hint tabular-nums">
                            <span className="block">{sb.primary}</span>
                            {sb.breakdown && (
                              <span className="block text-xs text-muted">{sb.breakdown}</span>
                            )}
                          </div>
                        );
                      })()}

                      {firstPack && (
                        <button
                          type="button"
                          className="btn-sell-pack-chip"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleProductClick(p, firstPack);
                          }}
                        >
                          <Package size={11} />
                          <span>ขาย {firstPack.unitName} ({firstPack.sellPrice}฿)</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT / MOBILE BOTTOM SHEET: Cart & Checkout */}
      <div className={`pos-cart-panel ${isMobileCartExpanded ? 'mobile-expanded' : ''}`}>
        <div className="cart-header">
          <div className="cart-header-title">
            <ShoppingCart size={18} className="text-primary" />
            <div>
              <h3>รายการในบิล ({cart.length} รายการ)</h3>
              {cart.length > 0 && (
                <span className="block text-xs text-muted tabular-nums">
                  {cartTotalUnits} หน่วยขาย{stockTrackingOn && cartTotalBaseStock > 0 ? ` · ตัดสต็อก ${cartTotalBaseStock} หน่วย` : ''}
                </span>
              )}
            </div>
          </div>
          <div className="cart-header-actions">
            {cart.length > 0 && (
              <>
                <button type="button" className="cart-mini-action text-warning" onClick={() => { parkBill(); setIsMobileCartExpanded(false); }} title="พักบิล (F4)">
                  <PauseCircle size={15} />
                  <span>พักบิล</span>
                </button>
                <button
                  type="button"
                  className="cart-mini-action text-danger"
                  onClick={() => { if (window.confirm('ล้างรายการในบิลทั้งหมด?')) clearCart(); }}
                >
                  <RotateCcw size={15} />
                  <span>ล้าง</span>
                </button>
              </>
            )}
            <button
              type="button"
              className="mobile-cart-toggle-btn"
              onClick={() => setIsMobileCartExpanded((v) => !v)}
            >
              {isMobileCartExpanded ? 'ซ่อนรายการ' : `ดูบิล (${cart.length})`}
            </button>
          </div>
        </div>

        <div className="cart-items-scroll">
          {cart.length === 0 ? (
            <div className="cart-empty-state">
              <ShoppingCart size={34} className="text-muted" />
              <p>บิลใหม่</p>
              <small className="text-muted">แตะสินค้าหรือสแกนบาร์โค้ดเพื่อเพิ่มลงบิล</small>
            </div>
          ) : (
            <div className="cart-items-list">
              {cart.map((item) => (
                <div key={item.cartItemId} className="cart-row-item">
                  <div className="cart-row-info">
                    <div className="cart-item-title-line">
                      <span className="item-name font-medium">{item.name}</span>
                      {item.isUnregistered && <span className="badge-tag tag-unreg">นอกคลัง</span>}
                      {item.isWeighted && <span className="badge-tag tag-scale">ชั่ง นน.</span>}
                    </div>
                    <div className="cart-item-price-unit text-muted tabular-nums">
                      @{Number(item.sellPrice || 0).toFixed(2)} ฿/{item.unit}
                      {stockTrackingOn && item.conversionRate > 1 && ` (ตัดสต็อก ${item.qtyBaseDeducted} ${item.baseUnit})`}
                    </div>
                  </div>

                  <div className="cart-row-controls">
                    {item.isWeighted ? (
                      <span className="weighted-qty font-bold tabular-nums">
                        {Number(item.qty).toFixed(4).replace(/0$/, '')} {item.unit}
                      </span>
                    ) : (
                      <div className="discrete-qty-stepper">
                        <button type="button" className="qty-btn" onClick={() => updateCartItemQty(item.cartItemId, item.qty - 1)} aria-label="ลดจำนวน">
                          <Minus size={14} />
                        </button>
                        <button
                          type="button"
                          className="qty-number qty-tap-btn font-bold tabular-nums"
                          title="แตะเพื่อเลือกจำนวนด่วน (2, 3, 5, 6, 10, 12)"
                          onClick={() => setQtyPickerCartId((prev) => (prev === item.cartItemId ? null : item.cartItemId))}
                        >
                          {item.qty}
                        </button>
                        <button type="button" className="qty-btn" onClick={() => updateCartItemQty(item.cartItemId, item.qty + 1)} aria-label="เพิ่มจำนวน">
                          <Plus size={14} />
                        </button>
                      </div>
                    )}

                    <div className="cart-row-subtotal">
                      <span className="subtotal-amount font-bold tabular-nums">
                        {formatSatang(item.subtotalSatang ?? bahtToSatang(item.subtotal))} ฿
                      </span>
                    </div>

                    <button type="button" className="cart-item-delete-btn" onClick={() => removeFromCart(item.cartItemId)} aria-label="ลบรายการ">
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {qtyPickerCartId === item.cartItemId && !item.isWeighted && (
                    <div className="qty-quick-strip">
                      {[2, 3, 4, 5, 6, 10, 12].map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`qty-quick-chip ${item.qty === n ? 'active' : ''}`}
                          onClick={() => {
                            playClickSound();
                            updateCartItemQty(item.cartItemId, n);
                            setQtyPickerCartId(null);
                          }}
                        >
                          x{n}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="cart-checkout-footer">
          <div className="cart-summary-line">
            <span className="summary-label">ยอดรวม</span>
            <div className="summary-total-val tabular-nums">
              <span className="amount-highlight">{formatSatang(cartSubtotalSatang)}</span>
              <span className="curr"> บาท</span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-checkout-giant"
            disabled={cart.length === 0}
            onClick={() => {
              playClickSound();
              setIsPaymentModalOpen(true);
            }}
          >
            <span>เก็บเงิน (F9)</span>
            <span className="checkout-total-pill tabular-nums">{formatSatang(cartSubtotalSatang)} ฿</span>
            <ArrowRight size={20} />
          </button>
        </div>
      </div>

      {/* Modals */}
      <WeightCalculatorModal
        product={selectedWeightProduct}
        isOpen={isWeightModalOpen}
        onClose={() => { setIsWeightModalOpen(false); setSelectedWeightProduct(null); }}
        onConfirm={(payload) => addToCart(payload.product, { weightInKg: payload.weightInKg, priceTarget: payload.priceTarget })}
      />
      <CameraScannerModal isOpen={isCameraOpen} onClose={() => setIsCameraOpen(false)} onDetected={handleBarcodeScanned} />
      <FastScanCheckoutModal
        isOpen={isFastScanOpen}
        onClose={() => setIsFastScanOpen(false)}
        onProceedToPayment={() => setIsPaymentModalOpen(true)}
      />
      <UnregisteredItemModal
        isOpen={isUnregisteredModalOpen}
        barcode={unregisteredBarcode}
        onClose={() => { setIsUnregisteredModalOpen(false); setUnregisteredBarcode(''); }}
        onQuickSale={(saleData) => addToCart(null, { isUnregistered: true, ...saleData })}
        onRegisterNew={(productData) => { const p = addProduct(productData); if (p) addToCart(p, { quantity: 1 }); }}
      />
      <PaymentModal isOpen={isPaymentModalOpen} onClose={() => setIsPaymentModalOpen(false)} onCompleteSale={handleCompleteSale} />
      <ParkedBillsModal isOpen={isParkedModalOpen} onClose={() => setIsParkedModalOpen(false)} />
      <EasyAddProductModal isOpen={isEasyAddOpen} onClose={() => setIsEasyAddOpen(false)} onOpenTwoShot={() => setIsTwoShotOpen(true)} />
      <TwoShotAddProductModal
        isOpen={isTwoShotOpen}
        onClose={() => setIsTwoShotOpen(false)}
        onProductCreated={(newProd) => { if (newProd && !newProd.isWeighted) addToCart(newProd, { quantity: 1 }); }}
      />
      <QuickPriceModal product={editingPriceProduct} isOpen={Boolean(editingPriceProduct)} onClose={() => setEditingPriceProduct(null)} />
      <RemoteScannerPairModal
        isOpen={isRemotePairModalOpen}
        onClose={() => setIsRemotePairModalOpen(false)}
        pairCode={pairCode}
        channelState={remoteChannelState}
        onGenerateNewCode={() => setPairCode(generateNewPairCode())}
        onDisconnectHost={() => {
          setIsRemoteHostEnabled(false);
          setIsRemotePairModalOpen(false);
        }}
        clientStatus={remoteClientStatus}
        recentRemoteScans={recentRemoteScans}
      />
      <ReceiptModal sale={receiptSale} isOpen={Boolean(receiptSale)} onClose={() => setReceiptSale(null)} />
      <BulkScanModal isOpen={isBulkScanOpen} onClose={() => setIsBulkScanOpen(false)} />

      {/* 1-Second Quick-Price Calculator for Non-Barcode Items (น้ำแข็ง, ผักกำ, ขนมซอง 5฿) */}
      {isQuickCalcOpen && (
        <div className="modal-overlay" onClick={() => setIsQuickCalcOpen(false)}>
          <div className="modal-content" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="header-info">
                <Calculator size={20} className="text-primary" />
                <div>
                  <h3 className="modal-title">กดราคาด่วน (สินค้าไม่มีบาร์โค้ด)</h3>
                  <p className="modal-subtitle">แตะราคา 1 ที ลงบิลทันทีเหมือนเครื่องคิดเลข</p>
                </div>
              </div>
              <button type="button" className="icon-btn close-btn" onClick={() => setIsQuickCalcOpen(false)} aria-label="ปิด">
                <X size={20} />
              </button>
            </div>
            <div className="modal-form-body">
              <div className="flex flex-wrap gap-1 mb-3">
                {['สินค้าทั่วไป', 'น้ำแข็ง', 'ผัก/ผลไม้', 'ขนม', 'ของแบ่งขาย', 'ถุงหิ้ว'].map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    className={`quick-label-chip ${quickCalcLabel === lbl ? 'active' : ''}`}
                    onClick={() => setQuickCalcLabel(lbl)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="quick-price-chips mb-3">
                {[2, 5, 7, 10, 12, 15, 20, 25, 30, 35, 40, 50].map((pr) => (
                  <button
                    key={pr}
                    type="button"
                    className="quick-price-chip"
                    onClick={() => handleQuickCalcAdd(pr)}
                  >
                    +{pr}฿
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleQuickCalcAdd(quickCalcPrice);
                }}
                className="flex gap-2 mb-3"
              >
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.25"
                  min="0.25"
                  className="form-control highlight-cash font-bold flex-1"
                  placeholder="หรือพิมพ์ราคาอื่นแล้วกด Enter..."
                  value={quickCalcPrice}
                  onChange={(e) => setQuickCalcPrice(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="btn btn-primary" disabled={!quickCalcPrice}>
                  ลงบิล
                </button>
              </form>
              <div className="flex justify-between items-center pt-2 border-t text-sm">
                <span>ในบิลตอนนี้: <strong>{cart.length} รายการ ({formatSatang(cartSubtotalSatang)} ฿)</strong></span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIsQuickCalcOpen(false)}>
                  เสร็จสิ้น
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
