import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';

export function AdminVerification() {
  const {getMfaStatus,enrollMfaTotp,verifyMfaTotp,signOut} = useAuth();
  const [factor,setFactor] = useState(null);
  const [code,setCode] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (factor) {
        const res = await verifyMfaTotp(factor.factorId,code);
        if (!res.success) setError(res.error);
      } else {
        const status = await getMfaStatus();
        if (!status.supported || status.error) throw new Error();
        const existing = status.factors.find(f=>f.status==='verified');
        if (existing) setFactor({factorId:existing.id});
        else {
          const res = await enrollMfaTotp('PARUAY '+Date.now());
          if (!res.success) throw new Error();
          setFactor({factorId:res.factorId,qrCode:res.qrCode});
        }
      }
    } catch { setError('ตรวจสอบไม่ได้ กรุณาลองใหม่ หรือติดต่อเจ้าของระบบ'); }
    finally { setBusy(false); }
  }
  return <main className="page-shell"><form className="auth-card" onSubmit={submit}>
    <h2>ยืนยันตัวตนผู้ดูแล</h2>
    <p>บัญชีผู้ดูแลต้องใช้รหัสจากแอปยืนยันตัวตนก่อนเข้าใช้งาน</p>
    {factor?.qrCode && <><p>สแกนด้วยแอป Authenticator และเก็บ QR นี้เป็นความลับ</p>
      <img width="180" height="180" src={factor.qrCode} alt="QR สำหรับตั้งค่าการยืนยันสองขั้นตอน" /></>}
    {factor && <label>รหัส 6 หลัก<input className="form-control" autoComplete="one-time-code"
      inputMode="numeric" maxLength={6} pattern="[0-9]{6}" required value={code}
      onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label>}
    {error && <p role="alert">{error}</p>}
    <button disabled={busy} className="btn btn-primary">{factor?'ยืนยันรหัส':'ดำเนินการต่อ'}</button>
    <button type="button" className="btn btn-secondary" onClick={()=>signOut()}>ออกจากระบบ</button>
  </form></main>;
}