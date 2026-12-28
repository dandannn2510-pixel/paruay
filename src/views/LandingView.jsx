import React, { useState } from 'react';
import {
  Camera,
  Scale,
  PackageCheck,
  TrendingUp,
  Barcode,
  Cloud,
  Check,
  ArrowRight,
  Store,
  Calculator,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  X,
  Plus,
  ShoppingCart,
  Menu,
} from 'lucide-react';
import { BETA_BADGE_LABEL, BETA_NOTICE_TH } from '../utils/plans';
import { calcWeightFromBudget, formatBaht } from '../utils/money';

const DEMO_MINI_ITEMS = [
  { id: 'd1', name: 'น้ำดื่ม 600 มล.', price: 7, unit: 'ขวด', weighted: false },
  { id: 'd2', name: 'น้ำดื่ม (แพ็ก 12 ขวด)', price: 58, unit: 'แพ็ก', weighted: false },
  { id: 'd3', name: 'บะหมี่ต้มยำกุ้ง 55 กรัม', price: 7, unit: 'ซอง', weighted: false },
  { id: 'd4', name: 'หมูเนื้อแดงสด (160 ฿/กก.)', price: 50, unit: '312.5 กรัม', weighted: true },
];

const FAQ_ITEMS = [
  {
    q: 'ต้องซื้อเครื่อง POS หรืออุปกรณ์เพิ่มไหม?',
    a: 'ไม่ต้องครับ ใช้มือถือ แท็บเล็ต หรือคอมพิวเตอร์ที่มีอยู่แล้วเปิดผ่านเบราว์เซอร์ได้เลย และติดตั้งเป็นแอปบนหน้าจอหลักได้ ถ้ามีเครื่องยิงบาร์โค้ด USB หรือ Bluetooth อยู่แล้วก็ต่อใช้งานร่วมกันได้ทันที',
  },
  {
    q: 'ขายของสดที่ลูกค้าบอกเป็นเงิน เช่น หมู 50 บาท ได้ไหม?',
    a: 'ได้ครับ เลือกสินค้าแล้วใส่จำนวนเงิน เช่น 50 บาท ระบบจะคำนวณน้ำหนักให้ทันที (เช่น หมู 160 บาท/กก. ซื้อ 50 บาท = 312.5 กรัม) และตัดสต็อกตามปริมาณจริงที่ยืนยัน',
  },
  {
    q: 'ถ้าอินเทอร์เน็ตที่ร้านหลุด จะขายต่อได้ไหม?',
    a: 'ได้ครับ ระบบเก็บรายการสินค้าไว้ในเครื่องแบบ Offline-First สามารถค้นหาสินค้า คิดเงินสด และเก็บรายการที่รอซิงก์ไว้ในเครื่องได้ เมื่อเน็ตกลับมาจะซิงก์ข้อมูลให้อัตโนมัติโดยไม่บันทึกบิลซ้ำ',
  },
  {
    q: 'ข้อมูลราคาทุนและยอดขายของร้านจะปลอดภัยไหม?',
    a: 'ข้อมูลของแต่ละร้านแยกออกจากกันอย่างสมบูรณ์ ราคาทุน ราคาขาย สต็อก ยอดขาย และข้อมูลลูกค้าของร้านจะไม่ถูกเผยแพร่ไปยังร้านอื่นหรือฐานข้อมูลสินค้ากลาง',
  },
  {
    q: 'ถ้าลองใช้แล้วเปลี่ยนใจ หรือแพ็กเกจหมดอายุ ข้อมูลจะหายไหม?',
    a: 'ไม่ลบข้อมูลครับ คุณสามารถส่งออกข้อมูลสินค้าและประวัติการขายเป็นไฟล์ CSV หรือ JSON เก็บไว้ได้ตลอดเวลา หากแพ็กเกจหมดอายุระบบจะปรับสิทธิ์ลงเป็นแพ็กเกจฟรีโดยไม่ลบประวัติเดิม',
  },
];

export function LandingView({
  onStartSignup,
  onStartLogin,
  onEnterDemo,
  onOpenTools,
  onOpenHelp,
  onOpenFeedback,
  onOpenPublicShop,
}) {
  // Real interactive mini-POS preview in Hero (no fake screenshot)
  const [miniCart, setMiniCart] = useState([
    { ...DEMO_MINI_ITEMS[0], qty: 2 },
    { ...DEMO_MINI_ITEMS[3], qty: 1 },
  ]);
  const [cashInput, setCashInput] = useState(100);
  const [openFaq, setOpenFaq] = useState(0);
  const [legalModal, setLegalModal] = useState(null); // 'privacy' | 'terms' | 'cookie' | null
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const miniTotal = miniCart.reduce((s, it) => s + it.price * it.qty, 0);
  const miniChange = Math.max(0, cashInput - miniTotal);
  const porkSample = calcWeightFromBudget(50, 160, 0.5);

  const addMiniItem = (item) => {
    setMiniCart((prev) => {
      const idx = prev.findIndex((x) => x.id === item.id);
      if (idx > -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { ...item, qty: 1 }];
    });
  };

  return (
    <div className="landing-shell">
      {/* 1. Navigation Bar */}
      <header className="landing-nav">
        <div className="landing-container landing-nav-inner">
          <a href="#top" className="landing-brand">
            <img src="/logo.png" alt="พารวย" className="landing-logo" />
            <div className="landing-brand-text">
              <span className="landing-brand-name">พารวย</span>
              <span className="landing-brand-sub">PARUAY POS</span>
            </div>
          </a>

          <nav className="landing-nav-links" aria-label="เมนูหลัก">
            <a href="#features">ฟังก์ชัน</a>
            <a href="#how-it-works">วิธีใช้งาน</a>
            <a href="#beta">ช่วงทดลองฟรี</a>
            <button type="button" className="nav-link-btn" onClick={onOpenHelp}>
              คู่มือใช้งาน
            </button>
            <button type="button" className="nav-link-btn" onClick={onOpenTools}>
              เครื่องมือฟรี
            </button>
            {onOpenFeedback && (
              <button type="button" className="nav-link-btn" onClick={onOpenFeedback}>
                แจ้งปัญหา
              </button>
            )}
          </nav>

          <div className="landing-nav-actions">
            <button type="button" className="btn btn-ghost" onClick={onStartLogin}>
              เข้าสู่ระบบ
            </button>
            <button type="button" className="btn btn-primary" onClick={onStartSignup}>
              เริ่มใช้งานฟรี
            </button>
            <button
              type="button"
              className="btn btn-secondary landing-mobile-menu-btn"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="เปิดเมนูนำทาง"
            >
              {mobileNavOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="landing-mobile-menu">
            <a href="#features" onClick={() => setMobileNavOpen(false)}>ฟังก์ชัน</a>
            <a href="#how-it-works" onClick={() => setMobileNavOpen(false)}>วิธีใช้งาน</a>
            <a href="#beta" onClick={() => setMobileNavOpen(false)}>ช่วงทดลองฟรี</a>
            <button type="button" onClick={() => { setMobileNavOpen(false); onOpenHelp(); }}>คู่มือใช้งาน</button>
            <button type="button" onClick={() => { setMobileNavOpen(false); onOpenTools(); }}>เครื่องมือฟรี 10 อย่าง</button>
            {onOpenFeedback && (
              <button type="button" onClick={() => { setMobileNavOpen(false); onOpenFeedback(); }}>แจ้งปัญหา / ส่งความคิดเห็น</button>
            )}
            <div className="landing-mobile-menu-ctas">
              <button type="button" className="btn btn-secondary w-full" onClick={onStartLogin}>เข้าสู่ระบบ</button>
              <button type="button" className="btn btn-primary w-full" onClick={onStartSignup}>สร้างร้านฟรี</button>
            </div>
          </div>
        )}
      </header>

      {/* 2. Hero Section */}
      <main id="top">
        <section className="landing-hero">
          <div className="landing-container landing-hero-grid">
            <div className="landing-hero-copy">
              <span className="beta-tag mb-3 inline-block">{BETA_BADGE_LABEL} — เปิดใช้ครบทุกฟังก์ชัน</span>
              <h1 className="landing-hero-title">ขายของง่ายขึ้น รู้กำไรทุกวัน</h1>
              <p className="landing-hero-desc">
                คิดเงิน เช็กสต็อก ดูยอดขาย ใช้ได้ทั้งมือถือ แท็บเล็ต และคอมพิวเตอร์
                ออกแบบมาเพื่อร้านขายของชำ โชห่วย มินิมาร์ท และร้านขายของสดโดยเฉพาะ
              </p>

              <div className="landing-hero-ctas">
                <button type="button" className="btn btn-primary btn-large" onClick={onStartSignup}>
                  <span>สร้างร้านฟรี</span>
                  <ArrowRight size={18} />
                </button>
                <button type="button" className="btn btn-secondary btn-large" onClick={onEnterDemo}>
                  <Store size={18} />
                  <span>ลองใช้ร้านตัวอย่าง</span>
                </button>
              </div>

              <div className="landing-hero-notes">
                <span><Check size={15} /> ไม่ต้องซื้อเครื่อง POS แพงๆ</span>
                <span><Check size={15} /> ขายของชั่งน้ำหนักและแบ่งแพ็กได้</span>
                <span><Check size={15} /> ส่งออกข้อมูลร้านได้ตลอด</span>
              </div>
            </div>

            {/* Interactive Live Mini-POS Demonstration */}
            <div className="landing-hero-demo" aria-label="ตัวอย่างการคิดเงินจริงของพารวย">
              <div className="demo-frame-bar">
                <div className="flex items-center gap-2">
                  <ShoppingCart size={16} className="text-primary" />
                  <strong>ทดลองกดคิดเงินได้เลย</strong>
                </div>
                <span className="demo-pill-badge">ร้านตัวอย่าง</span>
              </div>

              <div className="demo-mini-products">
                {DEMO_MINI_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="demo-mini-item-btn"
                    onClick={() => addMiniItem(item)}
                  >
                    <div className="demo-mini-item-info">
                      <span className="demo-mini-name">{item.name}</span>
                      <span className="demo-mini-price tabular-nums">{formatBaht(item.price)} ฿ / {item.unit}</span>
                    </div>
                    <Plus size={16} className="text-primary shrink-0" />
                  </button>
                ))}
              </div>

              <div className="demo-mini-receipt">
                <div className="demo-mini-receipt-head">
                  <span>รายการในบิล ({miniCart.reduce((s, i) => s + i.qty, 0)} ชิ้น)</span>
                  <button
                    type="button"
                    className="text-link-btn text-xs"
                    onClick={() => setMiniCart([])}
                  >
                    ล้างบิล
                  </button>
                </div>

                {miniCart.length === 0 ? (
                  <p className="text-xs text-muted py-3 text-center">แตะสินค้าด้านบนเพื่อเพิ่มลงบิล</p>
                ) : (
                  <div className="demo-mini-lines">
                    {miniCart.map((it) => (
                      <div key={it.id} className="demo-mini-line">
                        <span>{it.name} x{it.qty}</span>
                        <strong className="tabular-nums">{formatBaht(it.price * it.qty)} ฿</strong>
                      </div>
                    ))}
                  </div>
                )}

                <div className="demo-mini-summary">
                  <div className="demo-mini-total-row">
                    <span>ยอดรวม</span>
                    <strong className="tabular-nums text-lg">{formatBaht(miniTotal)} บาท</strong>
                  </div>
                  <div className="demo-mini-change-row">
                    <span>รับเงินสด {cashInput} บาท</span>
                    <div className="flex items-center gap-1">
                      {[100, 500].map((v) => (
                        <button
                          key={v}
                          type="button"
                          className={`mini-cash-chip ${cashInput === v ? 'active' : ''}`}
                          onClick={() => setCashInput(v)}
                        >
                          {v}฿
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="demo-mini-change-result">
                    <span>เงินทอน</span>
                    <strong className="tabular-nums text-success">{formatBaht(miniChange)} บาท</strong>
                  </div>
                </div>

                <div className="demo-mini-foot">
                  <span className="text-xs text-muted">
                    ตัวอย่างชั่งน้ำหนัก: หมู 160 ฿/กก. ซื้อ 50 ฿ = {porkSample.weightGrams} กรัม
                  </span>
                  <button type="button" className="btn btn-primary btn-sm" onClick={onEnterDemo}>
                    เปิดร้านตัวอย่างเต็มรูปแบบ
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. System Highlights */}
        <section id="features" className="landing-section">
          <div className="landing-container">
            <div className="landing-section-head">
              <h2>เรียบง่ายสำหรับคนขายของ ครบเครื่องสำหรับเจ้าของร้าน</h2>
              <p>ทุกฟังก์ชันออกแบบจากงานจริงหน้าเคาน์เตอร์ร้านค้าปลีกในไทย</p>
            </div>

            <div className="landing-feature-list">
              <div className="feature-row-item">
                <div className="feature-icon-box"><Camera size={20} /></div>
                <div>
                  <h3>ใช้มือถือสแกนสินค้า</h3>
                  <p>ใช้กล้องมือถือยิงบาร์โค้ดหน้าร้าน หรือเชื่อมมือถือเป็นปืนสแกนไร้สายส่งเข้าแท็บเล็ตและคอมพิวเตอร์ได้ทันที</p>
                </div>
              </div>

              <div className="feature-row-item">
                <div className="feature-icon-box"><Scale size={20} /></div>
                <div>
                  <h3>ขายสินค้าแบบชั่งน้ำหนักและแบ่งขาย</h3>
                  <p>ระบุเป็นกิโลกรัมหรือบอกเป็นเงินก็ได้ เช่น หมู 160 บาท/กก. ลูกค้าซื้อ 50 บาท ระบบคำนวณได้ 312.5 กรัมและตัดสต็อกตรงจริง</p>
                </div>
              </div>

              <div className="feature-row-item">
                <div className="feature-icon-box"><PackageCheck size={20} /></div>
                <div>
                  <h3>เช็กสต็อกอัตโนมัติ แปลงหน่วยแพ็ก-ชิ้น</h3>
                  <p>รับน้ำดื่ม 10 แพ็ก (120 ขวด) ขาย 1 แพ็กกับอีก 3 ขวด สต็อกเหลือ 105 ขวดในกองเดียวกัน พร้อมแจ้งเตือนเมื่อของใกล้หมด</p>
                </div>
              </div>

              <div className="feature-row-item">
                <div className="feature-icon-box"><TrendingUp size={20} /></div>
                <div>
                  <h3>ดูยอดขายและกำไรจริงทุกวัน</h3>
                  <p>บันทึกต้นทุน ณ เวลาขาย แยกค่าใช้จ่ายร้านจากการซื้อสต็อก คำนวณเป็นหน่วยสตางค์และสรุปวันตามเวลาประเทศไทย</p>
                </div>
              </div>

              <div className="feature-row-item">
                <div className="feature-icon-box"><Barcode size={20} /></div>
                <div>
                  <h3>ค้นหาสินค้าจากบาร์โค้ดและสร้างป้ายเองได้</h3>
                  <p>ค้นหาจากคลังสินค้ากลางพารวยและฐานข้อมูลเปิด หรือสร้างบาร์โค้ดภายในร้านพร้อมพิมพ์สติกเกอร์ติดของสด</p>
                </div>
              </div>

              <div className="feature-row-item">
                <div className="feature-icon-box"><Cloud size={20} /></div>
                <div>
                  <h3>ขายได้แม้ออฟไลน์ และดูร้านออนไลน์ได้</h3>
                  <p>เก็บข้อมูลในเครื่องแบบ Offline-First ขายต่อได้เมื่อเน็ตหลุด และซิงก์ขึ้นคลาวด์อัตโนมัติเมื่อเชื่อมต่อออนไลน์</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Interactive Demo & Free Tools Strip */}
        <section className="landing-section landing-section-alt">
          <div className="landing-container landing-split-banner">
            <div>
              <h2>ทดลองใช้งานจริงก่อนสมัคร</h2>
              <p>
                ลองกดขายสินค้า สแกนบาร์โค้ดตัวอย่าง คิดเงินทอน พักบิล และดูรายงานกำไรในร้านตัวอย่างที่แยกจากข้อมูลจริงอย่างเด็ดขาด
              </p>
              <div className="flex flex-wrap gap-3 mt-4">
                <button type="button" className="btn btn-primary" onClick={onEnterDemo}>
                  <Store size={18} />
                  <span>ลองใช้ร้านตัวอย่าง</span>
                </button>
                <button type="button" className="btn btn-secondary" onClick={onOpenTools}>
                  <Calculator size={18} />
                  <span>ใช้เครื่องมือร้านค้าฟรี 10 อย่าง</span>
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => onOpenPublicShop('demo-shop')}>
                  <span>ดูตัวอย่างหน้าร้านออนไลน์</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 5. 4-Step Onboarding */}
        <section id="how-it-works" className="landing-section">
          <div className="landing-container">
            <div className="landing-section-head">
              <h2>เปิดร้านและเริ่มขายใน 4 ขั้นตอน</h2>
              <p>ออกแบบให้เจ้าของร้านตั้งค่าและขายรายการแรกได้ด้วยตัวเองภายใน 3 นาที</p>
            </div>

            <ol className="landing-steps-grid">
              <li>
                <span className="step-badge">1</span>
                <h3>สมัครสมาชิก</h3>
                <p>ใช้อีเมลของคุณสร้างบัญชีส่วนตัว ข้อมูลร้านแยกขาดจากผู้ใช้อื่น</p>
              </li>
              <li>
                <span className="step-badge">2</span>
                <h3>ตั้งชื่อร้าน</h3>
                <p>ตั้งชื่อร้านและเลือกประเภทร้าน เช่น ร้านของชำ มินิมาร์ท หรือร้านของสด</p>
              </li>
              <li>
                <span className="step-badge">3</span>
                <h3>เพิ่มสินค้า</h3>
                <p>เลือกจากคลังสินค้ากลาง นำเข้า Excel/CSV สแกนบาร์โค้ด หรือเริ่มจากร้านเปล่า</p>
              </li>
              <li>
                <span className="step-badge">4</span>
                <h3>เริ่มขาย</h3>
                <p>เปิดหน้า POS คิดเงิน รับเงินสดหรือสแกน QR และดูสรุปยอดปลายวันได้ทันที</p>
              </li>
            </ol>
          </div>
        </section>

        {/* 6. Public Beta (Paid plans removed for now!) */}
        <section id="beta" className="landing-section landing-section-alt">
          <div className="landing-container">
            <div className="beta-open-card">
              <div className="beta-open-copy">
                <span className="beta-tag mb-2 inline-block">{BETA_BADGE_LABEL}</span>
                <h2>ตอนนี้เปิดให้ใช้ฟรีครบทุกฟังก์ชัน</h2>
                <p>{BETA_NOTICE_TH}</p>
                <ul className="beta-open-list">
                  <li><Check size={16} className="text-success shrink-0" /> ขายหน้าร้าน สแกนบาร์โค้ดด้วยมือถือ และต่อปืนสแกนไร้สาย</li>
                  <li><Check size={16} className="text-success shrink-0" /> ขายของสดชั่งน้ำหนัก ขายตามงบ และตัดสต็อกแพ็ก-ขวดกองเดียวกัน</li>
                  <li><Check size={16} className="text-success shrink-0" /> ระบบลงเชื่อลูกค้าประจำ รายงานยอดขาย กำไร และปิดกะ</li>
                  <li><Check size={16} className="text-success shrink-0" /> เพิ่มพนักงานหลายคน หน้าร้านออนไลน์ และส่งออกข้อมูลร้านได้ตลอด</li>
                </ul>
              </div>
              <div className="beta-open-actions">
                <button type="button" className="btn btn-primary btn-large w-full" onClick={onStartSignup}>
                  <span>สร้างร้านฟรีเลย</span>
                  <ArrowRight size={18} />
                </button>
                <button type="button" className="btn btn-secondary w-full" onClick={onOpenHelp}>
                  <span>อ่านคู่มือการใช้งาน</span>
                </button>
                {onOpenFeedback && (
                  <button type="button" className="btn btn-ghost w-full" onClick={onOpenFeedback}>
                    <span>เจอปัญหา? กดแจ้งทีมงานที่นี่</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 7. FAQ */}
        <section id="faq" className="landing-section">
          <div className="landing-container landing-faq-wrap">
            <div className="landing-section-head">
              <h2>คำถามที่พบบ่อย</h2>
              <p>ข้อสงสัยหลักก่อนเริ่มใช้งานพารวยในร้านของคุณ</p>
            </div>

            <div className="faq-list">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={idx} className="faq-item">
                    <button
                      type="button"
                      className="faq-question"
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                      aria-expanded={isOpen}
                    >
                      <span>{item.q}</span>
                      {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </button>
                    {isOpen && <div className="faq-answer">{item.a}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* 8-10. Footer: Contact, Privacy Policy, Terms of Service */}
      <footer className="landing-footer">
        <div className="landing-container landing-footer-grid">
          <div>
            <div className="landing-brand mb-2">
              <img src="/logo.png" alt="พารวย" className="landing-logo" />
              <div className="landing-brand-text">
                <span className="landing-brand-name">พารวย (PARUAY)</span>
                <span className="landing-brand-sub">เรียบง่ายสำหรับคนขายของ ครบเครื่องสำหรับเจ้าของร้าน</span>
              </div>
            </div>
            <p className="text-xs text-muted mt-2">
              {BETA_BADGE_LABEL} — พบปัญหาหรือมีข้อเสนอแนะ กดปุ่ม "แจ้งปัญหา" มุมขวาล่างได้ตลอด
            </p>
          </div>

          <div className="footer-links-col">
            <h4>คู่มือและช่วยเหลือ</h4>
            <button type="button" onClick={onOpenHelp}>คู่มือการใช้งานฉบับเต็ม</button>
            {onOpenFeedback && (
              <button type="button" onClick={onOpenFeedback}>แจ้งปัญหา / ส่งความคิดเห็น</button>
            )}
            <button type="button" onClick={onOpenTools}>เครื่องมือร้านค้าฟรี 10 อย่าง</button>
            <button type="button" onClick={onEnterDemo}>ลองใช้ร้านตัวอย่าง</button>
          </div>

          <div className="footer-links-col">
            <h4>กฎหมายและความเป็นส่วนตัว</h4>
            <button type="button" onClick={() => setLegalModal('privacy')}>นโยบายความเป็นส่วนตัว</button>
            <button type="button" onClick={() => setLegalModal('terms')}>ข้อตกลงการใช้งาน</button>
            <button type="button" onClick={() => setLegalModal('cookie')}>การใช้งานคุกกี้และข้อมูลในเครื่อง</button>
          </div>
        </div>
      </footer>

      {/* Legal Draft Modal */}
      {legalModal && (
        <div className="modal-overlay" onClick={() => setLegalModal(null)}>
          <div className="modal-content legal-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {legalModal === 'privacy'
                  ? 'นโยบายความเป็นส่วนตัว (ฉบับร่าง)'
                  : legalModal === 'terms'
                  ? 'ข้อตกลงการใช้งาน (ฉบับร่าง)'
                  : 'ประกาศการใช้งานคุกกี้และพื้นที่เก็บข้อมูลในเครื่อง'}
              </h3>
              <button type="button" className="icon-btn" onClick={() => setLegalModal(null)} aria-label="ปิด">
                <X size={20} />
              </button>
            </div>
            <div className="legal-modal-body">
              <div className="inline-alert inline-alert-warning mb-3">
                <HelpCircle size={18} />
                <span>เอกสารนี้เป็นฉบับร่างสำหรับช่วงพัฒนา ควรให้ผู้เชี่ยวชาญด้านกฎหมายและ PDPA ตรวจสอบก่อนเปิดให้บริการเชิงพาณิชย์</span>
              </div>

              {legalModal === 'privacy' && (
                <>
                  <h4>1. ข้อมูลที่จัดเก็บ</h4>
                  <p>ระบบจัดเก็บเฉพาะข้อมูลที่จำเป็นต่อการให้บริการ ได้แก่ อีเมลบัญชีผู้ใช้ ข้อมูลร้านค้า รายการสินค้า ประวัติการขาย สต็อก และข้อมูลสมาชิกของร้านค้าที่เจ้าของร้านบันทึกไว้</p>
                  <h4>2. การแยกข้อมูลและความลับทางการค้า</h4>
                  <p>ข้อมูลของแต่ละร้านถูกแยกออกจากกันด้วยรหัสร้าน (store_id) ราคาทุน ราคาขาย สต็อก ยอดขาย และข้อมูลลูกค้าของร้านจะไม่ถูกเผยแพร่ไปยังร้านอื่นหรือฐานข้อมูลสินค้ากลาง</p>
                  <h4>3. สิทธิ์ของเจ้าของข้อมูล (PDPA)</h4>
                  <p>ผู้ใช้งานสามารถส่งออกข้อมูลร้านทั้งหมดเป็นไฟล์ JSON/CSV หรือขอลบบัญชีและข้อมูลของตนได้จากเมนูตั้งค่าบัญชี</p>
                </>
              )}

              {legalModal === 'terms' && (
                <>
                  <h4>1. ขอบเขตการให้บริการ</h4>
                  <p>พารวยให้บริการซอฟต์แวร์ช่วยขายหน้าร้านและจัดการสต็อก การรับชำระเงินค่าสินค้าหน้าร้านและหน้าร้านออนไลน์เป็นการรับเงินโดยตรงระหว่างร้านค้ากับลูกค้า พารวยไม่ได้ถือเงินแทนร้านค้า</p>
                  <h4>2. ความถูกต้องของข้อมูลบัญชีและการเงิน</h4>
                  <p>เจ้าของร้านควรตรวจสอบยอดขาย เงินสดปิดกะ และรายงานภาษีก่อนนำไปยื่นทางกฎหมาย ระบบช่วยคำนวณและสรุปข้อมูลตามรายการที่บันทึกจริง</p>
                  <h4>3. แพ็กเกจและการเก็บรักษาข้อมูลเมื่อหมดอายุ</h4>
                  <p>เมื่อแพ็กเกจแบบชำระเงินสิ้นสุด ระบบจะไม่ลบข้อมูลร้านค้า แต่จะปรับสิทธิ์เป็นแพ็กเกจฟรีและเปิดให้ส่งออกข้อมูลได้ตามปกติ</p>
                </>
              )}

              {legalModal === 'cookie' && (
                <>
                  <h4>การใช้งาน Local Storage และ IndexedDB</h4>
                  <p>พารวยใช้ IndexedDB และ LocalStorage ในอุปกรณ์ของคุณเพื่อเก็บแคชสินค้าและคิวบิลขายสำหรับโหมด Offline-First รวมถึงสถานะการเข้าสู่ระบบ ไม่มีการติดตั้งคุกกี้ติดตามโฆษณาจากบุคคลที่สาม</p>
                </>
              )}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-primary" onClick={() => setLegalModal(null)}>
                รับทราบ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
