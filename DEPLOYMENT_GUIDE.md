# PARUAY POS — Deployment & Environment Separation Guide

> คู่มือการตั้งค่าแยกสภาพแวดล้อม **Development / Staging / Production** อย่างปลอดภัย โดยไม่ให้บัญชีทดสอบ (QA Accounts) หรือกุญแจลับรั่วไหลสู่ผู้ใช้จริง

---

## 1. โครงสร้างสภาพแวดล้อม (Environment Separation)

| Environment | Branch / URL | Supabase Project | QA Test Accounts (`qaAccounts.js`) | จุดประสงค์ |
|---|---|---|---|---|
| **Development** | Local (`npm run dev`) | Supabase Dev หรือ Local-Only | เปิดได้ (`import.meta.env.DEV === true`) | พัฒนาและทดสอบในเครื่องนักพัฒนา |
| **Staging / QA** | Preview Branch บน Vercel | Supabase Staging (แยก Database) | เปิดเฉพาะเมื่อตั้ง `VITE_ENABLE_QA_ACCOUNTS=true` | ทดสอบ E2E, ทดสอบ Migration, ทดสอบ Multi-Device |
| **Production** | `main` -> `paruay-rosy.vercel.app` (หรือโดเมนจริง) | Supabase Production (แยก Database) | **ปิดถาวร (ถูกตัดออกจาก `dist/` ตั้งแต่ตอน Build)** | ให้บริการร้านค้าจริง |

---

## 2. ขั้นตอนตั้งค่า Supabase Cloud (Staging & Production)

1. สร้างโปรเจกต์ Supabase ใหม่ 2 โปรเจกต์: `paruay-staging` และ `paruay-production` (แนะนำเลือก Region **Singapore `ap-southeast-1`** เพื่อ Latency ต่ำที่สุดในไทย)
2. เข้าเมนู **SQL Editor** แล้วคัดลอกและรันไฟล์ [migrations/001_multi_tenant_saas.sql](./migrations/001_multi_tenant_saas.sql)
   - กรณีต้องการย้อนกลับ Schema ให้รัน [migrations/001_multi_tenant_saas_rollback.sql](./migrations/001_multi_tenant_saas_rollback.sql) *(ห้ามรัน rollback บน Production ที่มีข้อมูลลูกค้าจริงโดยไม่สำรองข้อมูลก่อน!)*
3. เข้าเมนู **Authentication → Providers**:
   - เปิด Email/Password Auth และเปิด Email Confirmation สำหรับ Production
   - (ทางเลือก) ตั้งค่า Google OAuth Client ID/Secret และเพิ่ม Redirect URL ของ Staging/Production
4. ตรวจสอบ **Authentication → Rate Limits** และ **Database → RLS Policies** ว่าเปิดใช้งานครบทุกตาราง
5. คัดลอกเฉพาะ **Project URL** และ **Anon (Publishable) Key** ไปตั้งค่าใน Vercel *(ห้ามนำ `service_role` key มาใส่ใน `VITE_*` เด็ดขาด!)*

---

## 3. การตั้งค่า Environment Variables บน Vercel

ไปที่ **Vercel Dashboard → Project Settings → Environment Variables**:

| Variable Name | Production | Preview (Staging) | หมายเหตุ |
|---|---|---|---|
| `VITE_SUPABASE_URL` | URL ของ `paruay-production` | URL ของ `paruay-staging` | ใช้เชื่อมต่อ Auth & PostgreSQL |
| `VITE_SUPABASE_ANON_KEY` | Anon Key ของ `paruay-production` | Anon Key ของ `paruay-staging` | ปลอดภัยเฉพาะเมื่อเปิด RLS ครบทุกตาราง |
| `VITE_APP_ENV` | `production` | `staging` | ระบุชื่อ Environment |
| `VITE_ENABLE_QA_ACCOUNTS` | *(ห้ามตั้ง หรือใส่ `false`)* | `true` *(เฉพาะเมื่อต้องการทดสอบ QA)* | Production จะตัด `qaAccounts.js` ทิ้ง 100% |

> **สำคัญ:** อย่าเก็บค่า Production Secret ใน `.env.production` ในเครื่องหรือใน Git — ให้บริหารผ่าน Vercel Dashboard เท่านั้น

---

## 4. ระบบ Keepalive ป้องกันฐานข้อมูล Free Tier หลับ

- ไฟล์ [api/keepalive.js](./api/keepalive.js) และ [vercel.json](./vercel.json) ตั้ง Cron Schedule `0 2 */3 * *` (ทุก 3 วัน เวลา 02:00 UTC) เพื่อ ping ตาราง `system_health` บน Supabase ป้องกันการหยุดทำงานอัตโนมัติ (7-day inactivity pause)
- หลัง Deploy ให้ทดสอบเปิด `https://<your-domain>/api/keepalive` ว่าคืน HTTP 200 JSON `{ "ok": true }`

---

## 5. คำสั่งตรวจสอบก่อน Deploy ขึ้น Production ทุกครั้ง (Release Gate)

```powershell
# 1. รัน Unit & Business Logic Tests (ต้องผ่าน 17/17)
npm test

# 2. รัน Linter (ต้อง 0 errors)
npm run lint

# 3. สร้าง Production Build
npm run build

# 4. ตรวจยืนยันว่าไม่มี QA Accounts หรือ Test Password หลุดเข้า dist/
Get-ChildItem -Path "dist" -Recurse -Filter "*qaAccounts*"
Select-String -Path "dist\assets\*.js" -Pattern "Paruay@2026|owner\.qa@paruay"
```
