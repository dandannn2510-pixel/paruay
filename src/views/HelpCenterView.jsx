import { useState } from 'react';
import { ArrowLeft, Download, MessageSquarePlus, Printer, Search } from 'lucide-react';
import { chapters } from '../data/manual';
import '../styles/handbook.css';

const number = n => String(n).padStart(2, '0');

export function HelpCenterView({ onBack, onStartSignup, onOpenFeedback }) {
  const [query, setQuery] = useState('');
  const needle = query.toLowerCase().trim();
  const matches = chapters.filter(c => [c.title,c.note,c.caption,...c.steps].join(' ').toLowerCase().includes(needle));
  const jump = event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const { hash } = event.currentTarget;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    event.preventDefault();
    window.history.replaceState(window.history.state, '', hash);
    if (target.id === 'contents') target.scrollTop = 0;
    target.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });
  };
  return <div className="handbook">
    <header className="hand-tools">
      <button onClick={onBack}><ArrowLeft size={18}/> กลับ</button>
      <button onClick={onOpenFeedback} aria-label="แจ้งปัญหาหรือส่งข้อเสนอแนะ"><MessageSquarePlus size={20}/><span>แจ้งปัญหา</span></button>
      <button onClick={() => window.print()} aria-label="พิมพ์"><Printer size={18}/><span>พิมพ์</span></button>
      <a href="/manual/paruay.pdf" download><Download size={18}/> ดาวน์โหลด PDF</a>
    </header>
    <main className="hand-pages">
      <section className="hand-cover" id="contents" tabIndex={-1}>
        <div className="hand-logo"><img src="/logo.png" alt="" /> พารวย <span>รุ่นทดลองฟรี</span></div>
        <h1>คู่มือขายหน้าร้าน</h1>
        <p>เริ่มด้วยร้านตัวอย่าง ลองคิดเงินหนึ่งบิล แล้วเช็กยอดตอนปิดร้าน</p>
        <nav aria-label="สารบัญคู่มือ">
          <h2>สารบัญ <small>หน้า</small></h2>
          <label className="hand-search"><Search size={18}/>
            <input type="search" placeholder="ค้นหา เช่น เงินทอน หรือ รับของ" aria-label="ค้นหาในคู่มือ" value={query} onChange={e=>setQuery(e.target.value)} />
          </label>
          {!matches.length && <p className="hand-empty" role="status">ไม่เจอหัวข้อนี้ ลองใช้คำสั้นลง หรือ <button onClick={()=>setQuery('')}>ดูทั้งหมด</button></p>}
          {chapters.map((c,i)=><a key={c.id} onClick={jump} href={'#guide-'+c.id} className={matches.includes(c) ? '' : 'hand-miss'}>
            <span>{number(i+1)}</span> {c.title}<b>{i+2}</b>
          </a>)}
        </nav>
      </section>
      <div className="hand-body">
        {chapters.map((c,i)=><article tabIndex={-1} id={'guide-'+c.id} key={c.id} className={(matches.includes(c) ? '' : 'hand-miss ') + (c.portrait ? 'hand-tall' : '')}>
          <div className="hand-rule">พารวย · คู่มือขายหน้าร้าน <span>รุ่นทดลองฟรี</span></div>
          <h2><span>{number(i+1)}</span> {c.title}</h2>
          <div className="hand-content">
            <figure>
              <a href={'/manual/'+c.image+'.png'} target="_blank" rel="noreferrer" title="เปิดภาพขนาดเต็ม">
                <img src={'/manual/'+c.image+'.png'} alt={c.caption}/>
              </a>
              <figcaption>{c.caption}</figcaption>
            </figure>
            <ol>{c.steps.map((step,j)=><li key={j}>{step}</li>)}</ol>
          </div>
          <p className="hand-note">{c.note}</p>
          <footer><a href="#contents" onClick={jump}>กลับสารบัญ</a><span>หน้า {i+2} / {chapters.length+1}</span></footer>
        </article>)}
        <div className="hand-end">
          {onStartSignup && <button onClick={onStartSignup}>สร้างร้านฟรี</button>}
          <button onClick={onOpenFeedback}>ยังติดขัดอยู่ แจ้งปัญหาให้ทีมงาน</button>
        </div>
      </div>
    </main>
  </div>;
}
