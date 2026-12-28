import React, { useState } from 'react';
import { Users, Plus, Gift, Tag, ShieldCheck, CheckCircle2, BookMarked, Banknote, QrCode } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatBaht } from '../utils/money';

export function CustomersView() {
  const { customers, promotions, salesHistory, addCustomer, redeemCustomerPoints, addPromotion, settleCreditSale } = useStore();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);

  const [promoName, setPromoName] = useState('');
  const [promoType, setPromoType] = useState('threshold_discount');
  const [thresholdBaht, setThresholdBaht] = useState('200');
  const [discountBaht, setDiscountBaht] = useState('10');
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const handleAddCustomer = (e) => {
    e.preventDefault();
    const res = addCustomer({ displayName: name, phone, marketingConsent: consent });
    if (res) {
      setName('');
      setPhone('');
      setConsent(false);
      showToast(`เพิ่มสมาชิก ${res.displayName} (รหัส ${res.memberCode}) แล้ว`);
    }
  };

  const handleAddPromo = (e) => {
    e.preventDefault();
    if (!promoName.trim()) return;
    addPromotion({
      name: promoName,
      promoType,
      thresholdBaht: Number(thresholdBaht) || 0,
      discountBaht: Number(discountBaht) || 0,
    });
    setPromoName('');
    showToast('บันทึกโปรโมชั่นแล้ว');
  };

  const unpaidCredits = salesHistory.filter(
    (s) => s.paymentMethod === 'credit' && s.status !== 'voided' && s.status !== 'refunded' && s.creditStatus !== 'paid'
  );
  const totalUnpaidCredit = unpaidCredits.reduce((sum, s) => sum + (Number(s.total) || 0), 0);

  return (
    <div className="page-shell">
      <div className="section-header">
        <div>
          <h2>สมาชิก เงินเชื่อ และโปรโมชั่น</h2>
          <p className="section-subtitle">
            ติดตามยอดค้างจ่ายลูกค้าประจำ (ลงบัญชีเชื่อ) สะสมแต้ม และจัดการโปรโมชั่นเฉพาะร้านของคุณ
          </p>
        </div>
      </div>

      {toast && (
        <div className="inline-alert inline-alert-success mb-4">
          <CheckCircle2 size={18} />
          <span>{toast}</span>
        </div>
      )}

      {/* Unpaid Credit / Community Tab Ledger ("สมุดบัญชีเงินเชื่อ") */}
      <div className="pos-card-box mb-6">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <h3 className="card-box-title mb-0">
            <BookMarked size={18} className="text-primary" />
            <span>สมุดบัญชีเงินเชื่อ / ค้างจ่าย ({unpaidCredits.length} บิล)</span>
          </h3>
          <span className={`status-pill ${unpaidCredits.length > 0 ? 'status-out' : 'status-normal'}`}>
            ยอดค้างรับรวม: {formatBaht(totalUnpaidCredit)}
          </span>
        </div>

        {unpaidCredits.length === 0 ? (
          <p className="text-sm text-muted py-3">
            ยังไม่มีบิลค้างจ่าย — หากลูกค้าขอลงเชื่อ สามารถเลือกแท็บ <strong>"ลงเชื่อ"</strong> ในหน้าเก็บเงินได้ทันที
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {unpaidCredits.map((s) => (
              <div key={s.id} className="fast-scan-row">
                <div className="min-w-0 flex-1">
                  <strong className="block text-sm">
                    {s.creditCustomerName || 'ลูกค้าเงินเชื่อ'}
                    {s.creditCustomerPhone ? ` (${s.creditCustomerPhone})` : ''}
                  </strong>
                  <span className="text-xs text-muted">
                    บิล {s.billNumber} · {new Date(s.createdAt).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })}
                    {s.creditNote ? ` · ${s.creditNote}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <strong className="font-mono text-base text-danger">{formatBaht(s.total)}</strong>
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    onClick={() => {
                      if (settleCreditSale(s.id, 'cash')) {
                        showToast(`รับชำระเงินสดจาก ${s.creditCustomerName || 'ลูกค้า'} (${formatBaht(s.total)}) แล้ว`);
                      }
                    }}
                  >
                    <Banknote size={14} />
                    <span>รับสด</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      if (settleCreditSale(s.id, 'promptpay')) {
                        showToast(`รับโอนชำระจาก ${s.creditCustomerName || 'ลูกค้า'} (${formatBaht(s.total)}) แล้ว`);
                      }
                    }}
                  >
                    <QrCode size={14} />
                    <span>รับโอน</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="inline-alert inline-alert-info mb-4">
        <ShieldCheck size={18} />
        <span>
          ร้านค้าสามารถขายสินค้าได้โดยไม่ต้องบังคับลงทะเบียนลูกค้า และระบบเก็บเฉพาะข้อมูลเท่าที่จำเป็นพร้อมบันทึกความยินยอมด้านการตลาด
        </span>
      </div>

      <div className="dashboard-sections-grid mb-6">
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Users size={18} className="text-primary" />
            <span>เพิ่มสมาชิกลูกค้าร้าน</span>
          </h3>
          <form onSubmit={handleAddCustomer}>
            <div className="form-group">
              <label className="form-label">ชื่อหรือชื่อเล่นลูกค้า *</label>
              <input type="text" className="form-control" placeholder="เช่น คุณสมหญิง" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">เบอร์โทร (ไม่บังคับ)</label>
              <input type="tel" className="form-control" placeholder="08x-xxx-xxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-xs mb-3 cursor-pointer">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>ลูกค้ายินยอมรับข่าวสารโปรโมชั่นจากทางร้าน</span>
            </label>
            <button type="submit" className="btn btn-primary w-full">
              <Plus size={16} />
              <span>เพิ่มสมาชิก</span>
            </button>
          </form>
        </div>

        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Tag size={18} className="text-primary" />
            <span>สร้างโปรโมชั่นหน้าร้าน</span>
          </h3>
          <form onSubmit={handleAddPromo}>
            <div className="form-group">
              <label className="form-label">ชื่อโปรโมชั่น *</label>
              <input type="text" className="form-control" placeholder="เช่น ซื้อครบ 200 ลด 10 บาท" value={promoName} onChange={(e) => setPromoName(e.target.value)} required />
            </div>
            <div className="form-row">
              <div className="form-group flex-1">
                <label className="form-label">ประเภท</label>
                <select className="form-control" value={promoType} onChange={(e) => setPromoType(e.target.value)}>
                  <option value="threshold_discount">ซื้อครบยอดลดทันที</option>
                  <option value="bundle_price">ซื้อหลายชิ้นราคาพิเศษ</option>
                </select>
              </div>
              <div className="form-group" style={{ width: '110px' }}>
                <label className="form-label">ยอดขั้นต่ำ (฿)</label>
                <input type="number" className="form-control" value={thresholdBaht} onChange={(e) => setThresholdBaht(e.target.value)} />
              </div>
              <div className="form-group" style={{ width: '100px' }}>
                <label className="form-label">ส่วนลด (฿)</label>
                <input type="number" className="form-control" value={discountBaht} onChange={(e) => setDiscountBaht(e.target.value)} />
              </div>
            </div>
            <button type="submit" className="btn btn-secondary w-full">
              <Gift size={16} />
              <span>บันทึกโปรโมชั่น</span>
            </button>
          </form>

          {promotions.length > 0 && (
            <div className="mt-3 pt-3 border-t flex flex-col gap-2">
              {promotions.map((pr) => (
                <div key={pr.id} className="flex justify-between text-xs">
                  <strong>{pr.name}</strong>
                  <span className="text-muted">ขั้นต่ำ {pr.thresholdBaht} ฿ ลด {pr.discountBaht} ฿</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="pos-card-box">
        <h3 className="card-box-title">รายชื่อสมาชิกทั้งหมด ({customers.length} คน)</h3>
        {customers.length === 0 ? (
          <p className="text-sm text-muted py-6 text-center">ยังไม่มีสมาชิกในร้าน</p>
        ) : (
          <div className="table-responsive-wrapper">
            <table className="pos-table text-sm">
              <thead>
                <tr>
                  <th>รหัสสมาชิก</th>
                  <th>ชื่อ</th>
                  <th>ระดับ</th>
                  <th>แต้มสะสม</th>
                  <th>ยอดซื้อสะสม</th>
                  <th>ยินยอมการตลาด</th>
                  <th>แลกแต้ม</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="font-mono font-bold">{c.memberCode}</td>
                    <td>
                      <strong>{c.displayName}</strong>
                      {c.phone && <div className="text-xs text-muted">{c.phone}</div>}
                    </td>
                    <td><span className="badge-tag tag-discrete">{c.tier}</span></td>
                    <td className="tabular-nums font-bold text-primary">{c.points || 0} แต้ม</td>
                    <td className="tabular-nums">{formatBaht(c.totalSpent || 0)} ฿</td>
                    <td>{c.marketingConsent ? 'ยินยอม' : 'ไม่รับข่าวสาร'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={(c.points || 0) < 50}
                        onClick={() => {
                          const res = redeemCustomerPoints(c.id, 50);
                          if (res.success) showToast(`แลก 50 แต้ม เป็นส่วนลด ${res.discountBaht} บาทแล้ว`);
                        }}
                      >
                        แลก 50 แต้ม (5฿)
                      </button>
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
