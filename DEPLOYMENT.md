# PARUAY POS (พารวย) — คู่มือการติดตั้งและขึ้นระบบ (Deployment Guide)

## 1. ความต้องการระบบ (Prerequisites)

- Node.js 20+ และ npm 10+
- บัญชี Vercel หรือ Cloudflare Pages (สำหรับ Deploy Frontend + Keep-Alive API)
- *(ทางเลือก)* บัญชี Supabase หรือ Neon PostgreSQL สำหรับใช้งานแบบ Cloud Multi-Device

## 2. การรันในเครื่องเพื่อพัฒนา (Local Development)

```bash
# 1. ติดตั้ง Dependencies
npm install

# 2. สร้างไฟล์ตั้งค่าจากตัวอย่าง (ห้าม commit .env.local ขึ้น git)
cp .env.example .env.local

# 3. รันเซิร์ฟเวอร์พัฒนา
npm run dev

# 4. รันชุดทดสอบอัตโนมัติ
npm test

# 5. ตรวจสอบ Lint และ Build สำหรับ Production
npm run lint
npm run build
```

## 3. การตั้งค่าฐานข้อมูล Cloud (PostgreSQL / Supabase / Neon)

1. สร้างโปรเจกต์ใหม่บน Supabase (แนะนำ Region: Singapore) หรือ Neon PostgreSQL (AWS Singapore)
2. เปิด SQL Editor และรันไฟล์ [migrations/001_multi_tenant_saas.sql](file:///c:/Users/danwi/พารวย/migrations/001_multi_tenant_saas.sql)
   - ไฟล์นี้ปลอดภัยกับข้อมูลเดิม (`IF NOT EXISTS`) และไม่ลบตารางเก่า
   - หากต้องการย้อนกลับใน Staging ให้ใช้ [migrations/001_multi_tenant_saas.rollback.sql](file:///c:/Users/danwi/พารวย/migrations/001_multi_tenant_saas.rollback.sql)
3. ใน Supabase Authentication:
   - เปิด Email/Password Provider และตั้งค่า Redirect URLs ให้ตรงกับโดเมนของคุณ
   - *(ทางเลือก)* ตั้งค่า Google OAuth Provider เมื่อต้องการเปิดเข้าสู่ระบบด้วย Google
4. **ความปลอดภัยสำคัญ:**
   - ใช้เฉพาะ `VITE_SUPABASE_ANON_KEY` (Publishable Key) ในฝั่ง Frontend เท่านั้น
   - **ห้าม** ใส่ `SUPABASE_SERVICE_ROLE_KEY` ในตัวแปรที่ขึ้นต้นด้วย `VITE_` เด็ดขาด

## 4. ป้องกัน Supabase Free Tier หลับ (Auto-Pause) และประหยัดพื้นที่

1. ตั้งค่า Environment Variables ฝั่ง Server บน Vercel (ไม่ใส่ `VITE_`):
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `KEEPALIVE_SECRET` (สร้างสตริงสุ่มยาว 32 ตัวอักษร)
2. ไฟล์ [vercel.json](file:///c:/Users/danwi/พารวย/vercel.json) ตั้ง Cron Job เรียก `/api/keepalive` ทุก 3 วัน เวลา 03:00 UTC อัตโนมัติ
   - *หมายเหตุ:* ตรวจสอบโควตา Cron ของแผน Vercel ที่ใช้งานอยู่ (Vercel Hobby อนุญาต Cron สูงสุดตามเงื่อนไขแผนและห้ามใช้เชิงพาณิชย์โดยไม่ได้อัปเกรด)
3. สำหรับการเก็บรูปสินค้าในระยะยาว แนะนำเชื่อมต่อ **Cloudflare R2** (ฟรี 10 GB, ไม่มีค่า Egress) แทนการเก็บรูปใน PostgreSQL

## 5. ข้อควรตรวจสอบก่อนเปิดให้บริการเชิงพาณิชย์

- [ ] ตรวจสอบเงื่อนไข Commercial Use ของ Hosting (Vercel Hobby ห้ามใช้เชิงพาณิชย์ — ควรใช้ Cloudflare Pages หรือ Vercel Pro)
- [ ] ให้ที่ปรึกษากฎหมายตรวจสอบร่าง Privacy Policy, Terms of Service และมาตรการ PDPA
- [ ] ตั้งค่า Auto-Backup รายวันและทดสอบการ Restore ในสภาพแวดล้อม Staging
- [ ] เชื่อมต่อ Payment Gateway ที่ได้รับอนุญาตในไทย (เช่น Omise / 2C2P / Stripe Thailand) ก่อนเปิดรับชำระค่าแพ็กเกจจริง (ปัจจุบันปิดรับชำระเงินจริงและแสดงสถานะตามจริง)
- [ ] ตั้งค่า Error Monitoring (เช่น Sentry Free Tier) และ Rate Limiting ที่ Edge (Cloudflare)
