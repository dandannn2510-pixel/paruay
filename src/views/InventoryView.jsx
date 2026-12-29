import React, { useState } from 'react';
import {
  Package,
  Search,
  Printer,
  Edit,
  DollarSign,
  AlertTriangle,
  History,
  Scale,
  Plus,
  Minus,
  LayoutGrid,
  List,
  Camera,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  X,
  ScanBarcode,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BarcodeStickerModal } from '../components/BarcodeStickerModal';
import { EasyAddProductModal } from '../components/EasyAddProductModal';
import { TwoShotAddProductModal } from '../components/TwoShotAddProductModal';
import { BulkScanModal } from '../components/BulkScanModal';
import { QuickPriceModal } from '../components/QuickPriceModal';
import { ProductEditModal } from '../components/ProductEditModal';
import { ProductThumbnail } from '../components/ProductThumbnail';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { playClickSound } from '../utils/sound';
import { formatBaht } from '../utils/money';

export function InventoryView({ onNavigate }) {
  const {
    products,
    categories,
    stockMovements,
    incompleteQueue,
    adjustStock,
    toggleProductActive,
  } = useStore();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewMode, setViewMode] = useState('card');
  const [isEasyAddOpen, setIsEasyAddOpen] = useState(false);
  const [isTwoShotOpen, setIsTwoShotOpen] = useState(false);
  const [isBulkScanOpen, setIsBulkScanOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [stickerProduct, setStickerProduct] = useState(null);
  const [editingPriceProduct, setEditingPriceProduct] = useState(null);
  const [deleteConfirmProduct, setDeleteConfirmProduct] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [viewHistoryProduct, setViewHistoryProduct] = useState(null);

  const totalActive = products.filter((p) => p.active !== false).length;
  const lowOrOutCount = products.filter(
    (p) => p.active !== false && (Number(p.stock) || 0) <= (Number(p.minStockAlert) || 5)
  ).length;
  const totalDiscontinued = products.filter((p) => p.active === false).length;
  const needsNameCount = products.filter((p) => p.active !== false && Boolean(p.needsNameUpdate)).length;
  const totalStockRetailValue = products
    .filter((p) => p.active !== false)
    .reduce((sum, p) => sum + (Number(p.sellPrice) || 0) * (Number(p.stock) || 0), 0);

  const filteredProducts = products.filter((p) => {
    const q = search.toLowerCase().trim();
    const matchSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.barcode && String(p.barcode).toLowerCase().includes(q)) ||
      (Array.isArray(p.aliasBarcodes) && p.aliasBarcodes.some((b) => String(b || '').toLowerCase().includes(q)));
    const matchCategory = categoryFilter === 'all' || p.categoryId === categoryFilter;

    let matchStatus = true;
    const stockVal = Number(p.stock) || 0;
    const minAlert = Number(p.minStockAlert) || 5;

    if (statusFilter === 'out') matchStatus = p.active !== false && stockVal <= 0;
    else if (statusFilter === 'low') matchStatus = p.active !== false && stockVal > 0 && stockVal <= minAlert;
    else if (statusFilter === 'normal') matchStatus = p.active !== false && stockVal > minAlert;
    else if (statusFilter === 'needs_name') matchStatus = p.active !== false && Boolean(p.needsNameUpdate);
    else if (statusFilter === 'discontinued') matchStatus = p.active === false;
    else if (statusFilter === 'all') matchStatus = p.active !== false;

    return matchSearch && matchCategory && matchStatus;
  });

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  const handleQuickStockStep = (p, delta) => {
    playClickSound();
    const current = Number(p.stock) || 0;
    const nextVal = Math.max(0, Number((current + delta).toFixed(4).replace(/0$/, '')));
    adjustStock({
      productId: p.id,
      countedStock: nextVal,
      reason: delta > 0 ? 'ปรับเพิ่มสต็อกด่วน' : 'ปรับลดสต็อกด่วน',
    });
  };

  const handleToggleActive = (p) => {
    playClickSound();
    const nextActive = toggleProductActive(p.id);
    showToast(
      nextActive
        ? `เปิดขาย "${p.name}" อีกครั้งแล้ว`
        : `พักการขาย "${p.name}" แล้ว`
    );
  };

  return (
    <div className="inventory-layout">
      {/* Header */}
      <div className="section-header">
        <div>
          <h2>คลังสินค้าและสต็อก</h2>
          <p className="section-subtitle">
            เช็กจำนวนคงเหลือ ปรับสต็อก แก้ราคา และจัดการรายการสินค้าในร้าน
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('restock')}>
            <Plus size={16} />
            <span>รับของเข้า</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              playClickSound();
              setIsBulkScanOpen(true);
            }}
          >
            <ScanBarcode size={16} />
            <span>สแกนเพิ่มรัวๆ{incompleteQueue?.length > 0 ? ` (${incompleteQueue.length})` : ''}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              playClickSound();
              setIsTwoShotOpen(true);
            }}
          >
            <Camera size={16} />
            <span>ถ่าย 2 รูปเพิ่มสินค้า</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              playClickSound();
              setIsEasyAddOpen(true);
            }}
          >
            <Plus size={17} />
            <span>เพิ่มสินค้าใหม่</span>
          </button>
        </div>
      </div>

      {toastMessage && (
        <div className="inline-alert inline-alert-success mb-4" role="status">
          <CheckCircle2 size={18} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 4-Column KPI Overview */}
      <div className="inventory-kpi-grid">
        <div className="kpi-mini-card">
          <div className="kpi-icon-wrap tone-slate">
            <Package size={20} />
          </div>
          <div className="metric-info">
            <span className="kpi-label">สินค้าที่วางขาย</span>
            <strong className="kpi-val tabular-nums">{totalActive} รายการ</strong>
          </div>
        </div>

        <div className="kpi-mini-card">
          <div className="kpi-icon-wrap tone-amber">
            <AlertTriangle size={20} />
          </div>
          <div className="metric-info">
            <span className="kpi-label">ใกล้หมด / หมดสต็อก</span>
            <strong className={`kpi-val tabular-nums ${lowOrOutCount > 0 ? 'text-danger' : 'text-success'}`}>
              {lowOrOutCount} รายการ
            </strong>
          </div>
        </div>

        <div className="kpi-mini-card">
          <div className="kpi-icon-wrap tone-green">
            <DollarSign size={20} />
          </div>
          <div className="metric-info">
            <span className="kpi-label">มูลค่าสต็อกราคาขาย</span>
            <strong className="kpi-val tabular-nums text-success">
              {Math.round(totalStockRetailValue).toLocaleString('th-TH')} ฿
            </strong>
          </div>
        </div>

        <div className="kpi-mini-card">
          <div className="kpi-icon-wrap tone-slate">
            <EyeOff size={20} />
          </div>
          <div className="metric-info">
            <span className="kpi-label">พักการขาย</span>
            <strong className="kpi-val tabular-nums text-muted">{totalDiscontinued} รายการ</strong>
          </div>
        </div>
      </div>

      {/* Horizontal Filter Bar */}
      <div className="filter-controls-bar">
        <div className="search-input-wrapper">
          <Search size={17} className="input-icon" />
          <input
            type="text"
            className="form-control"
            placeholder="ค้นหาชื่อสินค้า หรือบาร์โค้ด..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="form-control select-dropdown"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="กรองตามหมวดหมู่"
        >
          <option value="all">ทุกหมวดหมู่ ({products.length})</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <select
          className="form-control select-dropdown"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="กรองตามสถานะสต็อก"
        >
          <option value="all">สินค้าที่วางขายทั้งหมด</option>
          <option value="needs_name">รอตั้งชื่อ ({needsNameCount})</option>
          <option value="normal">สต็อกปกติ</option>
          <option value="low">ใกล้หมด</option>
          <option value="out">หมดสต็อก (0)</option>
          <option value="discontinued">พักการขาย ({totalDiscontinued})</option>
          <option value="all_with_discontinued">ทั้งหมดรวมพักขาย</option>
        </select>

        <div className="inline-flex gap-1 shrink-0">
          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'card' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setViewMode('card')}
          >
            <LayoutGrid size={15} />
            <span>การ์ด</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'table' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setViewMode('table')}
          >
            <List size={15} />
            <span>ตาราง</span>
          </button>
        </div>
      </div>

      {/* Product Cards or Table */}
      {viewMode === 'card' ? (
        <div className="inventory-cards-grid">
          {filteredProducts.length === 0 ? (
            <div className="empty-catalog-message col-span-full">
              <Package size={36} className="text-muted" />
              <p>ไม่พบสินค้าที่ตรงกับเงื่อนไข</p>
            </div>
          ) : (
            filteredProducts.map((p) => {
              const isDiscontinued = p.active === false;
              const stockVal = Number(p.stock) || 0;
              const minAlert = Number(p.minStockAlert) || 5;
              const isOutOfStock = stockVal <= 0;
              const isLowStock = stockVal > 0 && stockVal <= minAlert;

              return (
                <div key={p.id} className="inventory-card-item">
                  {/* Top: Image + Name/Barcode + Status Pill */}
                  <div className="inv-card-top">
                    <ProductThumbnail product={p} size={52} />
                    <div className="inv-card-meta">
                      <span className="inv-card-name" title={p.name}>{p.name}</span>
                      <span className="inv-card-barcode">{p.barcode || 'ไม่มีบาร์โค้ด'}</span>
                      <span className="inv-card-cat">
                        {categories.find((c) => c.id === p.categoryId)?.name || 'ทั่วไป'}
                      </span>
                    </div>
                    <span
                      className={`status-pill shrink-0 ${
                        isDiscontinued
                          ? 'status-error'
                          : isOutOfStock
                          ? 'status-out'
                          : isLowStock
                          ? 'status-low'
                          : 'status-normal'
                      }`}
                    >
                      {isDiscontinued ? 'พักขาย' : isOutOfStock ? 'หมด' : isLowStock ? 'ใกล้หมด' : 'ปกติ'}
                    </span>
                  </div>

                  {/* Middle: Price & Stock Stepper */}
                  <div className="inv-card-metrics">
                    <div>
                      <span className="block text-xs text-muted">ราคาขาย / {p.unit}</span>
                      <div className="flex items-baseline gap-1.5">
                        <span className="inv-price-val tabular-nums">{formatBaht(p.sellPrice)} ฿</span>
                        {Number(p.costPrice) > 0 && (
                          <span className="text-xs text-muted tabular-nums whitespace-nowrap">
                            ทุน {formatBaht(p.costPrice)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="block text-xs text-muted mb-1">คงเหลือในคลัง</span>
                      <div className="inv-stock-stepper">
                        <button
                          type="button"
                          className="inv-icon-action"
                          onClick={() => handleQuickStockStep(p, -1)}
                          aria-label="ลดสต็อก 1"
                        >
                          <Minus size={13} />
                        </button>
                        <span
                          className={`inv-stock-val tabular-nums ${
                            isOutOfStock ? 'text-danger' : isLowStock ? 'text-warning' : 'text-success'
                          }`}
                        >
                          {p.isWeighted ? stockVal.toFixed(4).replace(/0$/, '') : stockVal} {p.unit}
                        </span>
                        <button
                          type="button"
                          className="inv-icon-action"
                          onClick={() => handleQuickStockStep(p, 1)}
                          aria-label="เพิ่มสต็อก 1"
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Bottom: Clean Non-Overflowing Actions */}
                  <div className="inv-card-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm flex-1"
                      onClick={() => {
                        playClickSound();
                        setEditingProduct(p);
                      }}
                    >
                      <Edit size={14} />
                      <span>แก้ไขสินค้า</span>
                    </button>

                    <div className="inv-card-icon-group">
                      <button
                        type="button"
                        className="inv-icon-action"
                        title="ปรับราคาเร็ว"
                        onClick={() => setEditingPriceProduct(p)}
                      >
                        <DollarSign size={15} />
                      </button>
                      <button
                        type="button"
                        className="inv-icon-action"
                        title="พิมพ์สติกเกอร์บาร์โค้ด"
                        onClick={() => setStickerProduct(p)}
                      >
                        <Printer size={15} />
                      </button>
                      <button
                        type="button"
                        className="inv-icon-action"
                        title="ประวัติสต็อก"
                        onClick={() => setViewHistoryProduct(p)}
                      >
                        <History size={15} />
                      </button>
                      <button
                        type="button"
                        className="inv-icon-action"
                        title={isDiscontinued ? 'เปิดขายอีกครั้ง' : 'พักการขาย'}
                        onClick={() => handleToggleActive(p)}
                      >
                        {isDiscontinued ? <Eye size={15} /> : <EyeOff size={15} />}
                      </button>
                      <button
                        type="button"
                        className="inv-icon-action danger"
                        title="ลบสินค้า"
                        onClick={() => setDeleteConfirmProduct(p)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="table-responsive-wrapper">
          <table className="pos-table">
            <thead>
              <tr>
                <th>สินค้า</th>
                <th>บาร์โค้ด</th>
                <th>ประเภท</th>
                <th className="text-right">ราคาทุน</th>
                <th className="text-right">ราคาขาย</th>
                <th className="text-right">คงเหลือ</th>
                <th>สถานะ</th>
                <th className="text-center">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center py-6 text-muted">ไม่พบสินค้าที่ตรงกับเงื่อนไข</td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const isDiscontinued = p.active === false;
                  const stockVal = Number(p.stock) || 0;
                  const minAlert = Number(p.minStockAlert) || 5;
                  const isOutOfStock = stockVal <= 0;
                  const isLowStock = stockVal > 0 && stockVal <= minAlert;
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <ProductThumbnail product={p} size={38} />
                          <div>
                            <strong className="block">{p.name}</strong>
                            <span className="text-xs text-muted">จุดเตือน {minAlert} {p.unit}</span>
                          </div>
                        </div>
                      </td>
                      <td className="font-mono text-xs">{p.barcode || '-'}</td>
                      <td>
                        {p.isWeighted ? (
                          <span className="badge-tag tag-scale"><Scale size={11} /> ชั่ง นน.</span>
                        ) : (
                          <span className="badge-tag tag-discrete">{p.unit}</span>
                        )}
                      </td>
                      <td className="text-right tabular-nums">{p.costPrice ? `${formatBaht(p.costPrice)} ฿` : '-'}</td>
                      <td className="text-right tabular-nums font-bold text-primary">{formatBaht(p.sellPrice)} ฿</td>
                      <td className="text-right tabular-nums font-bold">
                        {p.isWeighted ? stockVal.toFixed(4).replace(/0$/, '') : stockVal} {p.unit}
                      </td>
                      <td>
                        <span className={`status-pill ${isDiscontinued ? 'status-error' : isOutOfStock ? 'status-out' : isLowStock ? 'status-low' : 'status-normal'}`}>
                          {isDiscontinued ? 'พักขาย' : isOutOfStock ? 'หมด' : isLowStock ? 'ใกล้หมด' : 'ปกติ'}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center justify-center gap-1">
                          <button type="button" className="inv-icon-action" title="แก้ไข" onClick={() => setEditingProduct(p)}><Edit size={14} /></button>
                          <button type="button" className="inv-icon-action" title="ปรับราคา" onClick={() => setEditingPriceProduct(p)}><DollarSign size={14} /></button>
                          <button type="button" className="inv-icon-action" title="พิมพ์บาร์โค้ด" onClick={() => setStickerProduct(p)}><Printer size={14} /></button>
                          <button type="button" className="inv-icon-action danger" title="ลบ" onClick={() => setDeleteConfirmProduct(p)}><Trash2 size={14} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      <ProductEditModal product={editingProduct} isOpen={Boolean(editingProduct)} onClose={() => setEditingProduct(null)} />
      <QuickPriceModal product={editingPriceProduct} isOpen={Boolean(editingPriceProduct)} onClose={() => setEditingPriceProduct(null)} />
      <BarcodeStickerModal product={stickerProduct} isOpen={Boolean(stickerProduct)} onClose={() => setStickerProduct(null)} />
      <EasyAddProductModal isOpen={isEasyAddOpen} onClose={() => setIsEasyAddOpen(false)} onOpenTwoShot={() => setIsTwoShotOpen(true)} />
      <TwoShotAddProductModal isOpen={isTwoShotOpen} onClose={() => setIsTwoShotOpen(false)} />
      <BulkScanModal isOpen={isBulkScanOpen} onClose={() => setIsBulkScanOpen(false)} />
      <ConfirmDeleteModal
        isOpen={Boolean(deleteConfirmProduct)}
        product={deleteConfirmProduct}
        onClose={() => setDeleteConfirmProduct(null)}
        onDeleted={(p) => showToast(`ลบ "${p.name}" แล้ว`)}
        onToggledActive={(p, active) => showToast(active ? `เปิดขาย "${p.name}" แล้ว` : `พักการขาย "${p.name}" แล้ว`)}
      />

      {viewHistoryProduct && (
        <div className="modal-overlay" onClick={() => setViewHistoryProduct(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">ประวัติความเคลื่อนไหวสต็อก</h3>
                <p className="modal-subtitle">{viewHistoryProduct.name}</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setViewHistoryProduct(null)} aria-label="ปิด">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 max-h-96 overflow-y-auto">
              {stockMovements.filter((m) => m.productId === viewHistoryProduct.id).length === 0 ? (
                <p className="text-center py-6 text-muted text-sm">ยังไม่มีประวัติความเคลื่อนไหวสต็อก</p>
              ) : (
                <table className="pos-table text-sm">
                  <thead>
                    <tr>
                      <th>เวลา</th>
                      <th>ประเภท</th>
                      <th className="text-right">จำนวน</th>
                      <th>เหตุผล</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stockMovements
                      .filter((m) => m.productId === viewHistoryProduct.id)
                      .map((m) => (
                        <tr key={m.id}>
                          <td>{new Date(m.timestamp).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })}</td>
                          <td>{m.type === 'sale' ? 'ขาย' : m.type === 'restock' ? 'รับเข้า' : 'ปรับยอด'}</td>
                          <td className={`text-right font-mono font-bold ${m.qty > 0 ? 'text-success' : 'text-danger'}`}>
                            {m.qty > 0 ? `+${m.qty}` : m.qty} {m.unit}
                          </td>
                          <td>{m.reason}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary w-full" onClick={() => setViewHistoryProduct(null)}>
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
