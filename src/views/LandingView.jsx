import { LegalLinks } from './LegalPage';
import { useState } from 'react';
import { ArrowRight, BookOpen, Plus, Minus, RotateCcw, Menu, X, Download } from 'lucide-react';
import { FloatingFeedbackButton } from '../components/FloatingFeedbackButton';
import { formatBaht } from '../utils/money';

const shelf = [
  { id: 'water', name: 'น้ำดื่ม', price: 7, unit: 'ขวด' },
  { id: 'eggs', name: 'ไข่ไก่', price: 5, unit: 'ฟอง' },
  { id: 'noodle', name: 'บะหมี่', price: 7, unit: 'ซอง' },
  { id: 'pork', name: 'หมูสด', price: 50, unit: '312.5 กรัม' },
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
    a: 'ถ้าเปิดหน้าขายและโหลดสินค้าไว้แล้ว ลองบันทึกบิลเงินสดในเครื่องได้ เมื่อเน็ตกลับมาให้กดซิงก์แล้วตรวจเลขบิลกับยอดขายอีกครั้ง อย่าล้างข้อมูลเบราว์เซอร์ขณะมีบิลค้าง',
  },
  {
    q: 'ต้องตั้งค่ารหัสสำหรับอ่านรูปสินค้าหรือเปล่า?',
    a: 'ไม่ต้องขอคีย์เอง คุณพิมพ์ชื่อหรืออ่านฉลากบนเครื่องได้ ถ้าร้านที่เข้าสู่ระบบมีตัวเลือกส่งรูปให้ Google Gemini ให้ถ่ายเฉพาะสินค้า แล้วตรวจชื่อและราคาให้ถูกก่อนบันทึก',
  },
  {
    q: 'ทดลองฟรีแล้วต้องจ่ายเงินไหม?',
    a: 'ช่วงทดลองไม่มีค่าสมัครและไม่ต้องผูกบัตร ลองในร้านตัวอย่างก่อนได้ ถ้าเริ่มกรอกข้อมูลของร้านเอง ให้สำรองไฟล์จากเมนูตั้งค่าร้านเป็นประจำ',
  },
];

function Counter() {
  const [bill, setBill] = useState({ water: 2, pork: 1 });
  const [cash, setCash] = useState(100);
  const total = shelf.reduce((sum, item) => sum + (bill[item.id] || 0) * item.price, 0);
  function adjust(id, delta) {
    setBill(prev => ({ ...prev, [id]: Math.max(0, (prev[id] || 0) + delta) }));
  }
  return <section className="shop-counter" aria-label="ลองคิดเงิน">
    <div className="shop-awning" aria-hidden="true">{Array.from({length: 13}, (_, i) => <i key={i} />)}</div>
    <div className="shop-counter-title">
      <strong>แตะสินค้าเพื่อเพิ่มลงบิล</strong>
      <button onClick={() => { setBill({}); setCash(100); }}><RotateCcw size={14} /> ล้างบิล</button>
    </div>
    <div className="shop-shelf">
      {shelf.map(i => <button key={i.id} onClick={() => adjust(i.id, 1)} aria-label={'เพิ่ม' + i.name + ' ' + i.price + ' บาท'}>
        <img src={'/goods/' + i.id + '.svg'} alt="" />
        <span>{i.name} <b>{i.price}.-</b></span>
      </button>)}
    </div>
    <div className="shop-roll">
      {total === 0 && <p>ลองแตะน้ำดื่ม 2 ขวด แล้วดูเงินทอนด้านล่าง</p>}
      {shelf.filter(i => bill[i.id]).map(i => <div key={i.id} className="shop-line">
        <span>{i.name} <small>{i.unit}</small></span>
        <button aria-label={'ลด' + i.name} onClick={() => adjust(i.id,-1)}><Minus size={14} /></button>
        <b>{bill[i.id]}</b>
        <button aria-label={'เพิ่มจำนวน' + i.name} onClick={() => adjust(i.id,1)}><Plus size={14} /></button>
        <strong>{formatBaht(bill[i.id]*i.price)}</strong>
      </div>)}
    </div>
    <div className="shop-tender">รับเงิน
      {[100,500,1000].map(value => <button key={value} aria-pressed={cash === value} onClick={() => setCash(value)}>{value}</button>)} บาท
    </div>
    <div className="shop-display" aria-live="polite">
      <span>รวม <b>{formatBaht(total)}</b></span>
      <span>{cash < total ? 'ขาดอีก' : 'ทอน'} <b>{formatBaht(total ? Math.abs(cash - total) : 0)}</b></span>
    </div>
  </section>;
}

export function LandingView({onStartSignup, onStartLogin, onEnterDemo, onOpenTools, onOpenHelp, onOpenFeedback, onOpenPublicShop}) {
  const [menu, setMenu] = useState(false);
  return <div className="shop-front">
    <div className="shop-invite">
      <div className="shop-width">
        <strong>รุ่นทดลองฟรี</strong>
        <span>ใช้แล้วติดตรงไหน หรืออยากให้เพิ่มอะไร บอกเราได้เลย</span>
        <FloatingFeedbackButton compact onClick={onOpenFeedback}/>
      </div>
    </div>
    <header className="shop-nav">
      <div className="shop-width">
        <div className="shop-sign"><img src="/logo.png" alt="" />พารวย</div>
        <nav id="shop-links" className={menu ? 'is-open' : ''} aria-label="เมนูหลัก">
          <button onClick={onOpenHelp}>คู่มือใช้งาน</button>
          <button onClick={onOpenTools}>เครื่องมือฟรี</button>
          <a href="#questions" onClick={() => setMenu(false)}>คำถามที่พบบ่อย</a>
        </nav>
        <button onClick={onStartLogin}>เข้าสู่ระบบ</button>
        <button className="shop-open" onClick={onStartSignup}>สร้างร้านฟรี</button>
        <button className="shop-menu" aria-expanded={menu} aria-controls="shop-links" aria-label="เมนู" onClick={() => setMenu(!menu)}>
          {menu ? <X /> : <Menu />}
        </button>
      </div>
    </header>
    <main>
      <div className="shop-width shop-window">
        <div className="shop-intro">
          <div className="shop-edition">โปรแกรมขายหน้าร้าน</div>
          <h1>ลองขาย<span>สักบิล</span></h1>
          <p>หมู 50 บาท น้ำ 2 ขวด ลูกค้าจ่ายแบงก์ร้อย</p>
          <p className="shop-question">ดูเงินทอนที่ท้ายบิล แล้วลองเปลี่ยนของบนชั้นได้เลย</p>
          <div className="shop-actions">
            <button className="shop-open" onClick={onEnterDemo}>ลองใช้ร้านตัวอย่าง <ArrowRight size={20} /></button>
            <button onClick={onOpenHelp}><BookOpen size={18} /> เปิดคู่มือ</button>
          </div>
          <small>ใช้มือถือหรือคอมก็ได้ ไม่ต้องสมัคร</small>
        </div>
        <Counter />
      </div>
      <section className="shop-width shop-guide" id="questions">
        <div>
          <h2>คู่มือหน้าร้าน</h2>
          <p>ดูวิธีเพิ่มสินค้า รับเงิน และตรวจยอดทีละขั้น</p>
          <button onClick={onOpenHelp}><BookOpen size={18} /> อ่านคู่มือพร้อมภาพ</button>
          <a href="/manual/paruay.pdf" download><Download size={18} /> เก็บคู่มือ PDF ไว้ในเครื่อง</a>
          <button onClick={() => onOpenPublicShop('demo-shop')}>ดูร้านตัวอย่างฝั่งลูกค้า <ArrowRight size={16} /></button>
        </div>
        <div>{FAQ_ITEMS.map(({q,a}) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </section>
    </main>
    <footer className="shop-width">
      <LegalLinks/>
      <b>พารวย · โปรแกรมขายหน้าร้าน</b>
      <details><summary>ข้อมูลที่ใช้ระหว่างทดลอง</summary>
        <p>บิลในร้านตัวอย่างเก็บในเบราว์เซอร์นี้ คนที่ใช้เครื่องเดียวกันอาจเห็นได้ โปรดใช้ข้อมูลสมมติ เมื่อสมัครและเปิดร้านออนไลน์กับระบบ ข้อมูลบัญชีและรายการที่ซิงก์จะถูกส่งไปยังฐานข้อมูลของบริการ ควรสำรองข้อมูลเป็นประจำ</p>
        <p>รูปฉลากจะส่งให้ Google Gemini เมื่อเลือกให้อ่านเท่านั้น ข้อความแจ้งปัญหาและข้อมูลที่เลือกแนบจะส่งให้ทีมดูแล กรุณาเว้นรหัสผ่านและข้อมูลลูกค้า</p>
      </details>
    </footer>
  </div>;
}
