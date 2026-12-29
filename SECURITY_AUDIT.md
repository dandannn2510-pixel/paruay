# SECURITY_AUDIT.md — PARUAY POS (พารวย)

> **วันที่ตรวจสอบ:** 29 ธันวาคม 2569  
> **ขอบเขต:** Source Code, Build Bundle (`dist/`), Migrations `001–008`, Git History, Live Anon Probe (`paruay-prod`), และ In-Memory PostgreSQL Smoke Test (`tests/admin_db_smoke.mjs`)  
> **นโยบายความลับ:** รายงานนี้ไม่เปิดเผยรหัสผ่าน, API Key, Token หรือ Secret ใดๆ

> **ข้อจำกัดที่ต้องระบุตรงๆ:** การทดสอบผ่านและ Build ผ่าน **ไม่ได้แปลว่าปลอดภัย 100%** รายการที่ขึ้น `NOT TESTED` หรือ `BLOCKED` ต้องให้เจ้าของระบบตรวจสอบเพิ่มใน Dashboard/สภาพแวดล้อมจริงก่อนเปิดรับผู้ใช้จำนวนมาก

---

## สรุปสถานะรวมรายหัวข้อ

| หัวข้อ | สถานะ | สรุปหลักฐาน |
|---|---|---|
| 1. Super Admin Authorization (Backend/DB) | **PASS** | `is_platform_admin()` ตรวจจาก `public.profiles` + `auth.users.email_confirmed_at IS NOT NULL` ฝั่ง PostgreSQL ทุก RPC (`admin_beta_overview`, `admin_beta_inbox`, `admin_save_ticket`, `beta_ai_usage_today`) |
| 1.1 จำนวนบัญชี Super Admin บน Live DB | **NOT TESTED** | ไม่สามารถ Query `public.profiles` ด้วย Anon Key ได้ (ถูกบล็อกด้วย `42501` ตามหลัก Least Privilege) เจ้าของระบบต้องตรวจใน Supabase SQL Editor เอง |
| 1.2 Hardcoded Admin / Default Shared PIN | **PASS** | ไม่มี Hardcode Admin Email ใน `src/` และร้านจริงไม่ตั้ง PIN `1234` อัตโนมัติ (ใช้ `1234` เฉพาะโหมดร้านตัวอย่าง `isDemoMode` เท่านั้น) |
| 1.3 Client Role/LocalStorage Trust | **PASS** | `AuthContext.jsx` ตั้ง `isPlatformAdmin` เฉพาะผลจาก `supabase.rpc('is_platform_admin')` หลังยืนยันอีเมล และ Deny by Default หาก RPC ไม่ตอบหรือเป็นบัญชี Local |
| 2. แยกบัญชี QA ออกจาก Production | **PASS** | `vite.config.js` แทนที่ `qaAccounts.js` ด้วยโมดูลว่างตอน `vite build` (`production`) — สแกน `dist/assets/*.js` พบ `0` รายการของ `owner.a@paruay.test`, `Paruay@2026`, `store_qa_a` |
| 2.1 ยกเลิก Session ทดสอบเดิมบนคลาวด์ | **NOT TESTED** | ต้องตรวจสอบและสั่งเพิกถอน Session ด้วยบัญชีเจ้าของโปรเจกต์ใน Supabase Auth Dashboard |
| 3. ระบบ 2FA (TOTP) และเพิกถอน Session ทุกเครื่อง | **PASS (โค้ดพร้อม)** / **NOT TESTED (Live)** | เพิ่ม `enrollMfaTotp`, `verifyMfaTotp`, `unenrollMfaFactor`, `getMfaStatus` และ `signOutAllDevices({ scope: 'global' })` ด้วย Supabase Auth แล้ว ยังไม่ได้ทดสอบ Enroll จริงด้วย Authenticator App |
| 3.1 การเข้ารหัสรหัสผ่านและ PIN | **PASS** | บัญชีหลักใช้ Supabase Auth; รหัส/PIN ในเครื่องใช้ OWASP PBKDF2-HMAC-SHA256 (`120,000` รอบ + Random 16-byte salt) ไม่ใช้ SHA-256 ตรงสำหรับข้อมูลใหม่ |
| 3.2 การยืนยันซ้ำก่อนดำเนินการสำคัญ (Admin) | **PASS** | เพิ่ม `window.confirm` ก่อนปิด/แก้เสร็จ ticket ระดับ `high` (`ทำงานต่อไม่ได้`) และก่อนเพิกถอน Session ทุกอุปกรณ์ |
| 4. Cloud Database จริง & Multi-Tenant RLS | **PASS** | Supabase PostgreSQL จริง (`paruay-prod`) และ `migrations/001–008` ทดสอบผ่านด้วย PGlite + Live Anon Probe ยืนยันทุกตารางส่วนตัวคืน `42501 permission denied` |
| 4.1 Supabase Storage Permissions | **NOT TESTED** | ปัจจุบันแอปไม่ได้อัปโหลดไฟล์ขึ้น Supabase Storage Bucket โดยตรง (เก็บภาพบีบอัด/URL เฉพาะที่อนุญาต) หากเปิดใช้ Storage ในอนาคตต้องตั้ง RLS Bucket เพิ่ม |
| 4.2 โควต้า Supabase Free Tier | **BLOCKED (ต้องเฝ้าระวัง)** | จากภาพหน้าจอ Supabase ของเจ้าของระบบมีแบนเนอร์ **`Grace period is over`** — หากใช้เกินโควต้าฟรี ระบบอาจหยุดรับคำขอชั่วคราว |
| 5. Environment Variables & Git History | **PASS (ไม่มี Secret Key)** / **WARNING (เคยมี `.env`)** | `.env` และ `.env.production` เคยถูก Commit ที่ `248f9cbfe1af8772a4c4dfa8d75661720b4bfc50` และถูกลบออกที่ `8de3b96` — ตรวจชื่อคีย์พบเฉพาะ `VITE_SUPABASE_URL` และ `VITE_SUPABASE_ANON_KEY` (Public Client Identifiers เท่านั้น) ไม่พบ `service_role`, `sb_secret_` หรือ Private Key |
| 5.1 Live Secret Scan (`src/`, `api/`, `dist/`) | **PASS** | สแกน `src/` และ `api/` ไม่พบ `AIzaSy...`, `sb_secret_...` หรือ `service_role` (ใน `dist/assets/supabase-*.js` พบเพียง String Guard `.startsWith('sb_secret_')` ของ `@supabase/supabase-js` SDK เอง ไม่ใช่คีย์จริง) |
| 5.2 Shared Gemini Proxy (`/api/ai-analyze`) | **PASS** | Live `GET` คืน `configured: true`, `rateLimitPerMin: 5`, `dailyLimitPerUser: 30`, `dailyLimitGlobal: 300`; Live `POST` ไม่แนบ Token คืน `401 SIGN_IN` และต้องผ่าน `beta_claim_ai_scan` ก่อนเรียกโมเดล |

---

## รายละเอียดการตรวจสอบเชิงลึก

### 1. Super Admin
- **สิทธิ์ถูกเก็บที่ใด:** คอลัมน์ `public.profiles.is_platform_admin` (ค่าเริ่มต้น `FALSE`)
- **การป้องกัน Self-Escalation:** Migration `005_beta_admin.sql` สั่ง `REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.profiles` แล้ว `GRANT` เฉพาะ `(id, email, full_name, phone, updated_at)` จึงแก้ไข `is_platform_admin` จาก Client ไม่ได้เด็ดขาด
- **การแก้ไขเพิ่มเติมรอบนี้:** ปรับ `ensureCloudProfile()` ใน `src/services/cloudStore.js` ให้เรียก `supabase.rpc('is_platform_admin')` เพื่อยืนยันสิทธิ์จริงฝั่งเซิร์ฟเวอร์ (ต้องมี `email_confirmed_at IS NOT NULL`) แทนการอ่านคอลัมน์ตรงๆ
- **สิ่งที่เจ้าของระบบต้องรันตรวจเองใน Supabase SQL Editor:**
  ```sql
  SELECT p.id, p.email, p.is_platform_admin, u.email_confirmed_at
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  WHERE p.is_platform_admin = TRUE;
  ```
  ตรวจให้แน่ใจว่ามีเฉพาะบัญชีของคุณเองเท่านั้นและ `email_confirmed_at` ไม่เป็นค่าว่าง

### 2. การแยกบัญชี QA และ Demo
- **ไฟล์ที่ตรวจ:** `src/data/qaAccounts.js`, `src/utils/env.js`, `vite.config.js`, `src/context/AuthContext.jsx`, `src/views/AuthView.jsx`
- **กลไกป้องกัน Production:**
  - `ALLOW_QA_ACCOUNTS` เป็น `false` ใน `vite build`
  - Plugin `stripQaAccountsInProduction` ใน `vite.config.js` แทนที่โมดูล `qaAccounts.js` ด้วยค่าว่าง (`QA_ACCOUNTS = []`) ทำให้ไม่หลุดเข้า Production Bundle (`dist/assets/_paruay-empty-qa-accounts-*.js` = `0.11 kB`)
  - **แก้ไขเพิ่มเติมรอบนี้:** ปิดการตกไปตรวจรหัสผ่าน Local-Only ใน `AuthContext.jsx` `signIn()` เมื่อเชื่อมต่อ Supabase Cloud แล้วในโหมด Production เพื่อไม่ให้บัญชีทดสอบในเครื่องปะปนกับระบบล็อกอินคลาวด์
- **Demo Mode (`store_demo`):** แยกคีย์ใน `localStorage`/IndexedDB และไม่เขียนลงฐานข้อมูลคลาวด์จริง

### 3. การตรวจสอบ Database & Live Anon Probe (`paruay-prod`)
ผลการยิงทดสอบจริงแบบอ่านอย่างเดียว (Non-destructive) ด้วย Anon/Publishable Key:
- `system_health` → `OK` (1 row, ใช้สำหรับ `/api/keepalive`)
- `global_products` → `OK` (0 rows, public read-only catalog)
- `public_store_by_slug` RPC → `OK` (0 rows, เปิดเผยเฉพาะฟิลด์หน้าร้านสาธารณะ ไม่เปิดเผยต้นทุน/PIN)
- **ตาราง/RPC ส่วนตัวทั้งหมดถูกบล็อกด้วย `42501 permission denied`:**
  - `profiles`, `stores`, `store_products`, `sales`, `customers`, `support_tickets`, `admin_live_signal`, `beta_ai_counters`, `audit_logs`, `purchase_orders`, `sync_operations`
  - `admin_get_overview`, `admin_beta_overview`, `admin_beta_inbox`, `is_platform_admin`, `beta_ai_usage_today`, `beta_claim_ai_scan`, `record_sale_beta`

### 4. การตรวจสอบ Git History และความเสี่ยง Secret
- **พบในประวัติ Git:**
  - `.env` และ `.env.production` เคยถูก Commit ใน `248f9cbfe1af8772a4c4dfa8d75661720b4bfc50` และลบออกแล้วใน `8de3b96` — ตรวจสอบเฉพาะชื่อตัวแปรพบ `VITE_SUPABASE_URL` และ `VITE_SUPABASE_ANON_KEY` (Public Client Key เท่านั้น)
  - Commit เก่า `7cdf3c9` (ก่อนถูกลบในรอบถัดๆ มา) มี pattern `AIzaSy` ในไฟล์ `AiKeyConfigModal.jsx` และ `SettingsView.jsx` — **ควรตรวจสอบใน Google AI Studio / Google Cloud Console ว่าเคยมีคีย์จริงหลุดใน commit `7cdf3c9` หรือไม่ หากเคยเป็นคีย์จริงให้กด Revoke/Rotate ทันที** (การลบออกจาก commit ล่าสุดไม่ทำให้คีย์เก่าในประวัติ Git ปลอดภัย)
- **ข้อแนะนำการหมุนคีย์ (หากจำเป็น):**
  1. หากคีย์ Gemini ปัจจุบันบน Vercel ถูกสร้างใหม่แล้วและไม่เคยอยู่ใน Git → ปลอดภัย
  2. หากเคยใช้คีย์เดียวกับช่วง commit `7cdf3c9` → สร้างคีย์ใหม่ใน Google AI Studio, อัปเดต `GEMINI_API_KEY` บน Vercel, Redeploy และ **Revoke คีย์เก่า**

### 5. ความเสี่ยงคงเหลือที่ต้องติดตามก่อนขยายผู้ใช้
1. **การเพิ่มพนักงาน (Staff Management):** ข้อความใน `SettingsView.jsx` ระบุชัดเจนว่ารายชื่อที่เพิ่มตอนนี้ยังเก็บเฉพาะในเครื่อง ยังไม่เป็นระบบส่งคำเชิญข้ามเครื่องผ่าน Supabase Auth
2. **การลบบัญชีคลาวด์ (Account Deletion):** ต้องให้ทีมดูแลยืนยันตัวตนก่อนลบ (ยังไม่มี Self-Service Cloud Delete Edge Function)
3. **การติดตามโควต้า Supabase Free Tier:** ต้องตรวจหน้า **Usage / Billing** เพราะมีแจ้งเตือน `Grace period is over`
4. **2FA ของบัญชี Platform Admin:** โค้ดพร้อมแล้ว เจ้าของระบบควรเข้า **ตั้งค่าร้าน → บัญชีผู้ใช้ → เปิดใช้ 2FA ด้วยแอป Authenticator** ทันที
