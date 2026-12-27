import React from 'react';
import { ArrowLeft, BookOpen, Barcode, Scale, Package, WifiOff, Database, Gift } from 'lucide-react';

const GUIDES = [
  {
    icon: Barcode,
    title: 'วิธีใช้มือถือสแกนบาร์โค้ดและต่อปืนสแกนไร้สาย',
    steps: [
      'กดปุ่ม "เปิดกล้อง" บนหน้าขายเพื่อใช้กล้องเครื่องปัจจุบันยิงบาร์โค้ดได้ทันที',
      'หากใช้แท็บเล็ตหรือคอมพิวเตอร์เป็นเครื่องแคชเชียร์ ให้กด "ต่อมือถือสแกน" แล้วเปิดลิงก์หรือกรอกรหัส 4 หลักบนมือถือ',
      'รองรับเครื่องยิงบาร์โค้ด USB และ Bluetooth โดยไม่ต้องตั้งค่าเพิ่ม เพียงเสียบแล้วสแกนได้เลย',
    ],
  },
  {
    icon: Scale,
    title: 'วิธีขายสินค้าชั่งน้ำหนักและขายตามงบที่ลูกค้าบอก',
    steps: [
      'ตั้งชนิดสินค้าเป็น "ชั่งน้ำหนัก (กก.)" และกรอกราคาขายต่อกิโลกรัม เช่น หมูเนื้อแดง 160 บาท/กก.',
      'ตอนขายสามารถเลือก "ระบุตามน้ำหนัก" หรือ "ระบุเป็นจำนวนเงิน" เช่น ลูกค้าขอซื้อ 50 บาท',
      'ระบบจะคำนวณน้ำหนักได้ 312.5 กรัม และตัดสต็อกตามปริมาณจริงที่ยืนยัน',
    ],
  },
  {
    icon: Package,
    title: 'วิธีจัดการสินค้าขายทั้งแพ็กและขายปลีก (กองสต็อกเดียวกัน)',
    steps: [
      'ตั้งหน่วยฐาน (Base Unit) เป็นหน่วยย่อยที่สุด เช่น "ขวด" หรือ "ซอง"',
      'เพิ่มหน่วยขายแบบแพ็กพร้อมอัตราแปลง เช่น 1 แพ็ก = 12 ขวด และราคาขายแพ็ก',
      'รับของเข้า 10 แพ็ก สต็อกจะเพิ่ม 120 ขวด เมื่อขาย 1 แพ็กกับอีก 3 ขวด สต็อกจะเหลือ 105 ขวดตรงกันเสมอ',
    ],
  },
  {
    icon: WifiOff,
    title: 'การใช้งานเมื่ออินเทอร์เน็ตหลุด (Offline-First)',
    steps: [
      'ติดตั้งเว็บไซต์เป็นแอปบนหน้าจอหลักผ่านปุ่ม "เพิ่มไปยังหน้าจอหลัก" ของเบราว์เซอร์',
      'เมื่อเน็ตหลุดยังสามารถเปิดหน้าขาย ค้นหาสินค้าในเครื่อง คิดเงินสด และเก็บคิวบิลไว้ได้',
      'เมื่อกลับมาออนไลน์ระบบจะซิงก์บิลขายขึ้นคลาวด์อัตโนมัติพร้อมตรวจสอบไม่ให้บันทึกบิลซ้ำ',
    ],
  },
  {
    icon: Database,
    title: 'วิธีสำรองและกู้คืนข้อมูลร้านค้า',
    steps: [
      'ไปที่เมนู "ตั้งค่าร้าน" เลือก "ส่งออกไฟล์สำรองข้อมูลทั้งร้าน (JSON)" เพื่อเก็บไว้ในเครื่องหรือ Google Drive',
      'หากย้ายเครื่องหรือต้องการกู้คืนข้อมูล สามารถอัปโหลดไฟล์สำรอง JSON กลับเข้าระบบได้ทันที',
    ],
  },
  {
    icon: Gift,
    title: 'โปรแกรมแนะนำเพื่อนเจ้าของร้าน (Referral)',
    steps: [
      'เมื่อเปิดร้านและมีรายการขายจริงแล้ว เจ้าของร้านจะได้รับลิงก์แนะนำร้านค้าใหม่ในหน้าตั้งค่า',
      'ระบบจะตรวจสอบว่ามีการเปิดร้านและใช้งานจริงก่อนมอบสิทธิ์ทดลองแพ็กเกจ Pro เพิ่มเติม (อยู่ระหว่างเตรียมเชื่อมต่อระบบยืนยันอัตโนมัติ)',
    ],
  },
];

export function HelpCenterView({ onBack, onStartSignup }) {
  return (
    <div className="landing-shell">
      <header className="landing-nav">
        <div className="landing-container landing-nav-inner">
          <div className="flex items-center gap-3">
            {onBack && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
                <ArrowLeft size={16} />
                <span>กลับ</span>
              </button>
            )}
            <div className="landing-brand">
              <img src="/logo.png" alt="พารวย" className="landing-logo" />
              <div className="landing-brand-text">
                <span className="landing-brand-name">ศูนย์ช่วยเหลือพารวย</span>
                <span className="landing-brand-sub">คู่มือการใช้งานจริงสำหรับเจ้าของร้านค้า</span>
              </div>
            </div>
          </div>
          {onStartSignup && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onStartSignup}>
              สร้างร้านฟรี
            </button>
          )}
        </div>
      </header>

      <main className="landing-container py-6">
        <div className="landing-section-head mb-6">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BookOpen size={24} className="text-primary" />
            <span>คู่มือเริ่มต้นใช้งานพารวย POS</span>
          </h1>
          <p className="text-muted">สรุปวิธีใช้งานฟีเจอร์หลักแบบสั้น กระชับ ทำตามได้ทันที</p>
        </div>

        <div className="help-guides-grid">
          {GUIDES.map((g, idx) => {
            const Icon = g.icon;
            return (
              <article key={idx} className="pos-card-box">
                <h2 className="card-box-title">
                  <Icon size={18} className="text-primary" />
                  <span>{g.title}</span>
                </h2>
                <ol className="help-steps-list">
                  {g.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}
