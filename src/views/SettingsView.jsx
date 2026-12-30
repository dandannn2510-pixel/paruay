import React, { useState, useRef, useEffect } from 'react';
import {
  Store,
  QrCode,
  Shield,
  Volume2,
  Database,
  CheckCircle2,
  Save,
  Upload,
  Download,
  Cloud,
  ScanText,
  Users,
  GitBranch,
  CreditCard,
  Trash2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import { ROLES, ROLE_LABELS_TH } from '../utils/rbac';
import { PAYMENT_GATEWAY_STATUS } from '../utils/plans';
import { CURRENT_TERMS_VERSION } from '../utils/legal';
import {
  buildProductsCsv,
  buildSalesCsv,
  buildStoreExcelXml,
  triggerTextDownload,
} from '../utils/exportUtils';
import { playClickSound, playCashRegisterChime } from '../utils/sound';

export function SettingsView({ onOpenFeedback }) {
  const {
    products,
    salesHistory,
    expenses,
    settings,
    setSettings,
    isCloudConnected,
    cloudSyncStatus,
    pendingSyncCount,
    triggerSyncNow,
    setAdminPin,
    exportStoreBackup,
    restoreStoreBackup,
  } = useStore();
  const {
    activeStore,
    currentUser,
    authMode,
    isDemoMode,
    effectivePlanInfo,
    updateStoreMeta,
    addStoreBranch,
    addStoreStaff,
    changePassword,
    signOutAllDevices,
    getMfaStatus,
    enrollMfaTotp,
    verifyMfaTotp,
    unenrollMfaFactor,
    deleteCurrentAccount,
  } = useAuth();

  const [shopName, setShopName] = useState(activeStore?.name || settings.shopName || 'พารวย');
  const [shopTagline, setShopTagline] = useState(settings.shopTagline || '');
  const [shopPhone, setShopPhone] = useState(settings.shopPhone || '');
  const [lineId, setLineId] = useState(activeStore?.lineId || '');

  useEffect(() => {
    setShopName(activeStore?.name || settings.shopName || 'พารวย');
    setShopTagline(settings.shopTagline || '');
    setShopPhone(settings.shopPhone || '');
    setLineId(activeStore?.lineId || '');
  }, [activeStore?.id, activeStore?.name, activeStore?.lineId, settings.shopName, settings.shopTagline, settings.shopPhone]);
  const [permanentQrImage, setPermanentQrImage] = useState(settings.permanentQrImage?.startsWith('data:image/') ? settings.permanentQrImage : '');
  const [newPinInput, setNewPinInput] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled ?? true);
  const [allowNegativeStock, setAllowNegativeStock] = useState(settings.allowNegativeStock !== false);
  const [stockTrackingEnabled, setStockTrackingEnabled] = useState(settings.stockTrackingEnabled !== false);

  // Old versions optionally saved a private key. Never use or show its value.
  const [hasOldKey, setHasOldKey] = useState(() => {
    try { return Boolean(localStorage.getItem('paruay_gemini_api_key')); }
    catch { return false; }
  });

  // Staff & Branch forms
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState(ROLES.CASHIER);
  const [staffPass, setStaffPass] = useState('');
  const [branchName, setBranchName] = useState('');

  // 2FA (TOTP) state for Cloud accounts (recommended for Platform Admin & Owners)
  const [mfaState, setMfaState] = useState({ supported: false, enabled: false, factors: [] });
  const [mfaEnroll, setMfaEnroll] = useState(null); // { factorId, qrCode, secret }
  const [mfaCode, setMfaCode] = useState('');

  useEffect(() => {
    if (authMode === 'cloud_supabase') {
      getMfaStatus().then(setMfaState);
    }
  }, [authMode, getMfaStatus]);

  // Password change
  const [curPass, setCurPass] = useState('');
  const [nextPass, setNextPass] = useState('');

  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const qrInputRef = useRef(null);
  const restoreInputRef = useRef(null);

  const notify = (msg) => {
    setErrorMsg('');
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const handleQrFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (ev.target?.result) setPermanentQrImage(String(ev.target.result));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    playClickSound();
    setSettings((prev) => ({
      ...prev,
      shopName: shopName.trim(),
      shopTagline: shopTagline.trim(),
      shopPhone: shopPhone.trim(),
      permanentQrImage,
      soundEnabled,
      allowNegativeStock,
      stockTrackingEnabled,
    }));
    if (activeStore && !isDemoMode) {
      updateStoreMeta(activeStore.id, {
        name: shopName.trim(),
        tagline: shopTagline.trim(),
        phone: shopPhone.trim(),
        lineId: lineId.trim(),
      });
    }
    if (newPinInput.trim()) {
      const ok = await setAdminPin(newPinInput.trim());
      if (!ok) {
        setErrorMsg('รหัส PIN ต้องเป็นตัวเลข 4-6 หลัก');
        return;
      }
      setNewPinInput('');
    }
    playCashRegisterChime();
    notify('บันทึกแล้ว');
  };

  const handleExportBackup = async () => {
    let data;
    try { data = await exportStoreBackup(); }
    catch (e) { setErrorMsg(e.message || 'สำรองข้อมูลไม่สำเร็จ'); return; }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paruay_backup_${activeStore?.slug || 'store'}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('ดาวน์โหลดไฟล์สำรองข้อมูลแล้ว');
  };

  const handleRestoreFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}'));
        if (!window.confirm('กู้ข้อมูลร้านนี้จากไฟล์และแทนที่ข้อมูลเฉพาะเครื่อง เช่น กะและสมาชิกหรือไม่?')) return;
        const res = await restoreStoreBackup(parsed);
        if (res.success) {
          notify(`กู้คืนข้อมูลสำเร็จ (สินค้า ${res.restoredProducts} รายการ, บิล ${res.restoredSales} บิล)`);
        } else {
          setErrorMsg(res.error);
        }
      } catch {
        setErrorMsg('ไฟล์สำรองข้อมูลเสียหายหรือไม่ใช่ JSON');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleAddStaff = async (e) => {
    e.preventDefault();
    if (!activeStore || isDemoMode) return;
    const res = await addStoreStaff({
      storeId: activeStore.id,
      email: staffEmail,
      fullName: staffName,
      role: staffRole,
      tempPassword: staffPass,
    });
    if (!res.success) {
      setErrorMsg(res.error);
      return;
    }
    setStaffEmail('');
    setStaffName('');
    setStaffPass('');
    notify('เพิ่มพนักงานเข้าร้านแล้ว');
  };

  const handleAddBranch = (e) => {
    e.preventDefault();
    if (!activeStore || isDemoMode) return;
    const res = addStoreBranch(activeStore.id, branchName);
    if (!res.success) {
      setErrorMsg(res.error);
      return;
    }
    setBranchName('');
    notify(`เพิ่มสาขา ${res.branch.name} แล้ว`);
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    const res = await changePassword({ currentPassword: curPass, newPassword: nextPass });
    if (!res.success) {
      setErrorMsg(res.error);
      return;
    }
    setCurPass('');
    setNextPass('');
    notify('เปลี่ยนรหัสผ่านแล้ว');
  };

  return (
    <div className="settings-layout">
      <div className="section-header">
        <div>
          <h2>ตั้งค่าร้านค้า บัญชี และฐานข้อมูล</h2>
          <p className="section-subtitle">
            ตั้งชื่อร้าน ป้าย QR รับเงิน การนับสต็อก และสำรองข้อมูล
          </p>
        </div>
      </div>

      {toast && (
        <div className="inline-alert inline-alert-success mb-4">
          <CheckCircle2 size={18} />
          <span>{toast}</span>
        </div>
      )}
      {errorMsg && (
        <div className="inline-alert inline-alert-danger mb-4">
          <AlertCircle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSaveSettings} className="settings-cards-grid mb-6">
        {/* 1. Store Profile */}
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Store size={18} className="text-primary" />
            <span>ข้อมูลร้านค้า</span>
          </h3>
          <div className="form-group">
            <label className="form-label">ชื่อร้านค้า *</label>
            <input type="text" className="form-control" value={shopName} onChange={(e) => setShopName(e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">คำอธิบายสั้นๆ ของร้าน</label>
            <input type="text" className="form-control" value={shopTagline} onChange={(e) => setShopTagline(e.target.value)} />
          </div>
          <div className="form-row">
            <div className="form-group flex-1">
              <label className="form-label">เบอร์โทรร้าน</label>
              <input type="text" className="form-control" value={shopPhone} onChange={(e) => setShopPhone(e.target.value)} />
            </div>
            <div className="form-group flex-1">
              <label className="form-label">LINE ID ร้าน</label>
              <input type="text" className="form-control" placeholder="@yourshop" value={lineId} onChange={(e) => setLineId(e.target.value)} />
            </div>
          </div>
        </div>

        {/* 2. Permanent QR Code */}
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <QrCode size={18} className="text-primary" />
            <span>ป้าย QR รับเงินของร้าน</span>
          </h3>
          <div className="flex flex-col items-center mb-3">
            {permanentQrImage ? <img
              src={permanentQrImage}
              alt="QR รับเงิน"
              className="w-40 h-40 object-contain border rounded p-2 bg-white"
              onError={() => { setPermanentQrImage(''); setErrorMsg('เปิดรูป QR ไม่ได้ ลองเลือกรูปใหม่'); }}
            /> : <p>ยังไม่ได้ตั้งป้าย QR บนเครื่องนี้</p>}
          </div>
          <input ref={qrInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleQrFileUpload} />
          <button type="button" className="btn btn-secondary w-full mb-2" onClick={() => qrInputRef.current?.click()}>
            <Upload size={16} />
            <span>อัปโหลดรูปป้าย QR</span>
          </button>
          {permanentQrImage && <button type="button" className="btn btn-ghost" onClick={() => setPermanentQrImage('')}>เอาป้าย QR ออก</button>}
          <p className="text-sm text-muted">
            ใช้ป้ายของร้านเท่านั้น ตรวจชื่อบัญชีผู้รับแล้วกดบันทึกการตั้งค่า ป้ายนี้ใช้เฉพาะเครื่องนี้
          </p>
        </div>

        {/* 3. Security PIN & POS Behavior */}
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Shield size={18} className="text-primary" />
            <span>ความปลอดภัยและการขาย</span>
          </h3>
          {!isDemoMode && !settings.adminPinHash && (
            <div className="inline-alert inline-alert-warning mb-3">
              <AlertCircle size={16} />
              <span>ตั้งรหัสเจ้าของร้าน 4–6 หลักก่อนให้พนักงานใช้เครื่องนี้</span>
            </div>
          )}
          <div className="form-group">
            <label className="form-label">
              {settings.adminPinHash
                ? 'เปลี่ยนรหัส PIN เจ้าของร้าน (4-6 หลัก)'
                : 'ตั้งรหัส PIN เจ้าของร้าน (4-6 หลัก)'}
            </label>
            <input
              type="password"
              maxLength={6}
              className="form-control font-mono"
              placeholder={settings.adminPinHash ? 'เว้นว่างหากไม่ต้องการเปลี่ยน' : 'กรอกตัวเลข 4-6 หลัก'}
              value={newPinInput}
              onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
            />
          </div>
          <label className="flex items-center gap-2 text-sm mb-2 cursor-pointer">
            <input type="checkbox" checked={soundEnabled} onChange={(e) => setSoundEnabled(e.target.checked)} />
            <Volume2 size={16} />
            <span>เปิดเสียงปี๊บสแกนและเสียงเก็บเงิน</span>
          </label>
          <label className="flex items-center gap-2 text-sm mb-2 cursor-pointer">
            <input
              type="checkbox"
              checked={!stockTrackingEnabled}
              onChange={(e) => setStockTrackingEnabled(!e.target.checked)}
            />
            <span><strong>โหมดคิดเงินอย่างเดียว (ไม่คุมสต็อก)</strong> — ไม่ต้องกรอกจำนวนคงเหลือ และไม่แสดงเตือนของหมด</span>
          </label>
          {stockTrackingEnabled && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={allowNegativeStock} onChange={(e) => setAllowNegativeStock(e.target.checked)} />
              <span>อนุญาตให้ขายได้แม้สต็อกเป็น 0 (แสดงคำเตือนแต่ไม่ขัดขวางการขาย)</span>
            </label>
          )}
        </div>

        {/* 4. Label reading */}
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <ScanText size={18} className="text-primary" />
            <span>อ่านฉลากสินค้า</span>
          </h3>
          <p className="text-sm text-muted">
            ถ่ายรูปฉลากเพื่อช่วยกรอกชื่อสินค้า หรือพิมพ์เองได้เลย
            {authMode === 'cloud_supabase'
              ? ' เมื่อบริการส่วนกลางพร้อม คุณเลือกส่งรูปให้ Google Gemini อ่านได้ทีละรูปโดยไม่ต้องตั้งค่า ถ้าโควตาเต็ม ระบบจะลองอ่านบนเครื่องแทน'
              : ' ในโหมดนี้ระบบจะลองอ่านข้อความบนเครื่องของคุณ'}
          </p>
          {hasOldKey && (
            <button type="button" className="btn btn-secondary btn-sm mt-2" onClick={() => {
              try {
                localStorage.removeItem('paruay_gemini_api_key');
                setHasOldKey(false);
                notify('ลบคีย์ส่วนตัวออกจากเครื่องนี้แล้ว');
              } catch {
                setErrorMsg('ลบคีย์เดิมไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ของเบราว์เซอร์');
              }
            }}>
              ลบคีย์ Gemini เดิมที่เลิกใช้แล้วจากเครื่องนี้
            </button>
          )}
        </div>

        <div className="pos-card-box">
          <h3 className="card-box-title"><Cloud size={18} /> ข้อมูลร้านเก็บไว้ที่ไหน</h3>
          {authMode === 'cloud_supabase' && isCloudConnected ? <>
            <p role="status">{cloudSyncStatus === 'connected' ? 'เชื่อมต่อคลาวด์แล้ว' :
              cloudSyncStatus === 'syncing' ? 'กำลังส่งและรับข้อมูล' : 'ยังยืนยันการเชื่อมต่อไม่ได้'} · รอส่ง {pendingSyncCount} รายการ</p>
            <p className="text-sm mb-3">เก็บข้อมูลเครื่องนี้ไว้จนกว่าจะส่งบิลครบ ตรวจยอดที่รายงานก่อนเปลี่ยนเครื่อง</p>
            <button type="button" className="btn btn-secondary" onClick={triggerSyncNow}>
              <RefreshCw size={14} /> ซิงก์ตอนนี้
            </button>
          </> : <p>{isDemoMode ? 'ร้านตัวอย่างแยกจากร้านจริง ' : ''}ข้อมูลเก็บในเบราว์เซอร์ของเครื่องนี้ ถ้าล้างข้อมูลเว็บ รายการที่บันทึกไว้จะหายไป</p>}
        </div>

        {/* 6. Backup & Restore */}
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Database size={18} className="text-primary" />
            <span>สำรอง ส่งออก และกู้คืนข้อมูลร้าน</span>
          </h3>
          <p className="text-xs text-muted mb-3">
            เก็บข้อมูลที่โหลดไว้ในเครื่องนี้เป็นไฟล์ JSON, CSV หรือ Excel (.xls 3 ชีต) ไฟล์อาจไม่มีรายการเก่าทั้งหมดจากคลาวด์
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              className="btn btn-secondary w-full"
              onClick={() => {
                const dateTag = new Date().toISOString().slice(0, 10);
                triggerTextDownload(
                  `paruay_store_${activeStore?.slug || 'shop'}_${dateTag}.xls`,
                  buildStoreExcelXml({ products, salesHistory, expenses }),
                  'application/vnd.ms-excel;charset=utf-8'
                );
                notify('ส่งออกไฟล์ Excel (.xls) แล้ว');
              }}
            >
              <Download size={16} />
              <span>ส่งออก Excel ทั้งร้าน (.xls — 3 ชีต)</span>
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-secondary flex-1 btn-sm"
                onClick={() => {
                  const dateTag = new Date().toISOString().slice(0, 10);
                  triggerTextDownload(
                    `paruay_products_${dateTag}.csv`,
                    buildProductsCsv(products),
                    'text/csv;charset=utf-8'
                  );
                  notify('ส่งออก CSV สินค้าแล้ว');
                }}
              >
                <Download size={14} />
                <span>CSV สินค้า</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary flex-1 btn-sm"
                onClick={() => {
                  const dateTag = new Date().toISOString().slice(0, 10);
                  triggerTextDownload(
                    `paruay_sales_${dateTag}.csv`,
                    buildSalesCsv(salesHistory),
                    'text/csv;charset=utf-8'
                  );
                  notify('ส่งออก CSV ยอดขายแล้ว');
                }}
              >
                <Download size={14} />
                <span>CSV ยอดขาย</span>
              </button>
            </div>
            <p className="text-sm">ไฟล์ JSON อาจมีข้อมูลลูกค้าและยอดขาย ไม่ได้เข้ารหัสในตัว เก็บในพื้นที่ส่วนตัวที่เข้ารหัส ตรวจจำนวนบิลและยอดทุกครั้ง ห้ามส่งไฟล์ผ่านช่องแจ้งปัญหา</p>
            <button type="button" className="btn btn-secondary w-full" onClick={handleExportBackup}>
              <Download size={16} />
              <span>ส่งออกไฟล์สำรองข้อมูล (JSON)</span>
            </button>
            <input ref={restoreInputRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleRestoreFile} />
            <button type="button" className="btn btn-outline-primary w-full" onClick={() => restoreInputRef.current?.click()}>
              <Upload size={16} />
              <span>กู้คืนข้อมูลจากไฟล์สำรอง (JSON)</span>
            </button>
          </div>
        </div>

        <div className="settings-footer-actions">
          <button type="submit" className="btn btn-primary btn-large">
            <Save size={18} />
            <span>บันทึกการตั้งค่า</span>
          </button>
        </div>
      </form>

      {/* Subscription, Staff, Multi-Branch & Account Management */}
      {!isDemoMode && activeStore && (
        <div className="settings-cards-grid">
          {/* Public Beta Status (Paid tiers hidden for now) */}
          <div className="pos-card-box">
            <h3 className="card-box-title">
              <CreditCard size={18} className="text-primary" />
              <span>สิทธิ์การใช้งาน: เวอร์ชันทดลองใช้ฟรี</span>
            </h3>
            <p className="text-xs text-muted mb-3">{PAYMENT_GATEWAY_STATUS.messageTh}</p>
            <div className="flex flex-wrap gap-2">
              <span className="status-pill status-normal">ไม่มีค่าใช้จ่ายในช่วงทดลอง</span>
              {onOpenFeedback && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenFeedback}>
                  แจ้งปัญหา / ส่งความคิดเห็น
                </button>
              )}
            </div>
          </div>

          {/* Staff & RBAC */}
          <div className="pos-card-box">
            <h3 className="card-box-title">
              <Users size={18} className="text-primary" />
              <span>พนักงานและสิทธิ์การใช้งาน ({activeStore.members?.length || 1} คน)</span>
            </h3>
            <p className="text-sm mb-3">รายชื่อที่เพิ่มในรุ่นทดลองนี้เก็บไว้ในเครื่องเท่านั้น ยังไม่ใช่คำเชิญเข้าใช้ร้านจากเครื่องอื่น</p>
            <form onSubmit={handleAddStaff} className="mb-3">
              <div className="form-row">
                <input type="text" className="form-control form-control-sm flex-1" placeholder="ชื่อพนักงาน" value={staffName} onChange={(e) => setStaffName(e.target.value)} required />
                <select className="form-control form-control-sm" value={staffRole} onChange={(e) => setStaffRole(e.target.value)}>
                  <option value={ROLES.CASHIER}>พนักงานขาย</option>
                  <option value={ROLES.STOCK_STAFF}>พนักงานสต็อก</option>
                  <option value={ROLES.STORE_MANAGER}>ผู้จัดการร้าน</option>
                </select>
              </div>
              <div className="form-row mt-2">
                <input type="email" className="form-control form-control-sm flex-1" placeholder="อีเมลเข้าสู่ระบบ" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} required />
                <input type="password" className="form-control form-control-sm flex-1" placeholder="รหัสผ่าน 8+ ตัว" value={staffPass} onChange={(e) => setStaffPass(e.target.value)} minLength={8} required />
              </div>
              <button type="submit" className="btn btn-secondary btn-sm w-full mt-2">เพิ่มพนักงาน</button>
            </form>
            <div className="flex flex-col gap-1 text-xs">
              {(activeStore.members || []).map((m) => (
                <div key={m.userId} className="flex justify-between py-1 border-b">
                  <span>{m.fullName} ({m.email})</span>
                  <strong>{ROLE_LABELS_TH[m.role] || m.role}</strong>
                </div>
              ))}
            </div>
          </div>

          {/* Multi-Branch */}
          <div className="pos-card-box">
            <h3 className="card-box-title">
              <GitBranch size={18} className="text-primary" />
              <span>สาขาของร้าน ({activeStore.branches?.length || 1} / {effectivePlanInfo.plan.maxBranches})</span>
            </h3>
            <form onSubmit={handleAddBranch} className="flex gap-2 mb-3">
              <input type="text" className="form-control form-control-sm flex-1" placeholder="ชื่อสาขาใหม่ เช่น สาขาตลาดเช้า" value={branchName} onChange={(e) => setBranchName(e.target.value)} />
              <button type="submit" className="btn btn-secondary btn-sm">เพิ่มสาขา</button>
            </form>
            {(activeStore.branches || []).map((b) => (
              <div key={b.id} className="flex justify-between text-xs py-1 border-b">
                <strong>{b.name}</strong>
                <span className="text-muted font-mono">{b.code}</span>
              </div>
            ))}
          </div>

          {/* Account Security & Delete Account */}
          <div className="pos-card-box">
            <h3 className="card-box-title">บัญชีผู้ใช้ ({currentUser?.email})</h3>
            <p className="text-xs text-muted mb-2">
              ข้อตกลงรุ่นที่ยอมรับ: <strong>{currentUser?.termsVersion || CURRENT_TERMS_VERSION}</strong>
            </p>
            <form onSubmit={handlePasswordChange} className="mb-3">
              <div className="form-row">
                <input type="password" className="form-control form-control-sm flex-1" placeholder="รหัสผ่านเดิม" value={curPass} onChange={(e) => setCurPass(e.target.value)} required />
                <input type="password" className="form-control form-control-sm flex-1" placeholder="รหัสผ่านใหม่ (8+ ตัว)" value={nextPass} onChange={(e) => setNextPass(e.target.value)} minLength={8} required />
              </div>
              <button type="submit" className="btn btn-secondary btn-sm w-full mt-2">เปลี่ยนรหัสผ่าน</button>
            </form>

            {authMode === 'cloud_supabase' && (
              <div className="mb-3 pt-2 border-t">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <strong className="text-xs">ยืนยันตัวตน 2 ชั้น (2FA / Authenticator)</strong>
                  <span className={`status-pill ${mfaState.enabled ? 'status-normal' : 'status-low'}`}>
                    {mfaState.enabled ? 'เปิดใช้แล้ว' : 'ยังไม่เปิด'}
                  </span>
                </div>
                {!mfaState.enabled && !mfaEnroll && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm w-full"
                    onClick={async () => {
                      const res = await enrollMfaTotp();
                      if (res.success) setMfaEnroll(res);
                      else setErrorMsg(res.error || 'เปิด 2FA ไม่สำเร็จ');
                    }}
                  >
                    เปิดใช้ 2FA ด้วยแอป Authenticator
                  </button>
                )}
                {mfaEnroll && (
                  <div className="mt-2 p-2 border rounded bg-white text-center">
                    <p className="text-xs mb-2">สแกน QR ด้วย Google Authenticator / Apple Passwords แล้วกรอกเลข 6 หลัก</p>
                    {mfaEnroll.qrCode && (
                      <img src={mfaEnroll.qrCode} alt="2FA QR Code" style={{ width: 150, height: 150, margin: '0 auto 8px' }} />
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        className="form-control form-control-sm text-center font-mono"
                        placeholder="000000"
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={async () => {
                          const res = await verifyMfaTotp(mfaEnroll.factorId, mfaCode);
                          if (res.success) {
                            setMfaEnroll(null);
                            setMfaCode('');
                            setMfaState(await getMfaStatus());
                            notify('เปิดใช้ยืนยันตัวตน 2 ชั้น (2FA) แล้ว');
                          } else {
                            setErrorMsg(res.error || 'ยืนยันไม่สำเร็จ');
                          }
                        }}
                      >
                        ยืนยัน
                      </button>
                    </div>
                  </div>
                )}
                {mfaState.enabled && (
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-xs w-full mt-1"
                    onClick={async () => {
                      if (!window.confirm('ยืนยันปิดการยืนยันตัวตน 2 ชั้น (2FA)?')) return;
                      const firstVerified = (mfaState.factors || []).find((f) => f.status === 'verified');
                      if (firstVerified) {
                        const res = await unenrollMfaFactor(firstVerified.id);
                        if (res.success) {
                          setMfaState(await getMfaStatus());
                          notify('ปิด 2FA แล้ว');
                        } else setErrorMsg(res.error || 'ปิดไม่สำเร็จ');
                      }
                    }}
                  >
                    ปิด 2FA
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-secondary btn-sm w-full mt-2"
                  onClick={async () => {
                    if (!window.confirm('ต้องการออกจากระบบทุกอุปกรณ์ที่เข้าสู่ระบบค้างอยู่?')) return;
                    await signOutAllDevices();
                  }}
                >
                  ออกจากระบบทุกอุปกรณ์
                </button>
              </div>
            )}

            {authMode === 'cloud_supabase' ? (
              <p><a href="/feedback?rights=1">ขอลบบัญชีหรือใช้สิทธิข้อมูลส่วนบุคคล</a> · <a href="/privacy">ตั้งค่าความเป็นส่วนตัว</a></p>
            ) : <button
              type="button"
              className="btn btn-outline-danger btn-sm w-full"
              onClick={() => {
                if (window.confirm('ยืนยันลบบัญชีและร้านค้าของคุณ? แนะนำให้ส่งออกไฟล์สำรองข้อมูลก่อนดำเนินการ')) {
                  deleteCurrentAccount();
                }
              }}
            >
              <Trash2 size={14} />
              <span>ลบบัญชีของฉัน</span>
            </button>}
          </div>
        </div>
      )}
    </div>
  );
}
