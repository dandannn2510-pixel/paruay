import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield,
  Database,
  Users,
  Store,
  Activity,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  MessageSquare,
  Download,
  Search,
  Server,
  Receipt,
  Package,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getProductHubStats } from '../services/productHub';
import {
  fetchAdminOverview,
  fetchAdminTickets,
  updateAdminTicket,
  checkSystemServicesHealth,
} from '../services/adminService';
import {
  TICKET_TYPES,
  TICKET_STATUS_LABELS,
  APP_BETA_VERSION,
} from '../services/feedbackService';
import { BETA_BADGE_LABEL } from '../utils/plans';

const TYPE_LABEL_MAP = Object.fromEntries(TICKET_TYPES.map((t) => [t.id, t.label]));

const STORE_TYPE_TH = {
  grocery: 'ร้านขายของชำ',
  minimart: 'มินิมาร์ท',
  fresh_market: 'ร้านของสด',
  beverage: 'ร้านเครื่องดื่ม',
  bulk: 'สินค้าแบ่งขาย',
  general: 'ร้านค้าทั่วไป',
};

export function SuperAdminView() {
  const { currentUser, getPlatformSummary, platformAuditLogs } = useAuth();

  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'tickets' | 'stores' | 'system'
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [overviewError, setOverviewError] = useState('');
  const [tickets, setTickets] = useState([]);
  const [ticketSource, setTicketSource] = useState('local');
  const [health, setHealth] = useState(null);
  const [notice, setNotice] = useState('');

  // Ticket filters & editing
  const [ticketFilterStatus, setTicketFilterStatus] = useState('all');
  const [ticketFilterType, setTicketFilterType] = useState('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const [editingNoteMap, setEditingNoteMap] = useState({});
  const [savingTicketId, setSavingTicketId] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setOverviewError('');
    try {
      const [ovRes, tkRes, hlRes] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminTickets(),
        checkSystemServicesHealth(),
      ]);
      if (ovRes.ok) {
        setOverview(ovRes.data);
      } else {
        setOverview(null);
        setOverviewError(ovRes.reason || '');
      }
      setTickets(tkRes.tickets || []);
      setTicketSource(tkRes.source || 'local');
      setHealth(hlRes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser?.isPlatformAdmin) {
      loadAll();
    }
  }, [currentUser?.isPlatformAdmin, loadAll]);

  if (!currentUser?.isPlatformAdmin) {
    return (
      <div className="page-shell">
        <div className="inline-alert inline-alert-danger">
          <AlertCircle size={18} />
          <span>หน้านี้เข้าได้เฉพาะผู้ดูแลระบบ (Platform Admin) ที่เปิดสิทธิ์ในฐานข้อมูลแล้วเท่านั้น</span>
        </div>
      </div>
    );
  }

  const localSummary = getPlatformSummary();
  const hubStats = getProductHubStats();

  const stats = overview
    ? {
        totalUsers: overview.totalUsers,
        totalStores: overview.totalStores,
        activeStores7d: overview.activeStores7d,
        totalProducts: overview.totalProducts,
        totalSalesBills: overview.totalSalesBills,
        todaySalesBills: overview.todaySalesBills,
        openTickets: overview.openTickets,
        inProgressTickets: overview.inProgressTickets,
        resolvedTickets: overview.resolvedTickets,
        source: 'cloud',
      }
    : {
        totalUsers: localSummary.totalUsers,
        totalStores: localSummary.totalStores,
        activeStores7d: 0,
        totalProducts: 0,
        totalSalesBills: 0,
        todaySalesBills: 0,
        openTickets: tickets.filter((t) => t.status === 'open').length,
        inProgressTickets: tickets.filter((t) => t.status === 'in_progress').length,
        resolvedTickets: tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length,
        source: 'local',
      };

  const filteredTickets = tickets.filter((t) => {
    if (ticketFilterStatus !== 'all' && t.status !== ticketFilterStatus) return false;
    if (ticketFilterType !== 'all' && t.ticket_type !== ticketFilterType) return false;
    const q = ticketSearch.trim().toLowerCase();
    if (q) {
      const hay = `${t.subject || ''} ${t.message || ''} ${t.reporter_name || ''} ${t.reporter_email || ''} ${t.contact_info || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleUpdateTicket = async (ticket, nextStatus) => {
    setSavingTicketId(ticket.id);
    const note = editingNoteMap[ticket.id] !== undefined ? editingNoteMap[ticket.id] : (ticket.admin_note || '');
    const res = await updateAdminTicket(ticket.id, nextStatus, note);
    setSavingTicketId(null);
    if (res.ok) {
      setTickets((prev) =>
        prev.map((t) => (t.id === ticket.id ? { ...t, status: nextStatus, admin_note: note } : t))
      );
      setNotice('อัปเดตสถานะเรื่องแจ้งปัญหาแล้ว');
      setTimeout(() => setNotice(''), 3000);
    } else {
      setNotice('อัปเดตไม่สำเร็จ: ' + (res.reason || ''));
    }
  };

  const handleExportTicketsCsv = () => {
    const header = ['id', 'created_at', 'type', 'severity', 'status', 'subject', 'message', 'reporter', 'contact', 'page_path', 'admin_note'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredTickets.map((t) =>
      [
        t.id,
        t.created_at,
        t.ticket_type,
        t.severity,
        t.status,
        t.subject,
        t.message,
        t.reporter_name || t.reporter_email || '',
        t.contact_info || '',
        t.page_path || '',
        t.admin_note || '',
      ]
        .map(esc)
        .join(',')
    );
    const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paruay_feedback_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const dailySignups = Array.isArray(overview?.dailySignups) ? overview.dailySignups : [];
  const maxDaily = Math.max(1, ...dailySignups.map((d) => Math.max(Number(d.users) || 0, Number(d.stores) || 0)));

  return (
    <div className="page-shell">
      <div className="section-header">
        <div>
          <h2>ศูนย์ผู้ดูแลระบบ (Admin Console)</h2>
          <p className="section-subtitle">
            {BETA_BADGE_LABEL} ({APP_BETA_VERSION}) — ดูภาพรวมผู้ใช้ ข้อเสนอแนะ ร้านค้า และสถานะบริการกลาง
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="status-pill status-normal">
            <Shield size={14} /> Least Privilege
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadAll} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            <span>รีเฟรชข้อมูล</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="inline-alert inline-alert-success mb-4">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {overviewError && (
        <div className="inline-alert inline-alert-warning mb-4">
          <AlertCircle size={18} />
          <span>
            ยังดึงข้อมูลรวมจาก Supabase ไม่ได้ ({overviewError}) — ตรวจสอบว่ารันไฟล์ <code>migrations/004_public_beta_feedback_admin.sql</code> และตั้งค่า <code>is_platform_admin = TRUE</code> ให้บัญชีนี้แล้ว
          </span>
        </div>
      )}

      {/* Admin Tabs */}
      <div className="admin-tabs-bar mb-5" role="tablist">
        <button
          type="button"
          className={`admin-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          <Activity size={16} />
          <span>ภาพรวมระบบ</span>
        </button>
        <button
          type="button"
          className={`admin-tab-btn ${activeTab === 'tickets' ? 'active' : ''}`}
          onClick={() => setActiveTab('tickets')}
        >
          <MessageSquare size={16} />
          <span>แจ้งปัญหา / คอมเมนต์ ({stats.openTickets})</span>
        </button>
        <button
          type="button"
          className={`admin-tab-btn ${activeTab === 'stores' ? 'active' : ''}`}
          onClick={() => setActiveTab('stores')}
        >
          <Store size={16} />
          <span>ร้านค้าและผู้ใช้ ({stats.totalStores})</span>
        </button>
        <button
          type="button"
          className={`admin-tab-btn ${activeTab === 'system' ? 'active' : ''}`}
          onClick={() => setActiveTab('system')}
        >
          <Server size={16} />
          <span>คลังกลางและประวัติระบบ</span>
        </button>
      </div>

      {/* TAB 1: Overview */}
      {activeTab === 'overview' && (
        <>
          <div className="metrics-grid mb-6">
            <div className="metric-card">
              <div className="metric-icon-wrap"><Users size={20} /></div>
              <div className="metric-info">
                <span className="metric-label">ผู้ใช้ที่สมัครทั้งหมด</span>
                <h3 className="metric-number tabular-nums">{stats.totalUsers}</h3>
                <span className="metric-meta">{stats.source === 'cloud' ? 'จาก Supabase จริง' : 'เฉพาะเบราว์เซอร์นี้'}</span>
              </div>
            </div>
            <div className="metric-card">
              <div className="metric-icon-wrap"><Store size={20} /></div>
              <div className="metric-info">
                <span className="metric-label">ร้านค้าที่เปิดใช้งาน</span>
                <h3 className="metric-number tabular-nums">{stats.totalStores}</h3>
                <span className="metric-meta">ขายจริงใน 7 วัน: {stats.activeStores7d} ร้าน</span>
              </div>
            </div>
            <div className="metric-card">
              <div className="metric-icon-wrap"><Receipt size={20} /></div>
              <div className="metric-info">
                <span className="metric-label">บิลขายทั้งระบบ</span>
                <h3 className="metric-number tabular-nums">{stats.totalSalesBills}</h3>
                <span className="metric-meta">วันนี้ {stats.todaySalesBills} บิล</span>
              </div>
            </div>
            <div className="metric-card">
              <div className="metric-icon-wrap"><MessageSquare size={20} /></div>
              <div className="metric-info">
                <span className="metric-label">แจ้งปัญหาที่ยังไม่ปิด</span>
                <h3 className="metric-number tabular-nums">{stats.openTickets + stats.inProgressTickets}</h3>
                <span className="metric-meta">ใหม่ {stats.openTickets} / กำลังดู {stats.inProgressTickets} / แก้แล้ว {stats.resolvedTickets}</span>
              </div>
            </div>
          </div>

          <div className="dashboard-sections-grid mb-6">
            {/* Live Service Health */}
            <div className="pos-card-box">
              <h3 className="card-box-title">
                <Server size={18} className="text-primary" />
                <span>สถานะบริการหลัก</span>
              </h3>
              <div className="admin-health-list">
                <div className="admin-health-row">
                  <span>ฐานข้อมูล Supabase</span>
                  <span className={`status-pill ${health?.supabase?.ok ? 'status-normal' : 'status-out'}`}>
                    {health?.supabase?.label || 'กำลังตรวจ...'}
                  </span>
                </div>
                <div className="admin-health-row">
                  <span>Gemini AI คีย์กลาง (/api/ai-analyze)</span>
                  <span className={`status-pill ${health?.aiProxy?.ok ? 'status-normal' : 'status-low'}`}>
                    {health?.aiProxy?.label || 'กำลังตรวจ...'}
                  </span>
                </div>
                <div className="admin-health-row">
                  <span>โหมดการให้บริการ</span>
                  <span className="status-pill status-normal">ทดลองใช้ฟรี (ยังไม่เก็บเงิน)</span>
                </div>
                <div className="admin-health-row">
                  <span>สินค้าทั้งหมดในทุกหน้าร้าน</span>
                  <strong className="tabular-nums">{stats.totalProducts.toLocaleString('th-TH')} รายการ</strong>
                </div>
                <div className="admin-health-row">
                  <span>คลังสินค้ากลาง (ค้นพบ / ไม่พบ)</span>
                  <strong className="tabular-nums">{hubStats.barcodeHits} / {hubStats.barcodeMisses}</strong>
                </div>
              </div>
            </div>

            {/* 14-day Signup Trend */}
            <div className="pos-card-box">
              <h3 className="card-box-title">
                <Activity size={18} className="text-primary" />
                <span>ผู้สมัครและร้านใหม่ 14 วันล่าสุด</span>
              </h3>
              {dailySignups.length === 0 ? (
                <p className="text-sm text-muted py-6 text-center">ยังไม่มีข้อมูลรายวันจากคลาวด์</p>
              ) : (
                <div className="admin-bar-chart" role="img" aria-label="กราฟผู้สมัครและร้านใหม่ 14 วันล่าสุด">
                  {dailySignups.map((d) => {
                    const uH = Math.round(((Number(d.users) || 0) / maxDaily) * 100);
                    const sH = Math.round(((Number(d.stores) || 0) / maxDaily) * 100);
                    return (
                      <div key={d.day} className="admin-bar-col" title={`${d.day}: ผู้ใช้ ${d.users}, ร้าน ${d.stores}`}>
                        <div className="admin-bar-track">
                          <div className="admin-bar-fill users" style={{ height: `${Math.max(4, uH)}%` }} />
                          <div className="admin-bar-fill stores" style={{ height: `${Math.max(4, sH)}%` }} />
                        </div>
                        <span className="admin-bar-lbl">{d.day.slice(8)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="flex gap-4 text-xs text-muted mt-3">
                <span className="flex items-center gap-1"><i className="admin-dot users" /> บัญชีผู้ใช้ใหม่</span>
                <span className="flex items-center gap-1"><i className="admin-dot stores" /> ร้านค้าใหม่</span>
              </div>
            </div>
          </div>

          <div className="inline-alert inline-alert-info">
            <Shield size={18} />
            <span>
              เพื่อรักษาความลับของเจ้าของร้าน หน้าแอดมินนี้ดูเฉพาะตัวเลขภาพรวม รายชื่อร้าน/ผู้ใช้ และเรื่องแจ้งปัญหาเท่านั้น
              ไม่เปิดดูราคาทุน ยอดขายเป็นเงิน กำไร หรือเบอร์โทรลูกค้าของแต่ละร้าน
            </span>
          </div>
        </>
      )}

      {/* TAB 2: Feedback & Bug Tickets */}
      {activeTab === 'tickets' && (
        <div className="pos-card-box">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="card-box-title mb-0">กล่องรับแจ้งปัญหาและข้อเสนอแนะ</h3>
              <p className="text-xs text-muted">
                แหล่งข้อมูล: {ticketSource === 'cloud' ? 'Supabase support_tickets + เครื่องนี้' : 'เฉพาะในเครื่องนี้'}
              </p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportTicketsCsv} disabled={filteredTickets.length === 0}>
              <Download size={15} />
              <span>ส่งออก CSV</span>
            </button>
          </div>

          <div className="filter-controls-bar mb-4">
            <div className="search-input-wrapper">
              <Search size={16} className="input-icon" />
              <input
                type="text"
                className="form-control"
                placeholder="ค้นหาหัวข้อ ข้อความ หรือผู้ส่ง..."
                value={ticketSearch}
                onChange={(e) => setTicketSearch(e.target.value)}
              />
            </div>
            <select className="form-control select-dropdown" value={ticketFilterStatus} onChange={(e) => setTicketFilterStatus(e.target.value)}>
              <option value="all">ทุกสถานะ</option>
              <option value="open">ใหม่</option>
              <option value="in_progress">กำลังดู</option>
              <option value="resolved">แก้แล้ว</option>
              <option value="closed">ปิดแล้ว</option>
            </select>
            <select className="form-control select-dropdown" value={ticketFilterType} onChange={(e) => setTicketFilterType(e.target.value)}>
              <option value="all">ทุกประเภท</option>
              {TICKET_TYPES.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </div>

          {filteredTickets.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">ยังไม่มีรายการแจ้งปัญหาตามเงื่อนไขที่เลือก</p>
          ) : (
            <div className="admin-ticket-list">
              {filteredTickets.map((t) => {
                const noteVal = editingNoteMap[t.id] !== undefined ? editingNoteMap[t.id] : (t.admin_note || '');
                return (
                  <article key={t.id} className="admin-ticket-card">
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="admin-type-tag">{TYPE_LABEL_MAP[t.ticket_type] || t.ticket_type || 'ทั่วไป'}</span>
                          {t.severity === 'high' && <span className="status-pill status-out">เร่งด่วน</span>}
                          <strong className="text-sm">{t.subject}</strong>
                        </div>
                        <div className="text-xs text-muted">
                          {new Date(t.created_at).toLocaleString('th-TH')}
                          {t.reporter_name ? ` · ${t.reporter_name}` : ''}
                          {t.reporter_email ? ` (${t.reporter_email})` : ''}
                          {t.contact_info ? ` · ติดต่อ: ${t.contact_info}` : ''}
                        </div>
                      </div>
                      <span className={`status-pill ${t.status === 'resolved' || t.status === 'closed' ? 'status-normal' : t.status === 'in_progress' ? 'status-low' : 'status-out'}`}>
                        {TICKET_STATUS_LABELS[t.status] || t.status}
                      </span>
                    </div>

                    <p className="text-sm mb-2 whitespace-pre-wrap">{t.message}</p>

                    {t.device_info && Object.keys(t.device_info).length > 0 && (
                      <div className="admin-device-meta">
                        หน้า: {t.device_info.view || t.page_path || '-'} | จอ: {t.device_info.screen || '-'} | ออนไลน์: {t.device_info.online ? 'ใช่' : 'ไม่'} | {t.device_info.userAgent || ''}
                      </div>
                    )}

                    <div className="admin-ticket-actions">
                      <input
                        type="text"
                        className="form-control form-control-sm flex-1"
                        placeholder="โน้ตแอดมิน (เช่น แก้แล้วในรอบ commit ...)"
                        value={noteVal}
                        onChange={(e) => setEditingNoteMap((prev) => ({ ...prev, [t.id]: e.target.value }))}
                      />
                      <select
                        className="form-control form-control-sm"
                        style={{ width: 'auto' }}
                        value={t.status}
                        disabled={savingTicketId === t.id}
                        onChange={(e) => handleUpdateTicket(t, e.target.value)}
                      >
                        <option value="open">ใหม่</option>
                        <option value="in_progress">กำลังดู</option>
                        <option value="resolved">แก้แล้ว</option>
                        <option value="closed">ปิดแล้ว</option>
                      </select>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={savingTicketId === t.id}
                        onClick={() => handleUpdateTicket(t, t.status)}
                      >
                        บันทึกโน้ต
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Stores & Users */}
      {activeTab === 'stores' && (
        <div className="flex flex-col gap-5">
          <div className="pos-card-box">
            <h3 className="card-box-title">
              <Store size={18} className="text-primary" />
              <span>ร้านค้าล่าสุด ({overview?.recentStores?.length || 0})</span>
            </h3>
            {!overview?.recentStores?.length ? (
              <p className="text-sm text-muted py-4 text-center">ยังไม่มีข้อมูลร้านค้าจากคลาวด์</p>
            ) : (
              <div className="table-responsive-wrapper">
                <table className="pos-table text-sm">
                  <thead>
                    <tr>
                      <th>ชื่อร้าน</th>
                      <th>ประเภท</th>
                      <th>เจ้าของ (อีเมล)</th>
                      <th>สินค้า</th>
                      <th>บิลขาย</th>
                      <th>ขายล่าสุด</th>
                      <th>สมัครเมื่อ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentStores.map((st) => (
                      <tr key={st.id}>
                        <td><strong>{st.name}</strong></td>
                        <td>{STORE_TYPE_TH[st.store_type] || st.store_type}</td>
                        <td className="text-xs text-muted">{st.owner_email || '-'}</td>
                        <td className="tabular-nums">{st.product_count}</td>
                        <td className="tabular-nums">{st.bill_count}</td>
                        <td className="text-xs">{st.last_sale_at ? new Date(st.last_sale_at).toLocaleDateString('th-TH') : 'ยังไม่ขาย'}</td>
                        <td className="text-xs">{new Date(st.created_at).toLocaleDateString('th-TH')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="pos-card-box">
            <h3 className="card-box-title">
              <Users size={18} className="text-primary" />
              <span>บัญชีผู้ใช้ล่าสุด ({overview?.recentUsers?.length || 0})</span>
            </h3>
            {!overview?.recentUsers?.length ? (
              <p className="text-sm text-muted py-4 text-center">ยังไม่มีข้อมูลผู้ใช้จากคลาวด์</p>
            ) : (
              <div className="table-responsive-wrapper">
                <table className="pos-table text-sm">
                  <thead>
                    <tr>
                      <th>ชื่อ</th>
                      <th>อีเมล</th>
                      <th>จำนวนร้าน</th>
                      <th>บทบาทระบบ</th>
                      <th>วันที่สมัคร</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentUsers.map((u) => (
                      <tr key={u.id}>
                        <td><strong>{u.full_name || '-'}</strong></td>
                        <td className="text-xs">{u.email}</td>
                        <td className="tabular-nums">{u.store_count}</td>
                        <td>{u.is_platform_admin ? <span className="status-pill status-normal">Admin</span> : 'ผู้ใช้ทั่วไป'}</td>
                        <td className="text-xs">{new Date(u.created_at).toLocaleDateString('th-TH')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Product Hub & Audit */}
      {activeTab === 'system' && (
        <div className="flex flex-col gap-5">
          <div className="metrics-grid">
            <div className="metric-card">
              <div className="metric-icon-wrap"><Database size={20} /></div>
              <div className="metric-info">
                <span className="metric-label">สินค้าในคลังกลาง</span>
                <h3 className="metric-number tabular-nums">{hubStats.verifiedGlobalCount}</h3>
                <span className="metric-meta">รอตรวจ {hubStats.pendingSubmissions} รายการ</span>
              </div>
            </div>
            <div className="metric-card">
              <div className="metric-icon-wrap"><Package size={20} /></div>
              <div className="metric-info">
                <span className="metric-label">แจ้งข้อมูลสินค้าผิด</span>
                <h3 className="metric-number tabular-nums">{hubStats.openReports}</h3>
                <span className="metric-meta">จากการค้นหาทั้งหมด</span>
              </div>
            </div>
          </div>

          <div className="pos-card-box">
            <h3 className="card-box-title">บันทึกเหตุการณ์ระบบในเบราว์เซอร์ (Audit Log — ล่าสุด {platformAuditLogs.length})</h3>
            {platformAuditLogs.length === 0 ? (
              <p className="text-sm text-muted py-4 text-center">ยังไม่มีบันทึกเหตุการณ์</p>
            ) : (
              <div className="table-responsive-wrapper">
                <table className="pos-table text-xs">
                  <thead>
                    <tr>
                      <th>เวลา</th>
                      <th>เหตุการณ์</th>
                      <th>ประเภท</th>
                      <th>ผู้ดำเนินการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {platformAuditLogs.slice(0, 30).map((log) => (
                      <tr key={log.id}>
                        <td className="font-mono">{new Date(log.createdAt).toLocaleString('th-TH')}</td>
                        <td><strong>{log.action}</strong></td>
                        <td>{log.entityType}</td>
                        <td>{log.actorEmail || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
