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
  Key,
  Users,
  GitBranch,
  CreditCard,
  Trash2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import {
  getActiveGeminiApiKey,
  setStoredGeminiApiKey,
  testGeminiApiKey,
} from '../utils/aiVisionScanner';
import { ROLES, ROLE_LABELS_TH } from '../utils/rbac';
import { PAYMENT_GATEWAY_STATUS } from '../utils/plans';
import { playClickSound, playCashRegisterChime, playErrorBuzz } from '../utils/sound';

export function SettingsView() {
  const {
    settings,
    setSettings,
    isCloudConnected,
    cloudSyncStatus,
    pendingSyncCount,
    triggerSyncNow,
    connectSupabase,
    disconnectSupabase,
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
    plansCatalog,
    updateStoreMeta,
    addStoreBranch,
    addStoreStaff,
    updateStoreSubscription,
    changePassword,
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
  const [permanentQrImage, setPermanentQrImage] = useState(settings.permanentQrImage || '/qr-promptpay.png');
  const [newPinInput, setNewPinInput] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled ?? true);
  const [allowNegativeStock, setAllowNegativeStock] = useState(settings.allowNegativeStock !== false);
  const [stockTrackingEnabled, setStockTrackingEnabled] = useState(settings.stockTrackingEnabled !== false);

  // Gemini AI key (opt-in only, never hardcoded)
  const [geminiKey, setGeminiKey] = useState(() => getActiveGeminiApiKey());
  const [isTestingGemini, setIsTestingGemini] = useState(false);
  const [geminiStatus, setGeminiStatus] = useState('');

  // Cloud DB state
  const [cloudUrl, setCloudUrl] = useState(() => localStorage.getItem('paruay_supabase_url') || '');
  const [cloudKey, setCloudKey] = useState(() => localStorage.getItem('paruay_supabase_anon_key') || '');
  const [cloudMsg, setCloudMsg] = useState('');
  const [isConnectingCloud, setIsConnectingCloud] = useState(false);

  // Staff & Branch forms
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState(ROLES.CASHIER);
  const [staffPass, setStaffPass] = useState('');
  const [branchName, setBranchName] = useState('');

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
    setStoredGeminiApiKey(geminiKey.trim());
    playCashRegisterChime();
    notify('บันทึกแล้ว');
  };

  const handleConnectCloud = async () => {
    setCloudMsg('');
    setIsConnectingCloud(true);
    const res = await connectSupabase(cloudUrl.trim(), cloudKey.trim());
    setIsConnectingCloud(false);
    if (res.success) {
      notify('เชื่อมต่อฐานข้อมูลคลาวด์สำเร็จ');
    } else {
      setCloudMsg('เชื่อมต่อไม่สำเร็จ: ' + res.message);
    }
  };

  const handleTestGemini = async () => {
    setIsTestingGemini(true);
    setGeminiStatus('');
    const res = await testGeminiApiKey(geminiKey.trim());
    setIsTestingGemini(false);
    if (res.success) {
      setGeminiStatus('เชื่อมต่อ Gemini AI สำเร็จ');
      playCashRegisterChime();
    } else {
      setGeminiStatus(res.error || 'เชื่อมต่อไม่สำเร็จ');
      playErrorBuzz();
    }
  };

  const handleExportBackup = () => {
    const data = exportStoreBackup();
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
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}'));
        const res = restoreStoreBackup(parsed);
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
            จัดการข้อมูลร้าน ป้าย QR รับเงิน พนักงาน สาขา แพ็กเกจ การเชื่อมต่อคลาวด์ และสำรองข้อมูล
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
            <img
              src={permanentQrImage}
              alt="QR รับเงิน"
              className="w-40 h-40 object-contain border rounded p-2 bg-white"
              onError={(e) => { e.currentTarget.src = '/qr-promptpay.png'; }}
            />
          </div>
          <input ref={qrInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleQrFileUpload} />
          <button type="button" className="btn btn-secondary w-full mb-2" onClick={() => qrInputRef.current?.click()}>
            <Upload size={16} />
            <span>อัปโหลดรูปป้าย QR ใหม่</span>
          </button>
          <p className="text-xs text-muted">
            แนะนำให้ตรวจสอบยอดโอนเข้าบัญชีจริงก่อนกดยืนยัน ระบบจะไม่แสดงว่าตรวจสอบเงินโอนสำเร็จอัตโนมัติ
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
              <span>ยังไม่ได้ตั้งรหัส PIN เจ้าของร้าน (ระบบไม่ใช้ 1234 อัตโนมัติสำหรับร้านจริง) กรุณาตั้งรหัส 4–6 หลักด้านล่าง</span>
            </div>
          )}
          <div className="form-group">
            <label className="form-label">
              {settings.adminPinHash
                ? 'เปลี่ยนรหัส PIN เจ้าของร้าน (4-6 หลัก — เข้ารหัส PBKDF2-SHA256)'
                : 'ตั้งรหัส PIN เจ้าของร้าน (4-6 หลัก — เข้ารหัส PBKDF2-SHA256)'}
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

        {/* 4. Optional Gemini AI Vision Key */}
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Key size={18} className="text-primary" />
            <span>อ่านฉลากสินค้าด้วย Gemini AI (ทางเลือก)</span>
          </h3>
          <p className="text-xs text-muted mb-3">
            ระบบไม่ฝัง API Key ในโค้ด คุณสามารถใช้ OCR ออฟไลน์ฟรีได้ทันที หรือใส่ Google Gemini API Key ของตนเองที่นี่
          </p>
          <div className="flex gap-2 mb-2">
            <input
              type="password"
              className="form-control font-mono text-xs flex-1"
              placeholder="วาง Gemini API Key ของคุณ (ไม่บังคับ)"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
            />
            <button type="button" className="btn btn-secondary btn-sm" disabled={isTestingGemini || !geminiKey.trim()} onClick={handleTestGemini}>
              {isTestingGemini ? 'กำลังทดสอบ...' : 'ทดสอบ'}
            </button>
          </div>
          {geminiStatus && <p className="text-xs font-medium">{geminiStatus}</p>}
        </div>

        {/* 5. Database & Offline Sync */}
        <div className="pos-card-box">
          <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
            <h3 className="card-box-title mb-0">
              <Cloud size={18} className="text-primary" />
              <span>ฐานข้อมูลและการซิงก์ข้ามเครื่อง</span>
            </h3>
            <span className={`status-pill ${authMode === 'cloud_supabase' && isCloudConnected ? 'status-normal' : 'status-low'}`}>
              {authMode === 'demo'
                ? 'ร้านตัวอย่าง (ในเครื่อง)'
                : authMode === 'cloud_supabase' && isCloudConnected
                ? `คลาวด์ Supabase (${cloudSyncStatus})`
                : 'เฉพาะเบราว์เซอร์นี้ (ยังไม่ซิงก์ข้ามเครื่อง)'}
            </span>
          </div>
          <p className="text-xs text-muted mb-3">
            {authMode === 'cloud_supabase' && isCloudConnected
              ? 'บัญชีนี้เชื่อมต่อฐานข้อมูลคลาวด์ Supabase แล้ว สามารถเข้าใช้งานร้านเดียวกันจากเครื่องอื่นได้ และยังขายออฟไลน์ด้วย IndexedDB ได้เมื่อเน็ตหลุด'
              : 'ตอนนี้ข้อมูลเก็บใน IndexedDB ของเบราว์เซอร์นี้เท่านั้น (ขายออฟไลน์ได้ แต่ยังไม่ซิงก์ไปเครื่องอื่นจนกว่าจะเชื่อมต่อ Supabase และเข้าสู่ระบบบัญชีคลาวด์)'}
            {' '}คิวรอซิงก์ปัจจุบัน: <strong>{pendingSyncCount} รายการ</strong>
          </p>
          <div className="form-group">
            <label className="form-label">Supabase Project URL</label>
            <input type="text" className="form-control font-mono text-xs" placeholder="https://xxx.supabase.co" value={cloudUrl} onChange={(e) => setCloudUrl(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Supabase Anon Publishable Key</label>
            <input type="password" className="form-control font-mono text-xs" placeholder="eyJ..." value={cloudKey} onChange={(e) => setCloudKey(e.target.value)} />
          </div>
          {cloudMsg && <p className="text-xs text-danger mb-2">{cloudMsg}</p>}
          <div className="flex gap-2 flex-wrap">
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleConnectCloud} disabled={isConnectingCloud}>
              {isConnectingCloud ? 'กำลังตรวจสอบ...' : 'เชื่อมต่อ / ทดสอบ'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => triggerSyncNow()}>
              <RefreshCw size={14} />
              <span>ซิงก์ตอนนี้</span>
            </button>
            {isCloudConnected && (
              <button type="button" className="btn btn-outline-danger btn-sm" onClick={disconnectSupabase}>
                ตัดการเชื่อมต่อคลาวด์
              </button>
            )}
          </div>
        </div>

        {/* 6. Backup & Restore */}
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Database size={18} className="text-primary" />
            <span>สำรองและกู้คืนข้อมูลร้าน (PDPA Export)</span>
          </h3>
          <p className="text-xs text-muted mb-3">
            ส่งออกสินค้า ประวัติบิล สต็อก ค่าใช้จ่าย และสมาชิกทั้งหมดเป็นไฟล์ JSON เพื่อเก็บสำรองหรือย้ายเครื่องได้ทุกเมื่อ
          </p>
          <div className="flex flex-col gap-2">
            <button type="button" className="btn btn-secondary w-full" onClick={handleExportBackup}>
              <Download size={16} />
              <span>ส่งออกไฟล์สำรองข้อมูลทั้งร้าน (JSON)</span>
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
          {/* Subscription */}
          <div className="pos-card-box">
            <h3 className="card-box-title">
              <CreditCard size={18} className="text-primary" />
              <span>แพ็กเกจร้านค้าปัจจุบัน: {effectivePlanInfo.plan.nameTh}</span>
            </h3>
            <p className="text-xs text-muted mb-3">{PAYMENT_GATEWAY_STATUS.messageTh}</p>
            {effectivePlanInfo.noticeTh && (
              <div className="inline-alert inline-alert-warning mb-3">{effectivePlanInfo.noticeTh}</div>
            )}
            <div className="flex flex-wrap gap-2">
              {Object.values(plansCatalog).map((pl) => (
                <button
                  key={pl.code}
                  type="button"
                  className={`btn btn-sm ${effectivePlanInfo.effectiveCode === pl.code ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    updateStoreSubscription(activeStore.id, {
                      planCode: pl.code,
                      status: pl.code === 'free' ? 'active' : 'trialing',
                      trialEndsAt: pl.code === 'free' ? null : new Date(Date.now() + 14 * 86400000).toISOString(),
                    });
                    notify(`เปลี่ยนเป็นแพ็กเกจ ${pl.nameTh} (โหมดทดลอง 14 วัน) แล้ว`);
                  }}
                >
                  {pl.code === 'free' ? 'ฟรี (0฿)' : `ทดลองใช้ ${pl.nameTh} (${pl.priceMonthlyBaht}฿)`}
                </button>
              ))}
            </div>
          </div>

          {/* Staff & RBAC */}
          <div className="pos-card-box">
            <h3 className="card-box-title">
              <Users size={18} className="text-primary" />
              <span>พนักงานและสิทธิ์การใช้งาน ({activeStore.members?.length || 1} คน)</span>
            </h3>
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
            <form onSubmit={handlePasswordChange} className="mb-3">
              <div className="form-row">
                <input type="password" className="form-control form-control-sm flex-1" placeholder="รหัสผ่านเดิม" value={curPass} onChange={(e) => setCurPass(e.target.value)} required />
                <input type="password" className="form-control form-control-sm flex-1" placeholder="รหัสผ่านใหม่ (8+ ตัว)" value={nextPass} onChange={(e) => setNextPass(e.target.value)} minLength={8} required />
              </div>
              <button type="submit" className="btn btn-secondary btn-sm w-full mt-2">เปลี่ยนรหัสผ่าน</button>
            </form>
            <button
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
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
