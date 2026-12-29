import React, { useState } from 'react';
import {
  Store,
  ShoppingBasket,
  Fish,
  Coffee,
  Scale,
  Package,
  FileSpreadsheet,
  Barcode,
  Camera,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Check,
  Database,
} from 'lucide-react';
import { useAuth, hasLegacyV1Data } from '../context/AuthContext';

const STORE_TYPES = [
  { id: 'grocery', label: 'ร้านขายของชำ', desc: 'ขนม เครื่องดื่ม ของแห้ง ของใช้ประจำวัน', icon: ShoppingBasket },
  { id: 'minimart', label: 'มินิมาร์ท', desc: 'สินค้าบาร์โค้ดหลากหลาย ขายเร็วหลายรายการ', icon: Store },
  { id: 'fresh_market', label: 'ร้านขายของสด', desc: 'เนื้อสัตว์ ผัก ผลไม้ ชั่งน้ำหนักและขายตามงบ', icon: Fish },
  { id: 'beverage', label: 'ร้านเครื่องดื่ม', desc: 'น้ำดื่ม น้ำอัดลม ขายทั้งขวดและยกแพ็ก', icon: Coffee },
  { id: 'bulk', label: 'ร้านสินค้าแบ่งขาย', desc: 'ข้าวสาร เครื่องปรุง ของตักชั่งกิโล', icon: Scale },
  { id: 'general', label: 'ร้านค้าทั่วไป', desc: 'เบ็ดเตล็ด ของใช้ และสินค้าหน้าร้านทั่วไป', icon: Package },
];

const SETUP_METHODS = [
  { id: 'starter_pack', label: 'ใช้ชุดสินค้าเริ่มต้นตามประเภทร้าน', desc: 'มีสินค้าพื้นฐานพร้อมแก้ราคาแล้วเริ่มขายได้ทันที', icon: Sparkles },
  { id: 'product_hub', label: 'เลือกจากคลังสินค้ากลางพารวย', desc: 'เลือกสินค้าที่ใช้บ่อยในร้านค้าไทยเข้าคลังทีเดียว', icon: Database },
  { id: 'empty', label: 'เริ่มจากร้านเปล่า', desc: 'ไม่ใส่สินค้าตัวอย่าง เพิ่มเฉพาะของที่มีจริงในร้าน', icon: Store },
  { id: 'import_excel', label: 'นำเข้าจากไฟล์ Excel / CSV', desc: 'อัปโหลดรายการสินค้าเดิมที่มีอยู่แล้ว', icon: FileSpreadsheet },
  { id: 'scan_barcode', label: 'สแกนบาร์โค้ดเพิ่มสินค้า', desc: 'ใช้กล้องมือถือหรือเครื่องยิงสแกนของบนชั้น', icon: Barcode },
  { id: 'photo_ocr', label: 'ถ่ายภาพสินค้า / อ่านฉลาก', desc: 'ถ่ายรูปฉลากเพื่อช่วยกรอกชื่อสินค้า', icon: Camera },
];

export function OnboardingView({ onComplete }) {
  const { createStore, currentUser } = useAuth();
  const [step, setStep] = useState(1);
  const [storeName, setStoreName] = useState('');
  const [storeType, setStoreType] = useState('grocery');
  const [setupMethod, setSetupMethod] = useState('starter_pack');
  const [importLegacy, setImportLegacy] = useState(hasLegacyV1Data());
  const [error, setError] = useState('');

  const legacyExists = hasLegacyV1Data();

  const handleFinish = async () => {
    setError('');
    const res = await createStore({
      name: storeName.trim(),
      storeType,
      setupMethod,
      importLegacy,
    });
    if (!res.success) {
      setError(res.error);
      return;
    }
    onComplete?.({ store: res.store, setupMethod });
  };

  return (
    <div className="onboarding-page">
      <div className="onboarding-card">
        <div className="onboarding-header">
          <img src="/logo.png" alt="พารวย" className="auth-logo" />
          <div>
            <h1 className="onboarding-title">เปิดร้านของคุณบนพารวย</h1>
            <p className="onboarding-sub">
              สวัสดีคุณ {currentUser?.fullName || 'เจ้าของร้าน'} — ตั้งค่า 4 ขั้นตอนสั้นๆ เพื่อเริ่มขายใน 3 นาที
            </p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="onboarding-steps-bar" aria-label="ขั้นตอนการเปิดร้าน">
          {[
            { num: 1, label: 'ตั้งชื่อร้าน' },
            { num: 2, label: 'ประเภทร้าน' },
            { num: 3, label: 'เพิ่มสินค้า' },
            { num: 4, label: 'เริ่มขาย' },
          ].map((item) => (
            <div
              key={item.num}
              className={`onboarding-step-pill ${step === item.num ? 'active' : step > item.num ? 'done' : ''}`}
            >
              <span className="step-circle">{step > item.num ? <Check size={14} /> : item.num}</span>
              <span>{item.label}</span>
            </div>
          ))}
        </div>

        {error && <div className="inline-alert inline-alert-danger mb-3">{error}</div>}

        {step === 1 && (
          <div className="onboarding-body">
            <h2 className="step-heading">ร้านของคุณชื่ออะไร?</h2>
            <p className="step-hint">ชื่อนี้จะแสดงบนหัวบิล ใบเสร็จ และหน้าร้านออนไลน์ (แก้ไขภายหลังได้)</p>
            <div className="form-group mt-3">
              <label className="form-label" htmlFor="store-name-input">ชื่อร้านค้า</label>
              <input
                id="store-name-input"
                type="text"
                className="form-control form-control-lg"
                placeholder="เช่น ร้านชำป้าแดง, มินิมาร์ทสุขใจ"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                autoFocus
              />
            </div>

            {legacyExists && (
              <label className="legacy-migrate-box">
                <input
                  type="checkbox"
                  checked={importLegacy}
                  onChange={(e) => setImportLegacy(e.target.checked)}
                />
                <div>
                  <strong>พบข้อมูลสินค้าและประวัติการขายเดิมในเครื่องนี้</strong>
                  <span>นำเข้าข้อมูลเดิมทั้งหมดเข้าสู่ร้านนี้โดยไม่ลบประวัติเดิม</span>
                </div>
              </label>
            )}

            <div className="onboarding-actions">
              <button
                type="button"
                className="btn btn-primary btn-large"
                disabled={!storeName.trim()}
                onClick={() => setStep(2)}
              >
                <span>ถัดไป</span>
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="onboarding-body">
            <h2 className="step-heading">เลือกประเภทร้านของคุณ</h2>
            <p className="step-hint">ระบบจะจัดหมวดหมู่และหน่วยนับเริ่มต้นให้เหมาะกับงานขายของคุณ</p>
            <div className="onboarding-option-grid">
              {STORE_TYPES.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`option-tile ${storeType === item.id ? 'selected' : ''}`}
                    onClick={() => setStoreType(item.id)}
                  >
                    <Icon size={20} className="option-tile-icon" />
                    <div className="option-tile-text">
                      <strong>{item.label}</strong>
                      <span>{item.desc}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="onboarding-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
                <ArrowLeft size={16} />
                <span>ย้อนกลับ</span>
              </button>
              <button type="button" className="btn btn-primary btn-large" onClick={() => setStep(3)}>
                <span>ถัดไป</span>
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="onboarding-body">
            <h2 className="step-heading">ต้องการเริ่มเพิ่มสินค้าด้วยวิธีไหน?</h2>
            <p className="step-hint">คุณสามารถเพิ่มหรือนำเข้าสินค้าเพิ่มภายหลังได้ทุกวิธี</p>
            <div className="onboarding-option-grid">
              {SETUP_METHODS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`option-tile ${setupMethod === item.id ? 'selected' : ''}`}
                    onClick={() => setSetupMethod(item.id)}
                  >
                    <Icon size={20} className="option-tile-icon" />
                    <div className="option-tile-text">
                      <strong>{item.label}</strong>
                      <span>{item.desc}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="onboarding-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setStep(2)}>
                <ArrowLeft size={16} />
                <span>ย้อนกลับ</span>
              </button>
              <button type="button" className="btn btn-primary btn-large" onClick={() => setStep(4)}>
                <span>ถัดไป</span>
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="onboarding-body">
            <h2 className="step-heading">พร้อมเปิดร้านแล้ว</h2>
            <p className="step-hint">ตรวจสอบข้อมูลร้านของคุณก่อนเข้าสู่หน้าขายสินค้า</p>
            <div className="onboarding-summary-list">
              <div className="summary-row">
                <span>ชื่อร้าน</span>
                <strong>{storeName}</strong>
              </div>
              <div className="summary-row">
                <span>ประเภทร้าน</span>
                <strong>{STORE_TYPES.find((t) => t.id === storeType)?.label}</strong>
              </div>
              <div className="summary-row">
                <span>วิธีเริ่มสินค้า</span>
                <strong>
                  {importLegacy
                    ? 'นำเข้าข้อมูลเดิมที่มีในเครื่อง'
                    : SETUP_METHODS.find((m) => m.id === setupMethod)?.label}
                </strong>
              </div>
              <div className="summary-row">
                <span>การใช้งาน</span>
                <strong>รุ่นทดลองฟรี (Beta) โปรดจดยอดขายแยกไว้และตรวจยอดกับเงินจริงทุกวัน เก็บสำเนาข้อมูลไว้อีกที่ด้วย ไฟล์ JSON อาจมีประวัติไม่ครบ ระบบพนักงานใช้ได้เฉพาะเครื่องนี้ ยังไม่ซิงก์ข้ามเครื่อง</strong>
              </div>
            </div>

            <div className="onboarding-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setStep(3)}>
                <ArrowLeft size={16} />
                <span>ย้อนกลับ</span>
              </button>
              <button type="button" className="btn btn-primary btn-large" onClick={handleFinish}>
                <Check size={18} />
                <span>เปิดร้านและเริ่มขายเลย</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
