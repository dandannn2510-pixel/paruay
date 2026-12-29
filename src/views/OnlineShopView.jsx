import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Store,
  Search,
  ShoppingCart,
  Clock,
  Phone,
  Share2,
  CheckCircle2,
  ArrowLeft,
  Plus,
  Minus,
  ExternalLink,
  Copy,
  Check,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore, loadPublicStoreCatalog } from '../context/StoreContext';
import { fetchPublicCloudStoreBySlug } from '../services/cloudStore';
import { formatBaht } from '../utils/money';

const ORDER_STATUS_TH = {
  pending_confirmation: 'รอร้านยืนยัน',
  confirmed: 'ยืนยันแล้ว',
  preparing: 'กำลังจัดสินค้า',
  ready_for_pickup: 'พร้อมรับสินค้า',
  completed: 'สำเร็จ',
  cancelled: 'ยกเลิก',
};

/**
 * Public Online Storefront (/shop/:slug or ?shop=slug)
 * PRIVACY: NEVER exposes costPrice, internal stock counts, profit, or internal reports.
 */
export function PublicOnlineShopView({ slug, onBack }) {
  const { getPublicStoreBySlug } = useAuth();
  const { createOnlineOrder, onlineOrders, storeId } = useStore();
  const localStore = getPublicStoreBySlug(slug);
  const [cloudStore, setCloudStore] = useState(null);
  const [loadingStore, setLoadingStore] = useState(!localStore);
  const store = localStore || cloudStore;

  const [catalog, setCatalog] = useState([]);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [pickupNote, setPickupNote] = useState('');
  const [placedOrder, setPlacedOrder] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (localStore) {
      setLoadingStore(false);
      return;
    }
    setLoadingStore(true);
    fetchPublicCloudStoreBySlug(slug)
      .then((found) => {
        if (active) {
          setCloudStore(found);
          setLoadingStore(false);
        }
      })
      .catch(() => {
        if (active) setLoadingStore(false);
      });
    return () => {
      active = false;
    };
  }, [slug, localStore]);

  useEffect(() => {
    if (!store?.id) return;
    loadPublicStoreCatalog(store.id).then(setCatalog);
  }, [store?.id]);

  if (loadingStore) {
    return (
      <div className="auth-page">
        <div className="auth-card text-center">
          <Store size={36} className="text-muted mx-auto mb-2" />
          <h2>กำลังโหลดหน้าร้านออนไลน์...</h2>
        </div>
      </div>
    );
  }

  if (!store) {
    return (
      <div className="auth-page">
        <div className="auth-card text-center">
          <Store size={36} className="text-muted mx-auto mb-2" />
          <h2>ไม่พบหน้าร้านออนไลน์นี้</h2>
          <p className="text-sm text-muted mb-4">ร้านค้าอาจยังไม่ได้เปิดเผยแพร่หน้าร้านออนไลน์ หรือลิงก์ไม่ถูกต้อง</p>
          {onBack && (
            <button type="button" className="btn btn-primary" onClick={onBack}>
              กลับหน้าแรกพารวย
            </button>
          )}
        </div>
      </div>
    );
  }

  // Online orders currently live in the active store on this device only.
  const canReserve = storeId === store.id;
  const addItem = (prod) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      if (idx > -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { productId: prod.id, name: prod.name, sellPrice: prod.sellPrice, unit: prod.unit, qty: 1 }];
    });
  };

  const updateQty = (productId, delta) => {
    setCart((prev) =>
      prev
        .map((i) => (i.productId === productId ? { ...i, qty: i.qty + delta } : i))
        .filter((i) => i.qty > 0)
    );
  };

  const cartTotal = cart.reduce((s, i) => s + i.sellPrice * i.qty, 0);

  const handlePlaceOrder = (e) => {
    e.preventDefault();
    setError('');
    if (!canReserve) return;
    const res = createOnlineOrder({
      customerName,
      customerPhone,
      pickupNote,
      items: cart,
    });
    if (!res.success) {
      setError(res.error);
      return;
    }
    setPlacedOrder(res.order);
    setCart([]);
  };

  const filtered = catalog.filter(
    (p) => !search.trim() || p.name.toLowerCase().includes(search.toLowerCase())
  );

  const liveOrderStatus = placedOrder
    ? onlineOrders.find((o) => o.id === placedOrder.id)?.status || placedOrder.status
    : null;

  return (
    <div className="landing-shell">
      <header className="landing-nav">
        <div className="landing-container landing-nav-inner">
          <div className="flex items-center gap-3">
            {onBack && (
              <button type="button" aria-label="กลับ" className="btn btn-secondary btn-sm" onClick={onBack}>
                <ArrowLeft size={16} />
              </button>
            )}
            <div className="landing-brand">
              <img src="/logo.png" alt={store.name} className="landing-logo" />
              <div className="landing-brand-text">
                <span className="landing-brand-name">{store.name}</span>
                <span className="landing-brand-sub">{store.tagline || 'สั่งซื้อล่วงหน้า รับของที่ร้าน'}</span>
              </div>
            </div>
          </div>
          {store.isDemo && <span className="demo-pill-badge">ร้านตัวอย่าง</span>}
        </div>
      </header>

      <div className="landing-container py-6">
        <div className="pos-card-box mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-4 text-sm text-muted">
            <span className="flex items-center gap-1"><Clock size={15} /> เวลาเปิด-ปิด: {store.openHours}</span>
            {store.phone && <span className="flex items-center gap-1"><Phone size={15} /> โทร: {store.phone}</span>}
            {store.lineId && <span>LINE: <strong>{store.lineId}</strong></span>}
          </div>
          <span className="text-xs text-muted">ชำระเงินโดยตรงกับทางร้านเมื่อรับสินค้า</span>
        </div>

        {placedOrder && (
          <div className="inline-alert inline-alert-success mb-4">
            <CheckCircle2 size={20} />
            <div>
              <strong>บันทึกรายการในเครื่องนี้แล้ว เลขที่ {placedOrder.orderNumber}</strong>
              <div className="text-xs">
                สถานะปัจจุบัน: <strong>{ORDER_STATUS_TH[liveOrderStatus] || liveOrderStatus}</strong> — ยอดรวม {formatBaht(placedOrder.total)} บาท
              </div>
            </div>
          </div>
        )}

        <div className="dashboard-sections-grid">
          <div>
            <div className="search-input-wrapper mb-3">
              <Search size={18} className="input-icon" />
              <input
                type="text"
                className="form-control"
                placeholder="ค้นหาสินค้าในร้าน..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="online-shop-grid">
              {filtered.map((p) => (
                <div key={p.id} className="online-shop-item">
                  <div className="flex-1">
                    <strong className="block">{p.name}</strong>
                    <span className="text-primary font-bold tabular-nums">
                      {formatBaht(p.sellPrice)} ฿ / {p.unit}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!p.inStock}
                    onClick={() => addItem(p)}
                  >
                    <Plus size={15} />
                    <span>{p.inStock ? 'ใส่ตะกร้า' : 'หมด'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="pos-card-box">
            <h3 className="card-box-title">
              <ShoppingCart size={18} className="text-primary" />
              <span>ตะกร้าสั่งซื้อล่วงหน้า ({cart.length})</span>
            </h3>

            {error && (
              <div className="inline-alert inline-alert-danger mb-3">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            {cart.length === 0 ? (
              <p className="text-sm text-muted py-4 text-center">ยังไม่มีสินค้าในตะกร้า</p>
            ) : (
              <div className="flex flex-col gap-2 mb-3">
                {cart.map((it) => (
                  <div key={it.productId} className="flex items-center justify-between gap-2 border-b pb-2">
                    <div>
                      <strong className="text-sm block">{it.name}</strong>
                      <span className="text-xs text-muted tabular-nums">{formatBaht(it.sellPrice)} ฿</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" className="qty-btn" onClick={() => updateQty(it.productId, -1)}>
                        <Minus size={12} />
                      </button>
                      <span className="font-bold tabular-nums">{it.qty}</span>
                      <button type="button" className="qty-btn" onClick={() => updateQty(it.productId, 1)}>
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="flex justify-between font-bold text-base pt-2">
                  <span>ยอดรวม</span>
                  <span className="tabular-nums text-primary">{formatBaht(cartTotal)} บาท</span>
                </div>
              </div>
            )}

            {!canReserve ? <p className="mt-3">รุ่นทดลองนี้ใช้ดูสินค้าและรวมราคาได้ หากต้องการสั่งซื้อ โปรดติดต่อร้านโดยตรง รายการในตะกร้ายังไม่ถูกส่งไปที่ร้าน</p> :
            <form onSubmit={handlePlaceOrder}>
              <p className="mb-3">ทดสอบรับรายการที่เครื่องนี้เท่านั้น โปรดใช้ข้อมูลสมมติ</p>
              <div className="form-group">
                <label className="form-label">ชื่อผู้รับ *</label>
                <input type="text" className="form-control" value={customerName} onChange={(e) => setCustomerName(e.target.value)} required />
              </div>
              <div className="form-group">
                <label className="form-label">เบอร์โทรติดต่อ *</label>
                <input type="tel" className="form-control" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} required />
              </div>
              <div className="form-group">
                <label className="form-label">เวลามารับ / หมายเหตุ</label>
                <input type="text" className="form-control" placeholder="เช่น มารับ 17:30 น." value={pickupNote} onChange={(e) => setPickupNote(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary btn-large w-full" disabled={cart.length === 0}>
                บันทึกรายการทดลองในเครื่อง
              </button>
            </form>}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Store Owner Online Store Management View
 */
export function OnlineStoreManageView({ onPreviewShop }) {
  const { activeStore, updateStoreMeta } = useAuth();
  const { products, updateProduct, onlineOrders, updateOnlineOrderStatus } = useStore();
  const [qrImg, setQrImg] = useState('');
  const [copied, setCopied] = useState(false);

  const slug = activeStore?.slug || 'demo-shop';
  const shopUrl = `${window.location.origin}/?shop=${encodeURIComponent(slug)}`;

  useEffect(() => {
    QRCode.toDataURL(shopUrl, { width: 180, margin: 1 }).then(setQrImg).catch(() => {});
  }, [shopUrl]);

  return (
    <div className="page-shell">
      <div className="section-header">
        <div>
          <h2>หน้าร้านออนไลน์และคำสั่งซื้อล่วงหน้า</h2>
          <p className="section-subtitle">
            เปิดลิงก์ร้านให้ลูกค้าสั่งของล่วงหน้าแล้วมารับที่ร้าน พร้อมจองสต็อกอัตโนมัติไม่ให้ขายซ้ำกับหน้าร้าน
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => onPreviewShop(slug)}>
          <ExternalLink size={16} />
          <span>เปิดดูหน้าร้านออนไลน์</span>
        </button>
      </div>

      <div className="dashboard-sections-grid mb-6">
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Share2 size={18} className="text-primary" />
            <span>ลิงก์หน้าร้านและ QR Code</span>
          </h3>
          <label className="flex items-center gap-2 mb-3 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(activeStore?.onlineStoreEnabled || activeStore?.isDemo)}
              onChange={(e) => updateStoreMeta(activeStore?.id, { onlineStoreEnabled: e.target.checked })}
              disabled={activeStore?.isDemo}
            />
            <span>เปิดเผยแพร่หน้าร้านออนไลน์สาธารณะ</span>
          </label>
          <div className="flex gap-2 mb-3">
            <input type="text" className="form-control font-mono text-xs flex-1" value={shopUrl} readOnly />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                navigator.clipboard?.writeText(shopUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
              <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
            </button>
          </div>
          {qrImg && <img src={qrImg} alt="QR หน้าร้าน" className="qr-generated-img" />}
        </div>

        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Store size={18} className="text-primary" />
            <span>เลือกสินค้าที่จะแสดงบนหน้าร้านออนไลน์</span>
          </h3>
          <p className="text-xs text-muted mb-3">
            ระบบแสดงเฉพาะชื่อและราคาขายหน้าร้าน ไม่เปิดเผยราคาทุนหรือจำนวนสต็อกจริงของร้าน
          </p>
          <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
            {products.filter((p) => p.active !== false).map((p) => (
              <label key={p.id} className="flex items-center justify-between gap-2 border-b pb-2 text-sm cursor-pointer">
                <span>{p.name} ({formatBaht(p.sellPrice)} ฿)</span>
                <input
                  type="checkbox"
                  checked={Boolean(p.publishOnline)}
                  onChange={(e) => updateProduct(p.id, { publishOnline: e.target.checked })}
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="pos-card-box">
        <h3 className="card-box-title">คำสั่งซื้อจากหน้าร้านออนไลน์ ({onlineOrders.length})</h3>
        {onlineOrders.length === 0 ? (
          <p className="text-sm text-muted py-6 text-center">ยังไม่มีคำสั่งซื้อออนไลน์</p>
        ) : (
          <div className="table-responsive-wrapper">
            <table className="pos-table text-sm">
              <thead>
                <tr>
                  <th>เลขที่คำสั่งซื้อ</th>
                  <th>ลูกค้า</th>
                  <th>รายการ</th>
                  <th>ยอดรวม</th>
                  <th>สถานะ</th>
                  <th>อัปเดตสถานะ</th>
                </tr>
              </thead>
              <tbody>
                {onlineOrders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="font-mono font-bold">{ord.orderNumber}</td>
                    <td>
                      <strong>{ord.customerName}</strong>
                      <div className="text-xs text-muted">{ord.customerPhone}</div>
                    </td>
                    <td>{(ord.items || []).length} รายการ</td>
                    <td className="tabular-nums font-bold">{formatBaht(ord.total)} ฿</td>
                    <td><span className="badge-tag tag-discrete">{ORDER_STATUS_TH[ord.status] || ord.status}</span></td>
                    <td>
                      <select
                        className="form-control form-control-sm"
                        value={ord.status}
                        onChange={(e) => updateOnlineOrderStatus(ord.id, e.target.value)}
                      >
                        {Object.entries(ORDER_STATUS_TH).map(([k, lbl]) => (
                          <option key={k} value={k}>{lbl}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
