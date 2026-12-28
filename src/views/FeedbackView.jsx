import React, { useState } from 'react';
import {
  ArrowLeft,
  Send,
  CheckCircle2,
  AlertCircle,
  Bug,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  MonitorSmartphone,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  TICKET_TYPES,
  TICKET_SEVERITIES,
  TICKET_STATUS_LABELS,
  submitFeedbackTicket,
  listLocalFeedbackTickets,
} from '../services/feedbackService';
import { BETA_BADGE_LABEL } from '../utils/plans';

const TYPE_ICONS = {
  bug: Bug,
  usability: HelpCircle,
  feature: Lightbulb,
  comment: MessageSquare,
};

export function FeedbackView({ onBack, currentViewName = '', standalone = true }) {
  const { currentUser, activeStore } = useAuth();

  const [ticketType, setTicketType] = useState('bug');
  const [severity, setSeverity] = useState('normal');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [reporterName, setReporterName] = useState(currentUser?.fullName || '');
  const [contactInfo, setContactInfo] = useState(currentUser?.email || '');
  const [includeDeviceInfo, setIncludeDeviceInfo] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resultBanner, setResultBanner] = useState(null);
  const [history, setHistory] = useState(() => listLocalFeedbackTickets());

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResultBanner(null);

    if (!subject.trim() || !message.trim()) {
      setError('กรุณากรอกหัวข้อและรายละเอียดที่พบ');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitFeedbackTicket({
        ticketType,
        severity,
        subject,
        message,
        reporterName,
        reporterEmail: currentUser?.email || '',
        contactInfo,
        currentView: currentViewName,
        storeId: activeStore?.id && !activeStore?.isDemo ? activeStore.id : null,
        userId: currentUser?.id && currentUser.id !== 'demo_user' ? currentUser.id : null,
        includeDeviceInfo,
      });

      if (!res.ok) {
        setError(res.error || 'ส่งข้อมูลไม่สำเร็จ');
        return;
      }

      setHistory(listLocalFeedbackTickets());
      setSubject('');
      setMessage('');
      setResultBanner({
        syncedToCloud: res.syncedToCloud,
        text: res.syncedToCloud
          ? 'ส่งข้อความถึงทีมงานเรียบร้อยแล้ว ขอบคุณที่ช่วยทดสอบและบอกปัญหาให้เรารู้ครับ'
          : 'บันทึกไว้ในเครื่องนี้แล้ว (ยังไม่สามารถส่งเข้าเซิร์ฟเวอร์ได้ในตอนนี้ — กรุณาลองส่งใหม่เมื่อออนไลน์)',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const innerContent = (
    <div className="feedback-page-grid">
      {/* Left: Form */}
      <div className="pos-card-box">
        <div className="feedback-beta-note">
          <span className="beta-tag">{BETA_BADGE_LABEL}</span>
          <p>
            ตอนนี้พารวยเปิดให้ทดลองใช้ฟรีเพื่อให้ทุกคนช่วยลองใช้งานจริง
            ถ้ากดแล้วไม่ติด ขึ้นข้อความงงๆ หรืออยากให้เพิ่มอะไร พิมพ์บอกเราสั้นๆ ได้เลยครับ
          </p>
        </div>

        {resultBanner && (
          <div className={`inline-alert ${resultBanner.syncedToCloud ? 'inline-alert-success' : 'inline-alert-warning'} mb-4`}>
            <CheckCircle2 size={18} />
            <span>{resultBanner.text}</span>
          </div>
        )}

        {error && (
          <div className="inline-alert inline-alert-danger mb-4">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="feedback-form">
          <div className="form-group">
            <label className="form-label">เรื่องที่ต้องการแจ้ง</label>
            <div className="feedback-type-grid">
              {TICKET_TYPES.map((t) => {
                const Icon = TYPE_ICONS[t.id] || MessageSquare;
                const active = ticketType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`feedback-type-btn ${active ? 'active' : ''}`}
                    onClick={() => setTicketType(t.id)}
                  >
                    <Icon size={16} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {ticketType === 'bug' && (
            <div className="form-group">
              <label className="form-label">กระทบการใช้งานมากแค่ไหน</label>
              <div className="feedback-sev-row">
                {TICKET_SEVERITIES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`feedback-sev-btn ${severity === s.id ? 'active' : ''}`}
                    onClick={() => setSeverity(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="fb-subject">หัวข้อสั้นๆ *</label>
            <input
              id="fb-subject"
              type="text"
              className="form-control"
              placeholder="เช่น สแกนบาร์โค้ดบน iPhone ไม่ติด, กดพักบิลแล้วรายการหาย"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={120}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="fb-message">รายละเอียด (เกิดตอนทำอะไรอยู่ / อยากให้เป็นแบบไหน) *</label>
            <textarea
              id="fb-message"
              className="form-control"
              rows={5}
              placeholder="เล่าแบบภาษาปกติได้เลยครับ เช่น เข้าหน้าไหน กดปุ่มไหน แล้วเจออะไร หรือใช้มือถือรุ่นอะไร"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={2000}
              required
            />
          </div>

          <div className="form-row">
            <div className="form-group flex-1">
              <label className="form-label" htmlFor="fb-name">ชื่อหรือชื่อร้าน (ไม่บังคับ)</label>
              <input
                id="fb-name"
                type="text"
                className="form-control"
                placeholder="เช่น ป้าแดง ร้านชำซอย 5"
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
              />
            </div>
            <div className="form-group flex-1">
              <label className="form-label" htmlFor="fb-contact">อีเมล / LINE / เบอร์ติดต่อกลับ (ไม่บังคับ)</label>
              <input
                id="fb-contact"
                type="text"
                className="form-control"
                placeholder="เผื่อทีมงานทักกลับไปแจ้งตอนแก้เสร็จ"
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
              />
            </div>
          </div>

          <label className="feedback-device-opt">
            <input
              type="checkbox"
              checked={includeDeviceInfo}
              onChange={(e) => setIncludeDeviceInfo(e.target.checked)}
            />
            <MonitorSmartphone size={15} className="shrink-0" />
            <span>แนบข้อมูลอุปกรณ์เบื้องต้น (ขนาดจอ, ชนิดเบราว์เซอร์, หน้าที่เปิดอยู่) เพื่อให้ทีมงานไล่ปัญหาได้เร็วขึ้น — ไม่ส่งรหัสผ่านหรือยอดขาย</span>
          </label>

          <button
            type="submit"
            className="btn btn-primary btn-large w-full"
            disabled={isSubmitting || !subject.trim() || !message.trim()}
          >
            <Send size={17} />
            <span>{isSubmitting ? 'กำลังส่ง...' : 'ส่งเรื่องให้ทีมงาน'}</span>
          </button>
        </form>
      </div>

      {/* Right: Tips & Local History */}
      <div className="feedback-side-col">
        <div className="pos-card-box mb-4">
          <h3 className="card-box-title">เขียนแบบไหนช่วยให้แก้ไวสุด</h3>
          <ul className="manual-clean-list text-sm">
            <li>บอกชื่อหน้าที่พบปัญหา เช่น หน้าขาย, กล้องสแกน, รายการสินค้า</li>
            <li>บอกอุปกรณ์ที่ใช้ เช่น iPhone Safari, Android Chrome, iPad, คอม</li>
            <li>ถ้ามีข้อความ error ขึ้นหน้าจอ คัดลอกมาวางในช่องรายละเอียดได้เลย</li>
          </ul>
        </div>

        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Clock size={17} className="text-primary" />
            <span>เรื่องที่คุณส่งจากเครื่องนี้ ({history.length})</span>
          </h3>
          {history.length === 0 ? (
            <p className="text-sm text-muted">ยังไม่มีรายการที่ส่งจากเครื่องนี้</p>
          ) : (
            <div className="feedback-history-list">
              {history.slice(0, 8).map((item) => (
                <div key={item.id} className="feedback-history-item">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <strong className="text-sm truncate">{item.subject}</strong>
                    <span className={`status-pill ${item.status === 'resolved' ? 'status-normal' : 'status-low'}`}>
                      {TICKET_STATUS_LABELS[item.status] || item.status}
                    </span>
                  </div>
                  <p className="text-xs text-muted truncate mb-1">{item.message}</p>
                  <div className="text-xs text-muted flex justify-between">
                    <span>{new Date(item.created_at).toLocaleString('th-TH')}</span>
                    <span>{item.syncedToCloud ? 'ส่งถึงทีมงานแล้ว' : 'รอส่งจากเครื่อง'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (!standalone) {
    return (
      <div className="page-shell">
        <div className="section-header">
          <div className="flex items-center gap-3">
            {onBack && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
                <ArrowLeft size={16} />
                <span>กลับ</span>
              </button>
            )}
            <div>
              <h2>แจ้งปัญหาและข้อเสนอแนะ</h2>
              <p className="section-subtitle">ช่วยกันบอกจุดที่ติดขัด หรืออยากให้เพิ่มอะไรในช่วงทดลองใช้ฟรี</p>
            </div>
          </div>
        </div>
        {innerContent}
      </div>
    );
  }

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
                <span className="landing-brand-name">แจ้งปัญหาและข้อเสนอแนะ</span>
                <span className="landing-brand-sub">พารวย POS — {BETA_BADGE_LABEL}</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="landing-container py-6">
        <div className="mb-5">
          <h1 className="text-2xl font-bold mb-1">เจอปัญหาตรงไหน บอกเราได้เลย</h1>
          <p className="text-muted text-sm">ทุกข้อความส่งตรงถึงผู้ดูแลระบบ เพื่อปรับปรุงพารวยให้ใช้งานง่ายขึ้นสำหรับร้านค้าจริง</p>
        </div>
        {innerContent}
      </main>
    </div>
  );
}
