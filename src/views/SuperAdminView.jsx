import React, { useState } from 'react';
import { ChevronRight, Download, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchAccessLog, fetchDirectory, saveStoreNote, fetchAdminOverview, fetchAdminTickets, updateAdminTicket, checkSystemServicesHealth, ticketsCsv,
} from '../services/adminService';
import { TICKET_TYPES, TICKET_STATUS_LABELS, TICKET_SEVERITIES } from '../services/feedbackService';
import { useAdminLive, useAdminQuery } from '../hooks/useAdminLive';
import '../styles/beta-admin.css';

const filtersDefault = { status: '', type: '', priority: '', search: '', page: 1 };
const asMap = options => Object.fromEntries(options.map(o => [o.id, o.label]));
const types = asMap(TICKET_TYPES);
const severities = asMap(TICKET_SEVERITIES);
const pageNames = {
  pos:'หน้าขายสินค้า', products:'รายการสินค้า', inventory:'คลังและสต็อก', settings:'ตั้งค่าร้าน',
  customers:'ลูกค้าและแต้ม', public_landing:'หน้าแรก', public_signup:'สมัครสมาชิก', public_login:'เข้าสู่ระบบ',
  stockAudit:'ตรวจนับสินค้า', restock:'รับของเข้า', reports:'รายงานและปิดกะ', help:'คู่มือ', tools:'เครื่องมือฟรี',
  dashboard:'ภาพรวมร้าน', productHub:'คลังสินค้ากลาง', onlineStore:'หน้าร้านออนไลน์', onboarding:'เปิดร้าน',
};
const storeTypes = {
  grocery: 'ขายของชำ', minimart: 'มินิมาร์ท', fresh_market: 'ของสด',
  beverage: 'เครื่องดื่ม', bulk: 'แบ่งขาย', general: 'ทั่วไป',
};
const number = value => value?.toLocaleString('th-TH') ?? '—';
const date = (value, withTime = false) => value ? new Date(value).toLocaleString('th-TH', {
  timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: '2-digit',
  ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
}) : '—';

const openFilter = { ...filtersDefault, status: 'open' };
const liveLabels = {
  live: 'อัปเดตสด', connecting: 'กำลังเชื่อมต่อ', poll: 'ตรวจทุก 8 วินาที', offline: 'ออฟไลน์ · รอเชื่อมต่อ',
};
function NewReports({ userId, refresh, openInbox }) {
  const { data, error } = useAdminQuery(fetchAdminTickets, userId, refresh, openFilter);
  return <section className="ba-panel ba-arrivals">
    <div className="ba-arrival-title">
      <h3>แจ้งเข้ามาล่าสุด</h3>
      <button type="button" onClick={() => openInbox({status:'open'})}>ดูทั้งหมด <ChevronRight size={16}/></button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!error && !data && <p>กำลังเปิดกล่องรับเรื่อง…</p>}
    {data?.total === 0 && <p>ยังไม่มีเรื่องใหม่ เมื่อมีคนส่งเข้ามาจะเห็นที่นี่</p>}
    {data?.tickets.slice(0,4).map(t => <button type="button" key={t.id} className="ba-arrival" onClick={() => openInbox({search:t.id})}>
      <time>{date(t.created_at,true)}</time>
      <b>{t.subject}</b>
      <span data-urgent={t.severity==='high'}>{t.severity==='high' ? 'เร่งด่วน' : types[t.ticket_type]}</span>
      <ChevronRight size={17}/>
    </button>)}
  </section>;
}

function Trend({ days }) {
  const peak = Math.max(1, ...days.map(d => Math.max(d.users, d.stores)));
  const sum = field => days.reduce((n, d) => n + d[field], 0);
  return (
    <section className="ba-panel ba-trend">
      <h3>ผู้สมัครและร้านใหม่ใน 14 วัน</h3>
      <div className="ba-line">
        <span><i className="ba-users" /> ผู้ใช้ {number(sum('users'))} คน</span>
        <span><i className="ba-stores" /> ร้าน {number(sum('stores'))} ร้าน</span>
      </div>
      <div className="ba-bars">
        {days.map(d => (
          <div key={d.day} title={date(d.day) + ' · ผู้ใช้ ' + d.users + ' คน · ร้าน ' + d.stores + ' ร้าน'}>
            <div>
              <i className="ba-users" style={{ height: d.users / peak * 100 + '%' }} />
              <i className="ba-stores" style={{ height: d.stores / peak * 100 + '%' }} />
            </div>
            <small>{d.day.slice(8)}</small>
          </div>
        ))}
      </div>
      <details>
        <summary>ดูตัวเลขรายวัน</summary>
        {days.map(d => <div key={d.day} className="ba-pair"><span>{date(d.day)}</span><span>{number(d.users)} คน · {number(d.stores)} ร้าน</span></div>)}
      </details>
    </section>
  );
}

function Overview({ stats, openInbox, userId, refresh }) {
  const unresolved = stats.openTickets + stats.inProgressTickets;
  return (
    <div className="ba-stack">
      <section className="ba-panel ba-stats">
        <div><span>ผู้ใช้ทั้งหมด</span><b>{number(stats.totalUsers)}</b><small>บัญชีที่มีโปรไฟล์</small></div>
        <div><span>ร้านทั้งหมด</span><b>{number(stats.totalStores)}</b><small>ขายใน 7 วันล่าสุด {number(stats.activeStores7d)} ร้าน</small></div>
        <div><span>บิลวันนี้</span><b>{number(stats.todaySalesBills)}</b><small>สะสม {number(stats.totalSalesBills)} บิล</small></div>
        <div><span>เรื่องค้าง</span><b>{number(unresolved)}</b><small>แก้หรือปิดแล้ว {number(stats.resolvedTickets)} เรื่อง</small></div>
      </section>
      <NewReports userId={userId} refresh={refresh} openInbox={openInbox} />
      <div className="ba-grid">
        <section className="ba-panel">
          <h3>เรื่องที่ต้องติดตาม</h3>
          {[
            ['ทำงานต่อไม่ได้', stats.urgent, { status: 'pending', priority: 'high' }],
            ['ค้างเกิน 48 ชั่วโมง', stats.waiting, { status: 'pending', priority: 'waiting' }],
            ['เพิ่งแจ้งเข้ามา', stats.openTickets, { status: 'open' }],
            ['กำลังดู', stats.inProgressTickets, { status: 'in_progress' }],
          ].map(([label, count, filters]) => (
            <button key={label} className="ba-pair" onClick={() => openInbox(filters)}>
              {label}
              <strong className={count && filters.priority ? 'text-danger' : ''}>
                {number(count)} <ChevronRight size={15} />
              </strong>
            </button>
          ))}
          <small>เรื่องเดียวกันอาจอยู่ในหลายกลุ่ม</small>
        </section>
        <Trend days={stats.dailySignups} />
      </div>
      <section className="ba-panel">
        <h3>เรื่องค้างแยกตามประเภท</h3>
        {TICKET_TYPES.map(({ id, label }) => {
          const n = stats.unresolvedByType[id] || 0;
          return (
            <button key={id} className="ba-pair" onClick={() => openInbox({ status: 'pending', type: id })}>
              <span>{label}</span>
              <progress value={n} max={unresolved || 1} aria-label={label} />
              <strong>{number(n)} <ChevronRight size={15} /></strong>
            </button>
          );
        })}
      </section>
      <section className="ba-panel">
        <h3>เสียงจากร้านค้าใน 7 วันที่ผ่านมา</h3>
        <p>ได้รับ {number(stats.received7d)} เรื่อง · ปัญหาที่กระทบการทำงานจนทำต่อไม่ได้ {number(stats.blockers7d)} เรื่อง</p>
        <small>หน้าที่มีเรื่องค้างมากที่สุด เฉพาะผู้ที่เลือกแนบข้อมูลหน้าจอ กดเพื่อค้นหาจากชื่อหน้า</small>
        {stats.issuesByPage?.map(row => <button className="ba-pair" key={row.page} onClick={() => openInbox({status:'pending', search:row.page})}>
          <span>{pageNames[row.page] || row.page}</span>
          <strong>{number(row.count)} เรื่อง <ChevronRight size={15}/></strong>
        </button>)}
        {stats.issuesByPage?.length === 0 && <p>ยังไม่มีเรื่องค้างที่ระบุหน้า</p>}
        {!stats.issuesByPage && <small>ต้องติดตั้งฐานข้อมูลรุ่น 005 ฉบับล่าสุดเพื่อดูสถิตินี้</small>}
      </section>
      <small>เฉพาะข้อมูลที่ส่งถึงระบบกลางแล้ว นับวันตามเวลาไทย</small>
    </div>
  );
}

function exportPage(rows) {
  const href = URL.createObjectURL(new Blob([ticketsCsv(rows)], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = href;
  link.download = 'paruay-feedback-' + new Date().toISOString().slice(0, 10) + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function TicketEditor({ ticket, userId, onSaved, onEdit, onDiscard, conflict }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const info = ticket.device_info || {};
  const device = [info.view || ticket.page_path, info.browser, info.screen, ticket.app_version]
    .filter(field => typeof field === 'string' && field).join(' · ');

  async function save(event) {
    event.preventDefault();
    if (saving || conflict) return;
    const form = new FormData(event.currentTarget);
    const nextStatus = form.get('status');
    // Require explicit re-confirmation before closing/resolving a high-severity blocker ticket
    if (ticket.severity === 'high' && ['resolved', 'closed'].includes(nextStatus) && ticket.status !== nextStatus) {
      if (!window.confirm('เรื่องนี้เป็นระดับ "ทำงานต่อไม่ได้" ยืนยันเปลี่ยนสถานะเป็น ' + (TICKET_STATUS_LABELS[nextStatus] || nextStatus) + '?')) {
        return;
      }
    }
    setSaving(true);
    setError('');
    try {
      await updateAdminTicket(userId, ticket, nextStatus, form.get('note'));
      onSaved(ticket.id);
      setSaving(false);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <details className="ba-ticket">
      <summary>
        <span className="ba-topic">
          <strong>{ticket.subject}</strong>
          <small>
            {date(ticket.created_at, true)} · {types[ticket.ticket_type] ?? 'อื่น ๆ'} ·
            <span className={ticket.severity === 'high' ? 'text-danger' : ''}> {severities[ticket.severity]}</span>
          </small>
        </span>
        <b data-status={ticket.status}>{TICKET_STATUS_LABELS[ticket.status]}</b>
      </summary>
      <form onSubmit={save} onChange={() => onEdit(ticket)} className="ba-stack">
        {conflict && <div role="alert" className="ba-conflict">มีคนแก้เรื่องนี้แล้ว ข้อความที่คุณพิมพ์ยังอยู่ คัดลอกเก็บไว้ก่อนเปิดฉบับล่าสุด
          <button type="button" className="btn btn-secondary" onClick={onDiscard}>ทิ้งฉบับร่างและดูข้อมูลล่าสุด</button>
        </div>}
        <p>{ticket.message}</p>
        <div>
          <small>ผู้ส่งและช่องทางติดต่อ</small>
          <p>{[ticket.reporter_name, ticket.contact_info, ticket.reporter_email].filter(Boolean).join(' · ') || 'ไม่ได้ระบุ'}</p>
        </div>
        <div>
          <small>เลขรับเรื่อง {ticket.id}</small>
          {device && <small>{device}</small>}
          <small>อัปเดตล่าสุด {date(ticket.updated_at, true)}</small>
        </div>
        <label>บันทึกภายในทีม
          <textarea name="note" className="form-control" rows="3" disabled={saving}
            maxLength={2000} defaultValue={ticket.admin_note} />
        </label>
        <div className="ba-line">
          <select name="status" aria-label="สถานะเรื่อง" className="form-control"
            disabled={saving} defaultValue={ticket.status}>
            {Object.entries(TICKET_STATUS_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <button type="submit" disabled={saving || conflict} className="btn btn-primary">{saving ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}</button>
        </div>
        {error && <p role="alert" className="text-danger">{error}</p>}
      </form>
    </details>
  );
}

function Inbox({ userId, refresh, filters, setFilters, onSaved }) {
  const { data, error } = useAdminQuery(fetchAdminTickets, userId, refresh, filters);
  const update = patch => setFilters({ ...filters, page: 1, ...patch });
  const [drafts, setDrafts] = useState({});
  function clear(id) {
    setDrafts(prev => { const next={...prev}; delete next[id]; return next; });
  }
  const rows = data?.tickets || [];
  const pinned = Object.values(drafts).filter(t=>!rows.some(r=>r.id===t.id));
  const pages = Math.max(1, Math.ceil((data?.total || 0) / 20));
  const options = [
    ['status', 'ทุกสถานะ', { pending: 'ค้างทั้งหมด', ...TICKET_STATUS_LABELS }],
    ['type', 'ทุกประเภท', types],
    ['priority', 'ทุกระดับ', { ...severities, waiting: 'เกิน 48 ชั่วโมง' }],
  ];
  return (
    <section className="ba-panel">
      <form className="ba-search" onSubmit={event => {
        event.preventDefault();
        update({ search: event.currentTarget.elements.query.value.trim() });
      }}>
        <input key={filters.search} className="form-control" name="query" type="search" defaultValue={filters.search}
          aria-label="ค้นหาเรื่อง" placeholder="ค้นหาเลขรับเรื่อง ข้อความ หรือผู้ส่ง" maxLength={160} />
        <button className="btn btn-secondary"><Search size={16} /> ค้นหา</button>
      </form>
      <div className="ba-line">
        {options.map(([field, title, choices]) => (
          <select key={field} className="form-control" aria-label={title} value={filters[field]}
            onChange={event => update({ [field]: event.target.value })}>
            <option value="">{title}</option>
            {Object.entries(choices).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        ))}
        <button className="btn btn-ghost" onClick={() => setFilters({ ...filtersDefault })}>ล้างตัวกรอง</button>
      </div>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!error && !data && <p role="status">กำลังค้นหา…</p>}
      {data && (
        <>
          <div className="ba-pair">
            <strong>พบ {number(data.total)} เรื่อง</strong>
            <button className="btn btn-secondary btn-sm" disabled={!data.tickets.length}
              onClick={() => exportPage(data.tickets)}><Download size={15} /> CSV หน้านี้</button>
          </div>
          {!data.tickets.length && <p className="py-4">ไม่พบเรื่องในหน้านี้</p>}
          {pinned.length>0 && <p role="status">แสดงเรื่องที่คุณกำลังแก้ไขไว้ด้วย แม้จะอยู่นอกผลค้นหาล่าสุด</p>}
          {[...pinned,...rows].map(t => {
            const base = drafts[t.id] || t;
            return <TicketEditor key={base.id + base.updated_at} ticket={base} userId={userId}
              conflict={base.updated_at !== t.updated_at}
              onEdit={ticket => setDrafts(prev => prev[t.id] ? prev : {...prev, [t.id]:ticket})}
              onDiscard={() => clear(t.id)}
              onSaved={id=>{clear(id); onSaved(id);}} />;
          })}
          {(pages > 1 || filters.page > 1) && (
            <div className="ba-pair">
              <button className="btn btn-secondary btn-sm" disabled={filters.page === 1}
                onClick={() => update({ page: filters.page - 1 })}>ก่อนหน้า</button>
              <span>หน้า {filters.page} / {pages}</span>
              <button className="btn btn-secondary btn-sm" disabled={filters.page >= pages}
                onClick={() => update({ page: filters.page + 1 })}>ถัดไป</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function StoreDetail({s,userId,reload}) {
  const [draft,setDraft]=useState(null);
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState(false);
  const money=v=>((v||0)/100).toLocaleString('th-TH',{minimumFractionDigits:2})+' บาท';
  const stale=draft && draft.rev!==s.revision;
  async function save(){
    setSaving(true);
    try {
      await saveStoreNote(userId,s.id,draft.text,draft.rev);
      setMessage('บันทึกแล้ว'); setDraft(null); reload();
    } catch(e){setMessage(e.message)} finally {setSaving(false)}
  }
  return <details className="op-store">
    <summary>{s.name} · {number(s.sales.count)} บิล · {number(s.products)} สินค้า</summary>
    <p>{storeTypes[s.type]||s.type} · เปิด {date(s.opened)} · {s.slug}</p>
    <small>รหัสร้าน {s.id}</small>
    <div className="op-list">{Object.entries({
      'ขายล่าสุด':date(s.sales.last,true),'ยอดรวมตามบิล':money(s.sales.gross),'คืนเงิน':money(s.refunds),
      'ค่าใช้จ่าย':money(s.expenses),'สมาชิก':s.members,'ประวัติสต็อก':s.movements,
      'กะที่ยังเปิด':s.activeShifts,'ออเดอร์ออนไลน์':s.orders,'เรื่องที่แจ้ง':s.tickets
    }).map(([k,v])=><div key={k} className="ba-pair"><span>{k}</span><b>{v}</b></div>)}</div>
    <label>บันทึกภายในของแอดมิน {s.edited && ' · แก้ไข '+date(s.edited,true)}
      <textarea className="form-control" rows={3} maxLength={2000} disabled={saving}
        value={draft?.text??s.note??''} placeholder="ปัญหาที่พบ สิ่งที่คุยกับร้าน และวันติดตาม"
        onChange={e=>{setMessage('');setDraft({text:e.target.value,rev:draft?.rev??s.revision})}}/>
    </label>
    <button type="button" className="btn btn-primary btn-sm" disabled={saving||!draft||!!stale} onClick={save}>บันทึกโน้ต</button>
    {draft && <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={()=>{setDraft(null);setMessage('')}}>ยกเลิกการแก้ไข</button>}
    <span role="status">{stale?' มีการแก้ไขจากที่อื่น คัดลอกข้อความก่อนโหลดใหม่':message}</span>
  </details>
}

function Directory({data:d,error,userId,filters,change,reload,overview}) {
  const [search,setSearch]=useState(filters.search);
  if(!d)return <p role="status">{error||'กำลังตรวจข้อมูลบัญชี…'}</p>;
  const today=d.traffic?.find(t=>t.day===d.today);
  return <section className="ba-panel op-dir">
    {error && <p role="alert">{error}</p>}
    <h3>บัญชีและผู้เข้าชม</h3>
    <div className="ba-stats">
      <div><span>สมัครทั้งหมด</span><b>{number(d.registered)}</b><small>ยืนยันอีเมล {number(d.confirmed)} บัญชี</small></div>
      <div><span>ร้านทั้งหมด</span><b>{number(d.stores)}</b><small>เจ้าของ {number(d.owners)} บัญชี</small></div>
      <div><span>ผู้เข้าชมวันนี้</span><b>{number(today?.visitors||0)}</b><small>เบราว์เซอร์ไม่ซ้ำ</small></div>
      <div><span>เปิดเว็บวันนี้</span><b>{number(today?.views||0)}</b><small>รวมโหลดซ้ำ</small></div>
    </div>
    <details><summary>สถิติรายวัน · 30 วันล่าสุด</summary>
      <p>แสดงวันที่มีข้อมูลตามเวลาไทย นับเมื่อผู้ใช้อนุญาต ใช้รหัสสุ่มแยกตามเบราว์เซอร์และวัน รวมผู้ใช้เดิมที่กลับมา ไม่รวมเครื่องที่ปิดการติดตาม ตัวเลขเป็นค่าประมาณ</p>
      {d.traffic?.map(t=><div key={t.day} className="ba-pair"><span>{t.day}</span><b>{number(t.visitors)} เบราว์เซอร์ · {number(t.views)} ครั้ง</b></div>)}
    </details>
    {overview?<button className="btn btn-secondary" onClick={()=>change()}>เปิดรายชื่อร้านและบัญชีทั้งหมด →</button>:<>
    <form onSubmit={e=>{e.preventDefault();change({search:search.trim(),page:0})}}>
      <input type="search" className="form-control" aria-label="ค้นหาบัญชีและร้าน" placeholder="ชื่อร้าน ชื่อเจ้าของ อีเมล หรือรหัส" value={search} onChange={e=>setSearch(e.target.value)}/>
      <button className="btn btn-primary">ค้นหา</button>
    </form>
    <p>พบ {number(d.matches)} บัญชี · กดชื่อเพื่อดูร้านทั้งหมดของเจ้าของแต่ละคน</p>
    {d.accounts.map(a=><details key={a.id} className="op-account">
      <summary>{a.full_name||a.email||a.id} · {a.shops} ร้าน
       <small>{a.stores?.map(s=>s.name).join(' · ')||'ยังไม่ได้เปิดร้าน'}</small>
      </summary>
      <p>{a.email} · {a.confirmed?'ยืนยันแล้ว':'ยังไม่ยืนยัน'} · สร้างโปรไฟล์ {date(a.created_at)}</p>
      <small>{a.id}</small>
      {a.stores?.map(s=><StoreDetail key={s.id} {...{s,userId,reload}}/>)}
    </details>)}
    <div className="ba-pair"><button className="btn btn-secondary" disabled={!filters.page} onClick={()=>change({...filters,page:filters.page-1})}>ก่อนหน้า</button>
    หน้า {filters.page+1} / {Math.max(1,Math.ceil(d.matches/15))}
    <button className="btn btn-secondary" disabled={(filters.page+1)*15>=d.matches} onClick={()=>change({...filters,page:filters.page+1})}>ถัดไป</button></div>
    </>}
  </section>
}


const eventNames={admin_beta_overview:'ดูภาพรวม',admin_beta_inbox:'อ่านกล่องรับเรื่อง',admin_directory:'ดึงรายชื่อบัญชีและร้าน',admin_note_store:'แก้โน้ตร้าน',admin_save_ticket:'แก้เรื่องแจ้ง',beta_ai_usage_today:'ดูโควตา',admin_access_recent:'อ่านประวัติ'};
function AccessLog({userId,refresh}){
 const {data,error}=useAdminQuery(fetchAccessLog,userId,refresh);
 return <section className="ba-panel"><h3>ประวัติการเข้าถึงของแอดมิน</h3>
 <p>100 รายการล่าสุด รวมการโหลดอัตโนมัติ เวลาไทย · แสดงรหัสผู้ดูแลและรหัสรายการที่แก้ไข</p>
 {error&&<p role="alert">{error}</p>}
 {data?.map(row=><div className="ba-pair" key={row.id}><span>{date(row.opened,true)} · {row.actor.slice(0,8)}</span><b>{eventNames[row.section]} {row.target?.slice(0,8)}</b></div>)}</section>
}
function Health({ stats, userId, refresh, openInbox }) {
  const { getMfaStatus, signOutAllDevices } = useAuth();
  const { data, error } = useAdminQuery(checkSystemServicesHealth, userId, refresh);
  const [mfa, setMfa] = useState(null);
  React.useEffect(() => { getMfaStatus?.().then(setMfa); }, [getMfaStatus]);
  const { proxy, usage } = data || {};
  const configured = proxy?.configured;
  return (
    <div className="ba-stack">
      <section className="ba-panel">
        <h3>ความปลอดภัยบัญชีผู้ดูแล</h3>
        <div className="ba-pair">
          ยืนยันตัวตน 2 ชั้น (2FA / TOTP)
          <strong className={mfa?.enabled ? 'text-success' : 'text-danger'}>
            {mfa === null ? 'กำลังตรวจ…' : mfa.enabled ? 'เปิดใช้แล้ว' : 'ยังไม่เปิด — แนะนำเปิดในหน้าตั้งค่าร้าน'}
          </strong>
        </div>
        <div className="ba-pair">
          เพิกถอน Session ทุกอุปกรณ์
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
            if (window.confirm('ยืนยันออกจากระบบบัญชีผู้ดูแลจากทุกอุปกรณ์?')) signOutAllDevices?.();
          }}>ออกจากระบบทุกเครื่อง</button>
        </div>
      </section>
      <section className="ba-panel">
        <h3>บริการกลาง</h3>
        <div className="ba-pair">ฐานข้อมูล Supabase <strong>โหลดภาพรวมสำเร็จ</strong></div>
        <div className="ba-pair">สินค้าทุกร้าน <strong>{number(stats.totalProducts)} รายการ</strong></div>
        <div className="ba-pair">
          อ่านฉลากด้วย Gemini
          <strong>{configured ? 'ตั้งค่าคีย์กลางแล้ว' : configured === false ? 'ตั้งค่าไม่ครบ' : data || error ? 'ตรวจสอบไม่ได้' : 'กำลังตรวจ…'}</strong>
        </div>
        {configured && (
          <div className="ba-pair">
            โควตาต่อบัญชี <strong>{proxy.rateLimitPerMin} ครั้งต่อนาที · {proxy.dailyLimitPerUser} ครั้งต่อวัน</strong>
          </div>
        )}
        {usage ? (
          <div className="ba-pair">
            ใช้โควตาวันนี้
            <progress aria-label="ใช้โควตาวันนี้" max={usage.limit_today} value={usage.used_today} />
            <strong>{usage.used_today} / {usage.limit_today} ครั้ง</strong>
          </div>
        ) : data && <p>อ่านยอดใช้ไม่ได้ ตรวจสอบว่าติดตั้งฐานข้อมูลรุ่น 006 แล้ว</p>}
        {error && <p role="alert">{error}</p>}
        <small>ตรวจเฉพาะการตั้งค่า ยังไม่ได้ส่งภาพให้ Gemini ยอดโควตารวมคำขอที่อ่านภาพไม่สำเร็จด้วย</small>
      </section>
      <section className="ba-panel">
        <h3>ประวัติการดูแลเรื่องแจ้ง 20 รายการล่าสุด</h3>
        {!stats.activity.length && <p>ยังไม่มีการอัปเดตเรื่อง</p>}
        {stats.activity.map(log => (
          <button className="ba-pair" key={log.id} onClick={() => openInbox({ search: log.entity_id })}>
            <span>{log.full_name || 'ผู้ดูแล'} · {date(log.created_at, true)}</span>
            <strong>#{log.entity_id.slice(0, 8)} · {TICKET_STATUS_LABELS[log.status]} <ChevronRight size={15} /></strong>
          </button>
        ))}
      </section>
    </div>
  );
}

function AdminConsole({ userId }) {
  const [refresh, setRefresh] = useState(0);
  const [tab, setTab] = useState('overview');
  const [filters, setFilters] = useState(filtersDefault);
  const [notice, setNotice] = useState('');
  const {version, state} = useAdminLive(userId);
  const {data:stats, error, at} = useAdminQuery(fetchAdminOverview, userId, refresh + version.overview);
  const [lookup,setLookup]=useState({search:'',page:0});
  const directory=useAdminQuery(fetchDirectory,userId,refresh+version.overview,lookup);
  const [seen, setSeen] = useState(null);
  const total = stats ? stats.openTickets + stats.inProgressTickets + stats.resolvedTickets : null;
  const newCount = total !== null && seen !== null ? Math.max(0, total - seen) : 0;
  if (total !== null && (seen === null || total < seen)) setSeen(total);

  function openInbox(patch) {
    setSeen(total);
    setFilters({ ...filtersDefault, ...patch });
    setTab('tickets');
    setNotice('');
  }
  function reload(message = '') {
    setNotice(message);
    setRefresh(n => n + 1);
  }
  const tabs = {
    overview: 'ภาพรวม', tickets: 'กล่องรับเรื่อง', directory: 'ร้านและผู้ใช้', health: 'สถานะระบบ', access:'ประวัติแอดมิน',
  };
  return (
    <div className="page-shell beta-admin">
      <div className="section-header">
        <div>
          <h2>ศูนย์แอดมิน</h2>
          <small className="ba-live" data-state={error ? 'error' : state}>
            <i aria-hidden="true"/>{error ? 'ข้อมูลอาจล่าช้า' : liveLabels[state]}
            {at && ' · ตรวจล่าสุด ' + new Date(at).toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok'})}
          </small>
        </div>
        <button className="btn btn-secondary btn-sm" disabled={!stats && !error} onClick={() => reload()}>
          <RefreshCw size={15} /> โหลดใหม่
        </button>
      </div>
      {error && <p role="alert" className="ba-panel text-danger">{error}</p>}
      {!stats && !error && <p role="status">กำลังโหลดข้อมูลกลาง…</p>}
      {stats && (
        <>
          <nav className="ba-tabs" aria-label="เมนูผู้ดูแล">
            {Object.entries(tabs).map(([key, label]) => (
              <button key={key} aria-pressed={tab === key} onClick={() => {
                if (key === 'tickets') setSeen(total);
                setTab(key);
                setNotice('');
              }}>
                {label}{key === 'tickets' && stats.openTickets > 0 && <span>{number(stats.openTickets)}</span>}
              </button>
            ))}
          </nav>
          <div aria-live="polite">
            {newCount>0 && <button type="button" className="ba-new" onClick={() => tab === 'tickets' ? setSeen(total) : openInbox({status:'open'})}>
              มีเรื่องใหม่ {number(newCount)} เรื่อง · {tab === 'tickets' ? 'รับทราบ' : 'เปิดกล่องรับเรื่อง'} <ChevronRight size={17}/>
            </button>}
          </div>
          {notice && <p role="status" className="mb-4 text-success">{notice}</p>}
          {tab === 'overview' && <Directory {...directory} userId={userId} filters={lookup} change={()=>setTab('directory')} overview/>}
          {tab === 'overview' && <Overview stats={stats} openInbox={openInbox} userId={userId} refresh={refresh+version.feedback} />}
          {tab === 'tickets' && <Inbox key={JSON.stringify(filters)} userId={userId} refresh={refresh+version.feedback} filters={filters}
            setFilters={setFilters} onSaved={id => reload('บันทึกเรื่อง #' + id.slice(0, 8) + ' แล้ว')} />}
          {tab === 'directory' && <Directory {...directory} userId={userId} filters={lookup} change={setLookup} reload={reload}/>}
          {tab === 'access' && <AccessLog userId={userId} refresh={refresh}/>}
          {tab === 'health' && <Health stats={stats} userId={userId} refresh={refresh+version.quota} openInbox={openInbox} />}
        </>
      )}
    </div>
  );
}

export function SuperAdminView() {
  const { currentUser } = useAuth();
  if (!currentUser?.isPlatformAdmin || currentUser.authProvider !== 'supabase') {
    return <div className="page-shell" role="alert">เฉพาะบัญชีผู้ดูแลระบบที่ยืนยันกับพารวยแล้ว</div>;
  }
  return <AdminConsole key={currentUser.id} userId={currentUser.id} />;
}
