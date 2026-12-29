# BETA_READINESS.md — รายงานความพร้อมเปิด Public Beta (PARUAY POS)

> **วันที่ประเมิน:** 29 ธันวาคม 2569  
> **เวอร์ชัน:** Public Beta 2.0 (`beta-2026-12-v1`)  
> **สถานะโดยรวม:** **พร้อมเปิด Public Beta แบบจำกัดกลุ่ม (Soft Launch 10–30 ร้าน)** ภายใต้เงื่อนไขการตั้งค่าตามเช็กลิสต์ด้านล่าง

---

## 1. ตารางประเมินองค์ประกอบสำหรับ Public Beta

| รายการ | สถานะ | หมายเหตุ |
|---|---|---|
| ป้าย Beta เรียบง่าย | **PASS** | แสดง `รุ่นทดลองฟรี` / `เวอร์ชันทดลองใช้ฟรี` บนหน้าแรก, คู่มือ, แจ้งปัญหา และตั้งค่า |
| หน้าข้อตกลงการทดลองใช้งาน + นโยบายความเป็นส่วนตัวตามจริง | **PASS** | `src/utils/legal.js` + แสดงป๊อปอัปให้อ่านในหน้าสมัครสมาชิก (`AuthView.jsx`) ระบุชัดเจนว่าร้านรับเงินตรง ไม่มีการตรวจโอนธนาคารอัตโนมัติ |
| บันทึกเวอร์ชันเงื่อนไขที่ผู้ใช้ยอมรับ | **PASS** | บังคับติ๊กยอมรับก่อนสมัคร และบันทึก `termsVersion`, `privacyVersion`, `termsAcceptedAt` ทั้งในโปรไฟล์และ Supabase `user_metadata` |
| ระบบแจ้งปัญหาและข้อเสนอแนะ | **PASS** | ปุ่มลอย "แจ้งปัญหา" + `FeedbackView.jsx` + `support_tickets` ที่จำกัดสิทธิ์อ่านเฉพาะ Admin (`admin_beta_inbox`) |
| ระบบสำรองและกู้คืนข้อมูล (JSON) | **PASS** | ส่งออกและนำเข้าคืนได้ใน `SettingsView.jsx` (ไม่ส่งออก PIN Hash) |
| ส่งออก Excel (`.xls`) และ CSV | **PASS** | เพิ่ม `src/utils/exportUtils.js` รองรับ CSV สินค้า, CSV ยอดขาย และ Excel SpreadsheetML 3 ชีต (`สินค้า`, `รายการขาย`, `ค่าใช้จ่าย`) พร้อมป้องกัน Formula Injection |
| แจ้งเตือนเมื่อมีรายการขายรอซิงก์ / บันทึกไม่สำเร็จ | **PASS** | เพิ่มแถบแจ้งเตือน `role="alert"` ใน `App.jsx` เมื่อ `pendingSyncCount > 0` หรือมี `lastSyncError` พร้อมปุ่ม `ซิงก์ตอนนี้` |
| ป้องกันบิลซ้ำและการตัดสต็อกซ้ำ | **PASS** | ใช้ `idempotencyKey` ทั้งฝั่ง Client (`posEngine.js`) และ `pg_advisory_xact_lock` ใน PostgreSQL (`record_sale_beta`) |
| ร้านค้ารับเงินโดยตรง & ไม่ยืนยันโอนอัตโนมัติ | **PASS** | `PaymentModal.jsx` ระบุชัดเจนว่า "ตรวจชื่อผู้รับและยอดเงินเข้าบัญชีร้านก่อนกดยืนยัน พารวยไม่ได้ตรวจยอดกับธนาคาร" |
| คู่มือการใช้งานภาษาไทยพร้อมภาพและ PDF | **PASS** | `USER_MANUAL_TH.md` + `HelpCenterView.jsx` + `/manual/paruay.pdf` |
| แอดมินคอนโซล + Live Signal | **PASS** | `SuperAdminView.jsx` แยกออกจาก Store Owner, ใช้ RPC ตรวจสิทธิ์ทุกคำขอ, มีสถานะ 2FA และปุ่มเพิกถอน Session ทุกเครื่อง |
| Shared Gemini Label Proxy (`/api/ai-analyze`) | **PASS** | ตั้งค่าบน Vercel แล้ว (`configured: true`), จำกัด 5/นาที, 30/วัน/บัญชี, 300/วันรวม และต้องยืนยันอีเมล + เป็นสมาชิกร้าน |

---

## 2. ผลลัพธ์การทดสอบอัตโนมัติ (Automated Test Evidence)

| ชุดทดสอบ | คำสั่ง | ผลลัพธ์ |
|---|---|---|
| Unit Tests (Core POS, Money, RBAC, Crypto, Exports, Secret Scan) | `node --test tests/paruay_core.test.mjs tests/feedback.test.mjs tests/label_reader.test.mjs` | **PASS (35/35)** |
| PostgreSQL Integration Smoke Test (RLS, Multi-Tenant, Checkout, Refund, AI Quota, Live Signals) | `node tests/admin_db_smoke.mjs` | **PASS (7/7 suites)** |
| Linter (`oxlint src/`) | `npm run lint` | **PASS (0 errors)** |
| Production Build (`vite build`) | `npm run build` | **PASS** |
| Production Bundle Security Scan (`dist/assets/*.js`) | PowerShell pattern scan | **PASS (0 QA accounts, 0 secrets)** |
| Live Supabase Anon Probe | Node script vs `paruay-prod` | **PASS (ทุกตาราง/RPC ส่วนตัวคืน `42501`)** |
| Live `/api/ai-analyze` Probe | `GET` + unauth `POST` | **PASS (`200 configured:true`, `401 SIGN_IN`)** |

### รายการที่ครอบคลุมใน Test Suite
- **PASS:** แยกสิทธิ์ Platform Admin และ Store Owner (`TC-19` + `admin_db_smoke.mjs`)
- **PASS:** แยกข้อมูลระหว่างร้าน (`TC-02 & TC-03` + `admin_db_smoke.mjs` Tenant isolation)
- **PASS:** บัญชี QA ถูกตัดออกจาก Production Build (`TC-24` + `dist/` scan)
- **PASS:** การขายสินค้า ชั่งน้ำหนัก แปลงแพ็ก-ปลีก คืนสินค้า และคำนวณกำไร (`TC-01, TC-07, TC-08, TC-09, TC-10, TC-11, TC-13`)
- **PASS:** คิวออฟไลน์และการป้องกันบิลซ้ำด้วย Idempotency Key (`TC-15, TC-16, TC-17`)
- **PASS:** Formula-Injection Neutralization สำหรับไฟล์ Excel/CSV และตรวจสอบเวอร์ชันเงื่อนไข (`TC-25`)
- **PASS:** ไม่พบ Secret API Key หรือ `service_role` ใน `src/` และ `api/` (`TC-26`)
- **NOT TESTED:** Browser E2E เต็มรูปแบบ 2 เครื่องพร้อมกัน (iPhone + iPad) หลังรอบแก้ไขล่าสุด
- **NOT TESTED:** การเปิดใช้และทดสอบ 2FA (TOTP) จริงบน Supabase Auth ของบัญชีแอดมิน
- **NOT TESTED:** การส่งออกและกู้คืนข้อมูลร้านขนาดใหญ่ (> 1,000 สินค้า) บน Safari iOS รุ่นเก่า

---

## 3. สิ่งที่เจ้าของระบบต้องตรวจ/ทำก่อนเปิดแชร์ลิงก์ให้ร้านภายนอก

1. **เปิดใช้ 2FA (TOTP) ให้บัญชีผู้ดูแลระบบ** ที่หน้า **ตั้งค่าร้าน → บัญชีผู้ใช้ → เปิดใช้ 2FA ด้วยแอป Authenticator**
2. **ตรวจรายชื่อบัญชี Platform Admin ใน Supabase SQL Editor** ให้เหลือเฉพาะบัญชีของคุณที่ยืนยันอีเมลแล้ว
3. **ตรวจความสะอาดของคีย์ Gemini** — หากคีย์ที่ตั้งบน Vercel เคยเป็นตัวเดียวกับช่วง commit `7cdf3c9` ให้สร้างใหม่และ Revoke คีย์เก่า
4. **ตรวจหน้า Supabase Billing / Usage** เพราะขึ้นแจ้งเตือน `Grace period is over`
5. **ทดสอบซื้อขายจริง 1 รอบด้วยร้านทดสอบของคุณเอง** (สมัคร → ยอมรับข้อตกลง → สร้างร้าน → ขายเงินสด/ชั่งน้ำหนัก/ส่งออก Excel/JSON → ทดสอบแจ้งปัญหา → ดูในศูนย์แอดมิน)

---

## 4. คำตัดสินสุดท้าย

**พร้อมเปิดให้บุคคลทั่วไปทดลองขายจริงแบบ Public Beta (Soft Launch 10–30 ร้านแรก)**  
*(แนะนำให้ปิดรับการชำระเงินค่าสมัครใช้งานจริงไว้ก่อน และเก็บข้อเสนอแนะจริงจากร้านทดลองผ่านปุ่ม "แจ้งปัญหา" เพื่อแก้ไขและปรับโครงสร้างการเพิ่มพนักงานข้ามเครื่อง + สำรองข้อมูลอัตโนมัติ ก่อนเปิดขยายเชิงพาณิชย์)*
