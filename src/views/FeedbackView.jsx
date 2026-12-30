import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Send, CheckCircle2, AlertCircle, Bug, HelpCircle,
  Lightbulb, MessageSquare, Clock, RotateCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  TICKET_TYPES, TICKET_SEVERITIES, submitFeedbackTicket,
  listLocalFeedbackTickets, removeLocalFeedbackTicket, retryFeedbackTicket,
} from '../services/feedbackService';
import { BETA_BADGE_LABEL } from '../utils/plans';
import '../styles/feedback.css';

const TYPE_ICONS = { bug: Bug, usability: HelpCircle, feature: Lightbulb, comment: MessageSquare };
const EXAMPLES = {
  bug: ['กล้องสแกนไม่เปิด', 'ที่หน้าขาย พอกดสแกนแล้วหน้าจอเป็นสีดำ แม้จะอนุญาตให้ใช้กล้องแล้ว'],
  usability: ['หาปุ่มพักบิลไม่เจอ', 'ตอนมีลูกค้ารอหลายคน อยากให้ปุ่มพักบิลอยู่ใกล้ปุ่มเก็บเงิน'],
  feature: ['อยากพิมพ์รายการของใกล้หมด', 'จะได้เอารายการไปเช็กตอนซื้อของเข้าร้าน'],
  comment: ['ใช้พารวยวันแรก', 'ชอบตรงไหน มีอะไรอยากให้ปรับ บอกเราได้เลย'],
};

export function FeedbackView(props) {
  const { currentUser, activeStore } = useAuth();
  const scope = [currentUser?.id || 'guest', activeStore?.id || ''].join(':');
  return <FeedbackForm key={scope} {...props} scope={scope} />;
}

function FeedbackForm({ scope, onBack, currentViewName = '', standalone = true }) {
  const rights=new URLSearchParams(location.search).get('rights')==='1';
  const [request,setRequest]=useState('ลบบัญชีและข้อมูลส่วนบุคคล');
  const [ticketType, setTicketType] = useState(rights?'comment':'bug');
  const [severity, setSeverity] = useState('normal');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [includeDeviceInfo, setIncludeDeviceInfo] = useState(false);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);
  const [history, setHistory] = useState(() => listLocalFeedbackTickets(scope));
  const noticeRef = useRef(null);
  const optionalRef = useRef(null);
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [notice]);
  const example = EXAMPLES[ticketType];
  const pending = history.filter(t => !t.syncedToCloud);
  const sent = history.filter(t => t.syncedToCloud);

  const send = async (retryId) => {
    if (busy) return;
    setBusy(retryId || 'new');
    setNotice(null);
    try {
      const result = retryId
        ? await retryFeedbackTicket(scope, retryId)
        : await submitFeedbackTicket({
            scope, ticketType, severity,
            subject: rights?'[สิทธิข้อมูล] '+request:subject.trim() || Array.from(message.trim().split(/\r?\n/)[0]).slice(0,55).join(''),
            message, reporterName,
            contactInfo, currentView: currentViewName, includeDeviceInfo,
          });
      setHistory(listLocalFeedbackTickets(scope));
      if (!result.ok) {
        setNotice({ kind: 'danger', text: result.error });
        return;
      }
      if (!retryId) {
        if (optionalRef.current) optionalRef.current.open = false;
        setSubject('');
        setMessage('');
        setContactInfo('');
        setReporterName('');
        setIncludeDeviceInfo(false);
        setSeverity('normal');
      }
      if (result.syncedToCloud) {
        const warning = !result.savedLocally && retryId
          ? ' แต่ล้างรายการที่รอส่งในแท็บนี้ไม่ได้ กรุณาอย่าส่งซ้ำ'
          : '';
        setNotice({ kind: 'success', text: 'ทีมงานได้รับเรื่องแล้ว เลขรับเรื่อง #' + result.ticket.id.slice(0, 8) + ' ขอบคุณที่ช่วยปรับปรุงพารวย' + warning });
      } else {
        setNotice({ kind: 'warning', text: result.error + ' เก็บข้อความไว้ในแท็บนี้แล้ว กด “ลองส่งอีกครั้ง” ก่อนปิดแท็บ' });
      }
    } catch {
      setNotice({ kind: 'danger', text: 'ส่งไม่สำเร็จ กรุณาคัดลอกข้อความไว้แล้วลองอีกครั้ง' });
    } finally {
      setBusy('');
    }
  };

  const discard = (id) => {
    if (!window.confirm('ลบข้อความที่รอส่งออกจากแท็บนี้ใช่ไหม')) return;
    if (!removeLocalFeedbackTicket(scope, id)) {
      setNotice({ kind: 'danger', text: 'ลบข้อความไม่ได้ กรุณาตรวจสอบพื้นที่เก็บข้อมูลของเบราว์เซอร์' });
      return;
    }
    setHistory(listLocalFeedbackTickets(scope));
    setNotice(null);
  };

  return (
      <section className="fb-page" aria-labelledby="fb-title">
        <div className="fb-navigation">
          {onBack && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onBack} disabled={Boolean(busy)}>
              <ArrowLeft size={16} aria-hidden="true" /> กลับ
            </button>
          )}
          {standalone && <img src="/logo.png" alt="พารวย" width="34" height="34" />}
          <span className="beta-tag">{BETA_BADGE_LABEL}</span>
        </div>
        <h1 id="fb-title">{rights?'ขอใช้สิทธิข้อมูลส่วนบุคคล':'แจ้งปัญหา'}</h1>
        <a href="/privacy" target="_blank" rel="noopener">นโยบายความเป็นส่วนตัว</a>
        {rights?<p>ทีมพารวยจะตรวจสอบผู้เป็นเจ้าของผ่านช่องทางที่ลงทะเบียนก่อนดำเนินการ การส่งคำขอยังไม่ลบข้อมูล โปรดเก็บเลขรับเรื่องและสำรองข้อมูลก่อนปิดบัญชี ห้ามส่งบัตรประชาชนหรือรหัสยืนยัน</p>:<p><a href="/feedback?rights=1">ขอลบบัญชีหรือใช้สิทธิข้อมูล</a></p>}
        {!rights && <p className="fb-intro">เล่าสั้น ๆ ว่าติดตรงไหน หรืออยากให้ปรับอะไร ส่งได้โดยไม่ต้องบอกชื่อ</p>}
        <div className="feedback-page-grid">
          <form className="pos-card-box" onSubmit={event => { event.preventDefault(); send(); }}>
            <fieldset className="feedback-form" disabled={Boolean(busy)}>
              {rights?<><label>คำขอ<select className="form-control" value={request} onChange={e=>setRequest(e.target.value)}>
                {['ลบบัญชีและข้อมูลส่วนบุคคล','ลบข้อมูลบางส่วน','เข้าถึงหรือขอสำเนา','แก้ไขข้อมูล','โอนข้อมูล','จำกัดการใช้หรือคัดค้าน','ถอนความยินยอม','สอบถามหรือร้องเรียน'].map(v=><option key={v}>{v}</option>)}
              </select></label>
              <label>อีเมลติดต่อกลับ<input required type="email" className="form-control" maxLength={254} value={contactInfo} onChange={e=>setContactInfo(e.target.value)}/></label></>:<div role="group" aria-labelledby="fb-type">
                <p className="form-label" id="fb-type">อยากบอกเราเรื่องอะไร</p>
                <div className="feedback-type-grid">
                  {TICKET_TYPES.map(t => {
                    const Icon = TYPE_ICONS[t.id];
                    const selected = ticketType === t.id;
                    return (
                      <button type="button" key={t.id} aria-pressed={selected}
                        className={`feedback-type-btn ${selected ? 'active' : ''}`}
                        onClick={() => { setTicketType(t.id); setNotice(null); }}>
                        <Icon size={17} aria-hidden="true" />{t.label}
                      </button>
                    );
                  })}
                </div>
              </div>}
              {ticketType === 'bug' && (
                <div role="group" aria-labelledby="fb-severity">
                  <p className="form-label" id="fb-severity">กระทบงานในร้านแค่ไหน</p>
                  <div className="feedback-sev-row">
                    {TICKET_SEVERITIES.map(s => (
                      <button type="button" key={s.id} aria-pressed={severity === s.id}
                        className={`feedback-sev-btn ${severity === s.id ? 'active' : ''}`}
                        onClick={() => setSeverity(s.id)}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="form-label" htmlFor="fb-message">{rights?'รายละเอียดและขอบเขตที่ต้องการ':ticketType === 'bug' ? 'เกิดอะไรขึ้น' : 'เล่าให้เราฟัง'} *</label>
                <textarea id="fb-message" className="form-control" rows={4} required maxLength={2000}
                  aria-describedby="fb-privacy" placeholder={rights?'เช่น ขอปิดบัญชีที่ลงทะเบียนด้วยอีเมลด้านบน':example[1]}
                  value={message} onChange={event => setMessage(event.target.value)} />
                <p id="fb-privacy">อย่าใส่รหัสผ่าน รหัส PIN คีย์ส่วนตัว หรือข้อมูลลูกค้า</p>
              </div>

              {!rights && <><details ref={optionalRef} className="fb-optional">
                <summary>เพิ่มหัวข้อหรือช่องทางติดต่อกลับ <small>(ไม่บังคับ)</small></summary>
                <label className="form-label" htmlFor="fb-subject">หัวข้อสั้น ๆ</label>
                <input id="fb-subject" className="form-control" type="text" maxLength={120}
                  placeholder={example[0]} value={subject} onChange={e => setSubject(e.target.value)} />
              <div className="fb-fields">
                <div>
                  <label className="form-label" htmlFor="fb-name">ชื่อเล่น (ไม่บังคับ)</label>
                  <input id="fb-name" type="text" className="form-control" maxLength={120} value={reporterName}
                    onChange={event => setReporterName(event.target.value)} />
                </div>
                <div>
                  <label className="form-label" htmlFor="fb-contact">ช่องทางติดต่อกลับ (ไม่บังคับ)</label>
                  <input id="fb-contact" type="text" className="form-control" maxLength={320} value={contactInfo}
                    placeholder="อีเมล เบอร์โทร หรือ LINE" onChange={event => setContactInfo(event.target.value)} />
                </div>
              </div>
              </details>
              <label className="feedback-device-opt">
                <input type="checkbox" checked={includeDeviceInfo} onChange={event => setIncludeDeviceInfo(event.target.checked)} />
                <span>แนบชื่อเบราว์เซอร์ ขนาดหน้าจอ และชื่อหน้าที่ใช้ เพื่อช่วยหาสาเหตุ</span>
              </label></>}
              <button type="submit" className="btn btn-primary btn-large w-full">
                <Send size={17} aria-hidden="true" />
                {busy === 'new' ? 'กำลังส่ง…' : rights?'ส่งคำขอให้ตรวจสอบ':'ส่งเรื่องให้ทีมงาน'}
              </button>
            </fieldset>
            {notice && (
              <div role="status" ref={noticeRef} className={`inline-alert inline-alert-${notice.kind} fb-notice`}>
                {notice.kind === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
                <span>{notice.text}</span>
              </div>
            )}
          </form>

          <aside className="fb-side">
            {pending.length > 0 && (
              <section className="pos-card-box">
                <h2><Clock size={18} />รอส่ง ({pending.length})</h2>
                <p>เมื่อเชื่อมต่อได้แล้วให้ลองส่งอีกครั้งก่อนปิดแท็บ</p>
                {pending.map(item => (
                  <div className="fb-row" key={item.id}>
                    <details>
                      <summary>{item.subject}</summary>
                      <p>{item.message}</p>
                    </details>
                    <div className="fb-actions">
                      <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(busy)}
                        onClick={() => send(item.id)}>
                        <RotateCw size={15} />{busy === item.id ? 'กำลังส่ง…' : 'ลองส่งอีกครั้ง'}
                      </button>
                      <button type="button" className="text-link-btn" disabled={Boolean(busy)}
                        onClick={() => discard(item.id)}>ลบ</button>
                    </div>
                  </div>
                ))}
              </section>
            )}
            <section className="pos-card-box">
              <h2>ตัวอย่างจากหน้าร้าน</h2>
              <p className="fb-example">{example[1]}</p>
              <p>ถ้าเห็นข้อความเตือน ช่วยบอกด้วยว่าหน้าจอขึ้นว่าอะไร</p>
            </section>
            {sent.length > 0 && (
              <section className="pos-card-box">
                <h2><CheckCircle2 size={18} />ส่งถึงทีมงานแล้ว</h2>
                <p>แสดงการส่งล่าสุดในแท็บนี้ สูงสุด 10 รายการ</p>
                {sent.map(item => (
                  <div className="fb-row" key={item.id}>
                    <strong>{TICKET_TYPES.find(t => t.id === item.ticket_type)?.label}</strong>
                    <p>#{item.id.slice(0, 8)} · {new Date(item.created_at).toLocaleString('th-TH')}</p>
                  </div>
                ))}
              </section>
            )}
            <p className="fb-storage">หากส่งไม่สำเร็จ ข้อความและช่องทางติดต่อจะอยู่ในแท็บนี้ชั่วคราว หากใช้เครื่องร่วมกันให้ลบเรื่องที่รอส่งหรือปิดแท็บหลังใช้งาน</p>
          </aside>
        </div>
      </section>
  );
}
