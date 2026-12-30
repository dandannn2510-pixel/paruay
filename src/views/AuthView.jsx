import { LegalLinks } from './LegalPage';
import React, { useState } from 'react';
import { ArrowLeft, Mail, Lock, User, AlertCircle, CheckCircle2, Store, ShieldCheck, KeyRound, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ALLOW_QA_ACCOUNTS } from '../utils/env';
import {
  CURRENT_TERMS_VERSION,
  CURRENT_PRIVACY_VERSION,
  TERMS_EFFECTIVE_DATE_TH,
  BETA_TERMS_SECTIONS,
  BETA_PRIVACY_SECTIONS,
} from '../utils/legal';

export function AuthView({ initialMode = 'login', onBack, onEnterDemo }) {
  const { signIn, signUp, signInWithGoogle, requestPasswordReset, seedQaAccounts } = useAuth();
  const [mode, setMode] = useState(initialMode); // 'login' | 'signup' | 'forgot'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [legalDialog, setLegalDialog] = useState(null); // 'terms' | 'privacy' | null
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  // QA Drawer state — ONLY populated via dynamic import when ALLOW_QA_ACCOUNTS is true (Dev/Staging)
  const [showQaDrawer, setShowQaDrawer] = useState(false);
  const [qaDirectory, setQaDirectory] = useState([]);
  const [qaPassHint, setQaPassHint] = useState('');

  const handleToggleQaDrawer = async () => {
    if (!ALLOW_QA_ACCOUNTS) return;
    if (!showQaDrawer && qaDirectory.length === 0) {
      const mod = await import('../data/qaAccounts');
      setQaDirectory(mod.QA_ACCOUNTS_DIRECTORY);
      setQaPassHint(mod.QA_TEST_PASSWORD);
    }
    setShowQaDrawer((v) => !v);
  };

  const handleLoadAndFillQa = async (qaEmail) => {
    if (!ALLOW_QA_ACCOUNTS) return;
    setError('');
    setLoading(true);
    try {
      const mod = await import('../data/qaAccounts');
      await seedQaAccounts();
      setMode('login');
      setEmail(qaEmail);
      setPassword(mod.QA_TEST_PASSWORD);
      setNotice(`เตรียมบัญชีทดสอบ ${qaEmail} แล้ว กด "เข้าสู่ระบบ" ได้เลย`);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'signup') {
        if (!termsAccepted) {
          setError('กรุณาติ๊กยอมรับข้อตกลงการทดลองใช้งานและนโยบายความเป็นส่วนตัวก่อนสมัคร');
          return;
        }
        const res = await signUp({
          email,
          password,
          fullName,
          termsAccepted: true,
          termsVersion: CURRENT_TERMS_VERSION,
          privacyVersion: CURRENT_PRIVACY_VERSION,
        });
        if (!res.success) setError(res.error);
        else if (res.verificationRequired) {
          setMode('login');
          setPassword('');
          setNotice('กรุณาตรวจกล่องจดหมายและจดหมายขยะ เปิดลิงก์ยืนยันก่อนเข้าใช้งาน ถ้าเคยสมัครแล้วให้เข้าสู่ระบบได้เลย');
        }
      } else if (mode === 'login') {
        const res = await signIn({ email, password });
        if (!res.success) setError(res.error);
      } else {
        const res = await requestPasswordReset(email);
        if (res.success) setNotice(res.message);
        else setError(res.error || 'ไม่สามารถส่งคำขอได้');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    if(!termsAccepted){ setError('กรุณาอ่านและยอมรับเงื่อนไขก่อนใช้ Google ซึ่งอาจสร้างบัญชีใหม่'); return; }
    const res = await signInWithGoogle();
    if (!res.success) setError(res.error);
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-card-top">
          {onBack && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
              <ArrowLeft size={16} />
              <span>กลับหน้าแรก</span>
            </button>
          )}
          <div className="auth-brand-row">
            <img src="/logo.png" alt="พารวย" className="auth-logo" />
            <div>
              <h1 className="auth-brand-title">พารวย</h1>
              <p className="auth-brand-sub">ระบบขายหน้าร้านและสต็อกสำหรับร้านค้าไทย</p>
            </div>
          </div>
        </div>

        <h2 className="auth-heading">
          {mode === 'signup'
            ? 'เปิดบัญชีใช้งานฟรี'
            : mode === 'forgot'
            ? 'ลืมรหัสผ่าน'
            : 'เข้าสู่ระบบร้านของคุณ'}
        </h2>
        <p className="auth-desc">
          {mode === 'signup'
            ? 'สมัครครั้งเดียว สร้างร้านและเริ่มขายสินค้าชิ้นแรกได้ในไม่กี่นาที'
            : mode === 'forgot'
            ? 'กรอกอีเมลที่ใช้สมัครเพื่อรับขั้นตอนตั้งรหัสผ่านใหม่'
            : 'กรอกอีเมลและรหัสผ่านเพื่อเข้าจัดการร้านของคุณ'}
        </p>

        {error && (
          <div className="inline-alert inline-alert-danger mb-3" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="inline-alert inline-alert-success mb-3" role="status">
            <CheckCircle2 size={18} />
            <span>{notice}</span>
          </div>
        )}

        <LegalLinks/>
        {mode!=='forgot' && <p className="text-sm">รุ่นทดลองฟรี · ใช้ข้อมูลสมมติ อย่าใช้เป็นบัญชีหลัก บิลอาจซิงก์ไม่ครบ ตรวจเงินจริงและสำรองทุกวัน สิทธิ์พนักงานมีผลเฉพาะเครื่อง</p>}
        <form onSubmit={handleSubmit} className="auth-form">
          {mode === 'signup' && (
            <div className="form-group">
              <label className="form-label" htmlFor="auth-name">ชื่อ-นามสกุล หรือชื่อเรียก</label>
              <div className="search-input-wrapper">
                <User size={18} className="input-icon" />
                <input
                  id="auth-name"
                  type="text"
                  className="form-control"
                  placeholder="เช่น สมชาย ร้านชำสุขใจ"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="auth-email">อีเมล</label>
            <div className="search-input-wrapper">
              <Mail size={18} className="input-icon" />
              <input
                id="auth-email"
                type="email"
                className="form-control"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div className="form-group">
              <div className="flex items-center justify-between mb-1">
                <label className="form-label mb-0" htmlFor="auth-password">รหัสผ่าน</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    className="text-link-btn"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setMode('forgot');
                    }}
                  >
                    ลืมรหัสผ่าน?
                  </button>
                )}
              </div>
              <div className="search-input-wrapper">
                <Lock size={18} className="input-icon" />
                <input
                  id="auth-password"
                  type="password"
                  className="form-control"
                  placeholder="อย่างน้อย 8 ตัวอักษร"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </div>
            </div>
          )}

          {mode !== 'forgot' && (
            <label className="flex items-start gap-2 text-xs text-muted mb-2 cursor-pointer" style={{ lineHeight: 1.5 }}>
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                required={mode==='signup'}
                style={{ marginTop: 3 }}
              />
              <span>
                {mode==='login'?'สำหรับ Google เท่านั้น · ':''}ยอมรับ{' '}
                <button type="button" className="text-link-btn" onClick={() => setLegalDialog('terms')}>
                  ข้อตกลงการทดลองใช้งาน
                </button>{' '}
                และรับทราบ{' '}
                <button type="button" className="text-link-btn" onClick={() => setLegalDialog('privacy')}>
                  นโยบายความเป็นส่วนตัว
                </button>{' '}
                (รุ่น {CURRENT_TERMS_VERSION})
              </span>
            </label>
          )}

          <button type="submit" className="btn btn-primary btn-large w-full" disabled={loading}>
            {loading
              ? 'กำลังดำเนินการ...'
              : mode === 'signup'
              ? 'สมัครและตั้งค่าร้าน'
              : mode === 'forgot'
              ? 'ส่งคำขอตั้งรหัสผ่านใหม่'
              : 'เข้าสู่ระบบ'}
          </button>
        </form>

        {mode !== 'forgot' && (
          <>
            <div className="auth-divider"><span>หรือ</span></div>
            <button type="button" className="btn btn-secondary w-full" onClick={handleGoogle}>
              <span>เข้าสู่ระบบด้วย Google</span>
            </button>
          </>
        )}

        <div className="auth-footer-links">
          {mode === 'login' ? (
            <p>
              ยังไม่มีบัญชี?{' '}
              <button
                type="button"
                className="text-link-btn font-bold"
                onClick={() => {
                  setError('');
                  setMode('signup');
                }}
              >
                สร้างร้านฟรี
              </button>
            </p>
          ) : (
            <p>
              มีบัญชีอยู่แล้ว?{' '}
              <button
                type="button"
                className="text-link-btn font-bold"
                onClick={() => {
                  setError('');
                  setMode('login');
                }}
              >
                เข้าสู่ระบบ
              </button>
            </p>
          )}
          {onEnterDemo && (
            <button type="button" className="btn btn-ghost btn-sm mt-2 w-full" onClick={onEnterDemo}>
              <Store size={16} />
              <span>ลองใช้ร้านตัวอย่างก่อน (ไม่ต้องสมัคร)</span>
            </button>
          )}

          {/* STRICTLY DEV/STAGING ONLY: Tree-shaken completely out of Production bundles! */}
          {ALLOW_QA_ACCOUNTS && (
            <div className="mt-3 pt-3 border-t text-left">
              <button
                type="button"
                className="btn btn-secondary btn-xs w-full"
                onClick={handleToggleQaDrawer}
              >
                <KeyRound size={14} />
                <span>{showQaDrawer ? 'ซ่อนบัญชีทดสอบ (Dev/Staging)' : 'เปิดชุดบัญชีทดสอบ (Dev/Staging เท่านั้น)'}</span>
              </button>

              {showQaDrawer && qaDirectory.length > 0 && (
                <div className="mt-2 p-2.5 rounded-lg border bg-gray-50 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span className="flex items-center gap-1 font-bold text-gray-800">
                      <ShieldCheck size={14} className="text-primary" /> รหัสผ่านทดสอบ:
                    </span>
                    <code className="font-mono font-bold text-primary">{qaPassHint}</code>
                  </div>
                  {qaDirectory.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      className="btn btn-secondary btn-xs w-full"
                      style={{ justifyContent: 'space-between', height: 'auto', padding: '0.45rem 0.65rem' }}
                      onClick={() => handleLoadAndFillQa(acc.email)}
                    >
                      <div className="text-left min-w-0">
                        <span className="block font-bold text-xs text-gray-800">{acc.roleLabel}</span>
                        <span className="block font-mono text-xs text-muted">{acc.email}</span>
                      </div>
                      <span className="text-xs text-primary font-bold shrink-0">เลือก</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {legalDialog && (
        <div className="modal-overlay" onClick={() => setLegalDialog(null)}>
          <div className="modal-content legal-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
            <div className="modal-header">
              <h3 className="modal-title">
                {legalDialog === 'terms' ? 'ข้อตกลงการทดลองใช้งาน (Public Beta)' : 'นโยบายความเป็นส่วนตัว'}
              </h3>
              <button type="button" className="icon-btn" onClick={() => setLegalDialog(null)} aria-label="ปิด">
                <X size={20} />
              </button>
            </div>
            <div className="legal-modal-body" style={{ padding: '1rem 1.25rem', maxHeight: '65vh', overflowY: 'auto' }}>
              <p className="text-xs text-muted mb-3">
                เวอร์ชัน {legalDialog === 'terms' ? CURRENT_TERMS_VERSION : CURRENT_PRIVACY_VERSION} · มีผลตั้งแต่ {TERMS_EFFECTIVE_DATE_TH}
              </p>
              {(legalDialog === 'terms' ? BETA_TERMS_SECTIONS : BETA_PRIVACY_SECTIONS).map((sec) => (
                <div key={sec.title} className="mb-3">
                  <h4 className="font-bold text-sm mb-1">{sec.title}</h4>
                  <p className="text-sm text-muted" style={{ lineHeight: 1.55 }}>{sec.body}</p>
                </div>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-primary" onClick={() => setLegalDialog(null)}>
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
