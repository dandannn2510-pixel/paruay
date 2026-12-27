import React, { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  BookOpen,
  ShoppingCart,
  Package,
  TrendingUp,
  ChevronRight,
  ChevronLeft,
  X,
  Smartphone,
  Scale,
  ArrowRight,
  HelpCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';

const TOUR_STEPS = [
  {
    id: 'sell',
    icon: ShoppingCart,
    title: '1. คิดเงินและสแกนสินค้าหน้าร้าน',
    summary: 'แตะการ์ดสินค้า ยิงบาร์โค้ดจากเครื่องยิง หรือกดปุ่ม "สแกน" เพื่อใช้กล้องมือถือก็ได้',
    tips: [
      'สินค้าที่มีแพ็ก (เช่น น้ำดื่ม 1 แพ็ก 12 ขวด) กดขายได้ทั้งขวดและยกแพ็ก ระบบตัดสต็อกจากกองเดียวกัน',
      'กดคีย์ลัด F2 เพื่อค้นหา, F4 พักบิล, F9 เพื่อเก็บเงินได้ทันทีบนคอมพิวเตอร์',
    ],
    actionLabel: 'ไปหน้าขายสินค้า',
    targetView: 'pos',
  },
  {
    id: 'weight',
    icon: Scale,
    title: '2. ขายของสดชั่งน้ำหนัก หรือบอกเป็นเงิน',
    summary: 'เหมาะกับหมู ไก่ ผัก ผลไม้ และข้าวสารตักแบ่งขาย',
    tips: [
      'เลือกได้ 2 แบบ: ใส่น้ำหนักจริง (กก.) หรือใส่จำนวนเงินที่ลูกค้าบอก เช่น "หมู 50 บาท"',
      'ระบบคำนวณน้ำหนักให้อัตโนมัติ (เช่น 160 ฿/กก. ซื้อ 50 ฿ = 312.5 กรัม) และตัดสต็อกตรงจริง',
    ],
    actionLabel: 'ลองขายของสดที่หน้า POS',
    targetView: 'pos',
  },
  {
    id: 'stock',
    icon: Package,
    title: '3. เพิ่มสินค้า รับของเข้า และตรวจนับสต็อก',
    summary: 'จัดการคลังสินค้าให้รู้เสมอว่าของอะไรใกล้หมดและควรสั่งอะไรเพิ่ม',
    tips: [
      'เพิ่มสินค้าใหม่ได้หลายวิธี: กรอกเร็ว, ถ่าย 2 รูป (ฉลาก + บาร์โค้ด), เลือกจากคลังสินค้ากลาง หรือนำเข้าไฟล์ CSV/Excel',
      'เวลารับของเข้าเป็นแพ็กหรือลัง ระบุหน่วยบรรจุได้เลย ระบบจะแปลงเข้าสต็อกหน่วยย่อยและคิดต้นทุนเฉลี่ยให้',
    ],
    actionLabel: 'ไปหน้าคลังสินค้า',
    targetView: 'inventory',
  },
  {
    id: 'finance',
    icon: TrendingUp,
    title: '4. เปิดกะ ดูยอดขาย กำไรจริง และปิดกะปลายวัน',
    summary: 'รู้ยอดขายสุทธิ ต้นทุน กำไรขั้นต้น และเงินสดที่ควรเหลือในลิ้นชักทุกวัน',
    tips: [
      'ก่อนเริ่มขายแนะนำให้เปิดกะและใส่เงินทอนตั้งต้น ปลายวันนับเงินสดจริงใส่ระบบเพื่อเช็กเงินขาด-เกิน',
      'บันทึกค่าน้ำ ค่าไฟ ค่าเช่า ในช่อง "ค่าใช้จ่ายดำเนินงาน" แยกจากการซื้อของเข้าสต็อก',
    ],
    actionLabel: 'ไปหน้ารายงานและปิดกะ',
    targetView: 'reports',
  },
  {
    id: 'mobile',
    icon: Smartphone,
    title: '5. ใช้มือถือเป็นปืนสแกน และติดตั้งเป็นแอป (Offline)',
    summary: 'ใช้ได้ทั้งมือถือ แท็บเล็ต และคอมพิวเตอร์ แม้เน็ตที่ร้านหลุดก็ยังขายเงินสดต่อได้',
    tips: [
      'กดปุ่ม "ต่อมือถือ" บนหน้าขาย แล้วสแกน QR ด้วยมือถืออีกเครื่องเพื่อใช้เป็นปืนสแกนไร้สายได้ฟรี',
      'กดเมนูเบราว์เซอร์ -> "เพิ่มไปยังหน้าจอหลัก (Add to Home Screen)" เพื่อเปิดใช้งานเหมือนแอปจริง',
    ],
    actionLabel: 'ตั้งค่าร้านและป้าย QR',
    targetView: 'settings',
  },
];

/**
 * Compact Getting-Started Progress Checklist (shown to new stores until completed or dismissed)
 */
export function GettingStartedBanner({ onNavigate, onOpenTour }) {
  const { storeId, products, salesHistory, activeShift, settings, openNewShift } = useStore();
  const { isDemoMode } = useAuth();
  const storageKey = `paruay_onboarding_checklist_hidden_${storeId}`;

  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });
  const [collapsed, setCollapsed] = useState(false);

  const tasks = [
    {
      id: 'products',
      label: 'มีสินค้าพร้อมขายในร้าน',
      done: products.filter((p) => p.active !== false).length > 0,
      actionLabel: 'เพิ่มสินค้า',
      onAction: () => onNavigate('productHub'),
    },
    {
      id: 'shift',
      label: 'เปิดกะใส่เงินทอนตั้งต้น',
      done: Boolean(activeShift),
      actionLabel: 'เปิดกะ 1,000฿',
      onAction: () => openNewShift(1000),
    },
    {
      id: 'first_sale',
      label: 'ลองขายสินค้าบิลแรก',
      done: salesHistory.length > 0,
      actionLabel: 'ไปหน้าขาย',
      onAction: () => onNavigate('pos'),
    },
    {
      id: 'qr',
      label: 'ตั้งชื่อร้านและป้าย QR รับเงิน',
      done: Boolean(settings.shopPhone || (settings.permanentQrImage && settings.permanentQrImage !== '/qr-promptpay.png')),
      actionLabel: 'ตั้งค่าร้าน',
      onAction: () => onNavigate('settings'),
    },
  ];

  const doneCount = tasks.filter((t) => t.done).length;
  const allDone = doneCount === tasks.length;

  if (dismissed || allDone) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      // ignore
    }
  };

  return (
    <section className="guide-checklist-card" aria-label="ขั้นตอนเริ่มต้นใช้งานร้าน">
      <div className="guide-checklist-head">
        <div className="flex items-center gap-2 min-w-0">
          <div className="guide-progress-badge tabular-nums">
            {doneCount}/{tasks.length}
          </div>
          <div className="min-w-0">
            <h3 className="guide-checklist-title">
              {isDemoMode ? 'เริ่มต้นทดลองร้านตัวอย่าง' : 'เริ่มต้นตั้งค่าร้านของคุณ'}
            </h3>
            <p className="guide-checklist-sub">
              ทำครบ 4 ขั้นตอนนี้ก็พร้อมขายจริงหน้าร้านได้ทันที
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button type="button" className="btn btn-secondary btn-xs" onClick={onOpenTour}>
            <BookOpen size={14} />
            <span>สอนวิธีใช้ (5 ขั้นตอน)</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? 'แสดงรายการ' : 'ย่อ'}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={handleDismiss}
            title="ซ่อนรายการแนะนำนี้"
            aria-label="ซ่อนรายการแนะนำ"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="guide-checklist-grid">
          {tasks.map((task) => (
            <div key={task.id} className={`guide-task-item ${task.done ? 'is-done' : ''}`}>
              <div className="flex items-center gap-2 min-w-0">
                {task.done ? (
                  <CheckCircle2 size={18} className="text-success shrink-0" />
                ) : (
                  <Circle size={18} className="text-muted shrink-0" />
                )}
                <span className="guide-task-label">{task.label}</span>
              </div>
              {!task.done && (
                <button type="button" className="btn btn-secondary btn-xs shrink-0" onClick={task.onAction}>
                  <span>{task.actionLabel}</span>
                  <ArrowRight size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Interactive 5-Step Walkthrough Modal ("วิธีใช้งานพารวย")
 */
export function InteractiveGuideModal({ isOpen, onClose, onNavigate }) {
  const [stepIdx, setStepIdx] = useState(0);

  if (!isOpen) return null;

  const current = TOUR_STEPS[stepIdx];
  const Icon = current.icon;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content guide-tour-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <HelpCircle size={20} className="text-primary" />
            <div>
              <h3 className="modal-title">คู่มือเริ่มใช้งานพารวย</h3>
              <p className="modal-subtitle">ขั้นตอนที่ {stepIdx + 1} จาก {TOUR_STEPS.length}</p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="ปิดคู่มือ">
            <X size={18} />
          </button>
        </div>

        <div className="guide-tour-body">
          {/* Step dots */}
          <div className="guide-step-dots" role="tablist" aria-label="หัวข้อวิธีใช้งาน">
            {TOUR_STEPS.map((st, idx) => (
              <button
                key={st.id}
                type="button"
                role="tab"
                aria-selected={idx === stepIdx}
                className={`guide-dot-btn ${idx === stepIdx ? 'active' : ''}`}
                onClick={() => setStepIdx(idx)}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <div className="guide-step-card">
            <div className="guide-step-icon-wrap">
              <Icon size={24} />
            </div>
            <h4 className="guide-step-heading">{current.title}</h4>
            <p className="guide-step-summary">{current.summary}</p>
            <ul className="guide-step-tips">
              {current.tips.map((tip, i) => (
                <li key={i}>
                  <CheckCircle2 size={15} className="text-success shrink-0" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>

          {onNavigate && (
            <button
              type="button"
              className="btn btn-secondary w-full mt-3"
              onClick={() => {
                onNavigate(current.targetView);
                onClose();
              }}
            >
              <span>{current.actionLabel}</span>
              <ArrowRight size={15} />
            </button>
          )}
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={stepIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft size={16} />
            <span>ก่อนหน้า</span>
          </button>

          {stepIdx < TOUR_STEPS.length - 1 ? (
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
            >
              <span>ถัดไป</span>
              <ChevronRight size={16} />
            </button>
          ) : (
            <button type="button" className="btn btn-primary flex-1" onClick={onClose}>
              <CheckCircle2 size={16} />
              <span>เข้าใจแล้ว เริ่มใช้งานเลย</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
