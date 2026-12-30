import React,{useState} from 'react';
import {BETA_PRIVACY_SECTIONS,BETA_TERMS_SECTIONS,TERMS_EFFECTIVE_DATE_TH,CURRENT_TERMS_VERSION} from '../utils/legal';

export function LegalLinks(){
 return <p style={{lineHeight:2,fontSize:14}}><a href="/privacy" target="_blank" rel="noopener">ความเป็นส่วนตัวและสถิติ</a> · <a href="/terms" target="_blank" rel="noopener">เงื่อนไขและข้อตกลง Beta</a> · <a href="/feedback?rights=1">ขอใช้สิทธิหรือลบบัญชี</a></p>
}

export function MetricsChoice(){
 const [status,setStatus]=useState(()=>{try{return localStorage.getItem('visit-opt-v1')}catch{return null}});
 const blocked=navigator.doNotTrack==='1'||navigator.globalPrivacyControl;
 function save(value){
   try {
     localStorage.setItem('visit-opt-v1',value);
     if(value==='no')localStorage.removeItem('paruay-visit-day');
     setStatus(value);
   }catch{setStatus('error')}
 }
 return <section style={{padding:'16px 0'}}>
   <strong>นับการเปิดเว็บจากเบราว์เซอร์นี้</strong>
   <p>ใช้รหัสสุ่มรายวันเพื่อดูว่ามีคนลองใช้กี่ราย เก็บสถิติย้อนหลัง 30 วัน ปฏิเสธได้โดยใช้เว็บได้เหมือนเดิม</p>
   <p role="status">{blocked?'ปิดตามการตั้งค่าเบราว์เซอร์':status==='yes'?'อนุญาตแล้ว เริ่มนับเมื่อโหลดหน้าถัดไป':status==='error'?'เครื่องนี้บันทึกตัวเลือกไม่ได้':'ปิดอยู่'}</p>
   {!blocked && ['no','yes'].map(v=><button type="button" className="btn btn-secondary" style={{marginRight:8}} key={v} aria-pressed={status===v} onClick={()=>save(v)}>{v==='yes'?'อนุญาต':'ไม่อนุญาต'}</button>)}
 </section>
}

export function LegalPage(){
 const privacy=location.pathname==='/privacy';
 return <main style={{maxWidth:760,margin:'auto',padding:'28px 20px 90px',lineHeight:1.8,height:'100dvh',overflowY:'auto'}}>
 <a href="/">← พารวย POS</a>
 <h1>{privacy?'นโยบายความเป็นส่วนตัว':'เงื่อนไขการใช้บริการและข้อตกลง Beta'}</h1>
 <p>{CURRENT_TERMS_VERSION} · {TERMS_EFFECTIVE_DATE_TH}</p>
 <LegalLinks/>
 {privacy&&<MetricsChoice/>}
 {(privacy?BETA_PRIVACY_SECTIONS:BETA_TERMS_SECTIONS).map(s=><section key={s.title} style={{marginTop:24}}><h2 style={{fontSize:20}}>{s.title}</h2><p>{s.body}</p></section>)}
 <LegalLinks/></main>
}
