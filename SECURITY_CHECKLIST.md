# PARUAY POS — Security Audit, OWASP Hardening & Credential Rotation Checklist

> **นโยบายความปลอดภัยเอกสาร:** เอกสารนี้ **ไม่เปิดเผยค่าลับ (API Key / Token / Password จริง)** ใดๆ ทั้งสิ้น และรายงานผลตรวจสอบ Git History ตามความจริงเพื่อให้เจ้าของระบบดำเนินการหมุนกุญแจอย่างครบถ้วน

---

## 1. ผลการปรับปรุงความปลอดภัยในรอบที่ 2 (OWASP Aligned)

| ประเด็นความปลอดภัย | สถานะก่อนแก้ไข (รอบ 1) | การแก้ไขในรอบ 2 | สถานะตรวจสอบ |
|---|---|---|---|
| **QA Test Accounts & Passwords ใน Production** | `qaAccounts.js` และรหัสผ่านทดสอบถูกรวมเข้าไปใน Production Build (`dist/`) | แยกสภาพแวดล้อมใน `src/utils/env.js` + เพิ่ม Vite Build Plugin (`stripQaAccountsInProduction` ใน `vite.config.js`) แทนที่ด้วยโมดูลว่างตอน `vite build` | **PASS** — ตรวจ `dist/` แล้วพบ **0 ไฟล์ `qaAccounts`** และ **0 สตริงรหัสทดสอบ** |
| **Password / PIN Hashing** | ใช้ `SHA-256` ธรรมดา 1 รอบพร้อม salt คงที่ | เปลี่ยนเป็น **PBKDF2-HMAC-SHA256 (120,000 iterations + Random 16-byte salt ต่อรายการ + Constant-time comparison)** ใน `src/utils/crypto.js` และใช้ Supabase Auth (bcrypt) เป็นตัวหลักเมื่อเชื่อมต่อ Cloud | **PASS** — ยืนยันด้วย `TC-21` (รหัสเดียวกัน 2 ครั้งได้ salt/hash ต่างกัน) |
| **Shared Default PIN `1234` บนร้านจริง** | ร้านจริงใหม่มีโอกาสใช้ PIN `1234` เป็นค่าเริ่มต้น | ลบ PIN `1234` ออกจากร้านจริงทั้งหมด (ใช้เฉพาะร้านตัวอย่าง Demo เท่านั้น) และแสดงคำเตือนใน `SettingsView.jsx` ให้เจ้าของร้านตั้ง PIN 4–6 หลักเอง | **PASS** — ยืนยันบน Chrome จริงในร้านใหม่ |
| **Auto-Grant Platform Admin** | บัญชีแรกที่สมัครได้สิทธิ์ `isPlatformAdmin = true` อัตโนมัติ | ปิดการแจก `isPlatformAdmin` จากหน้าสมัครสาธารณะโดยสมบูรณ์ (ต้องกำหนดจากฝั่ง Database/Platform Admin เท่านั้น) | **PASS** |
| **Login Brute-Force Protection** | ไม่มีการจำกัดจำนวนครั้งที่กรอกรหัสผิด | เพิ่ม Client-side Rate Limiting ล็อก 60 วินาทีเมื่อกรอกผิดครบ 5 ครั้ง (`AuthContext.jsx`) + แนะนำเปิด Rate Limit ฝั่ง Supabase Auth เพิ่มเติม | **PASS** |
| **Multi-Tenant Data Isolation** | พบ Race Condition ตอนสลับจาก Demo ไปร้านจริงใน `StoreContext.jsx` | แก้ด้วย `<StoreProviderInner key={boundaryKey}>` + `hydratedStoreId` guard ใน `StoreContext.jsx` | **PASS** — ยืนยันบน Chrome จริงหลัง Reload (`F5`) |
| **Secret Tracking in `.env`** | `.env` และ `.env.production` เคยถูก track ใน git | รัน `git rm --cached` และใส่ `.env*` ใน `.gitignore` (ยังคงไฟล์ไว้เฉพาะในเครื่อง) | **PASS (ปัจจุบัน)** — แต่ยังต้องหมุนกุญแจเดิมจาก Git History ด้านล่าง |

---

## 2. ผลการตรวจสอบ Git History (Secret Leak Audit)

จากการตรวจสอบประวัติ commit เดิม (`git log`) พบจุดที่เคยมีข้อมูลอ่อนไหวติดเข้าไปในประวัติ Git เก่า:

1. **Commit `9654397`** — เคยฝังรหัส Google Gemini API Key (รูปแบบ Base64) ไว้ใน `src/utils/aiVisionScanner.js` *(ปัจจุบันลบรหัสออกจากโค้ดเรียบร้อยแล้ว และเปลี่ยนเป็นช่องให้ผู้ใช้กรอกเองเป็นทางเลือกเท่านั้น)*
2. **Commit `248f9cb`** — เคย commit ไฟล์ `.env` และ `.env.production` ซึ่งมี `VITE_SUPABASE_URL` และ `VITE_SUPABASE_ANON_KEY` *(ปัจจุบัน untrack ออกจาก git index แล้ว)*

---

## 3. Credential Rotation Checklist (สิ่งที่เจ้าของระบบต้องทำทันที)

> ⚠️ **คำเตือน:** แม้จะลบไฟล์ออกจาก commit ล่าสุดแล้ว แต่ประวัติ Git เก่ายังคงอ่านย้อนหลังได้บน Public Repository ดังนั้น **ต้องหมุน (Revoke & Rotate) กุญแจเดิมทุกตัวทันที**

- [ ] **1. Revoke Google Gemini API Key เดิม** ใน Google AI Studio / Google Cloud Console (คีย์ที่เคยอยู่ใน commit `9654397`) และจำกัด HTTP Referrer / Quota สำหรับคีย์ใหม่ (หากใช้งาน)
- [ ] **2. ปิดหรือหมุนกุญแจโปรเจกต์ Supabase เดิม** (โปรเจกต์ที่เคยอยู่ใน commit `248f9cb` ซึ่งปัจจุบัน DNS ไม่ตอบแล้ว) และสร้างโปรเจกต์ Supabase ใหม่แยก **Staging** และ **Production**
- [ ] **3. ตรวจสอบ Vercel Environment Variables** ให้ตั้งค่าเฉพาะใน Dashboard ของ Vercel เท่านั้น และไม่นำ Service Role Key มาใส่ในตัวแปร `VITE_*` เด็ดขาด (ตัวแปร `VITE_*` ถูกส่งไปที่ Browser เสมอ)
- [ ] **4. เปิดใช้งาน RLS (Row Level Security)** ทุกตารางหลังรัน `migrations/001_multi_tenant_saas.sql` และทดสอบว่าผู้ใช้ Store A ไม่สามารถ query ข้อมูล Store B ผ่าน REST API ได้
- [ ] **5. (ทางเลือกสำหรับ Git History)** หากต้องการล้างประวัติไฟล์ `.env` ออกจาก commit เก่าทั้งหมด ให้ใช้ `git filter-repo` แล้ว force-push (แต่ **ต้อง Revoke กุญแจเดิมก่อนเสมอ** เพราะการลบประวัติ Git ไม่สามารถยกเลิกคีย์ที่ถูกเก็บไปแล้วได้)
- [ ] **6. ตั้งค่า Security Headers บน Vercel (`vercel.json`)** และเปิด Email Verification + Auth Rate Limits บน Supabase Dashboard ก่อนเปิดรับผู้ใช้สาธารณะ
