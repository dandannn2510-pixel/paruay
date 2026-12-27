# PARUAY POS (พารวย) — Database Architecture & Schema

## 1. การแก้ปัญหา Supabase "ชอบหลับ (Auto-Pause)" และ "พื้นที่น้อย (500 MB)"

จากการตรวจสอบ Source Code เดิมพบสาเหตุหลัก 2 ประการที่ทำให้ Supabase Free Tier มีปัญหาเมื่อใช้งานจริง:

1. **Supabase Free Tier หยุดทำงานอัตโนมัติ (Auto-Pause) เมื่อไม่มี Request เกิน 7 วัน** ทำให้ร้านที่หยุดพักหรือเปิดใช้งานไม่สม่ำเสมอเจอ Error ตอนเปิดร้าน
2. **พื้นที่ 500 MB เต็มเร็วเพราะเก็บรูปภาพแบบ Base64 ลงในคอลัมน์ `TEXT` ของ PostgreSQL โดยตรง**
   - ในโค้ดเดิม `products.image` และ `settings.permanent_qr_image` บันทึก Data URL Base64 ขนาด 50–250 KB/รูป ลงในตาราง PostgreSQL โดยตรง
   - ข้อมูลข้อความ/ตัวเลขของ POS จริงๆ (สินค้า 1,000 รายการ + บิลขาย 10,000 บิล) ใช้พื้นที่ใน PostgreSQL เพียง **~5–15 MB** เท่านั้น แต่รูปภาพ Base64 เพียง 1,000 รูป กินพื้นที่ถึง **150–300 MB** และทำให้การดึงสินค้า (`SELECT * FROM products`) ช้าลงอย่างมาก

### แนวทางแก้ปัญหาเชิงสถาปัตยกรรมที่ออกแบบและติดตั้งไว้ในระบบ

| ปัญหา | วิธีแก้ไขในโค้ดใหม่ | ผลลัพธ์ |
|---|---|---|
| **Supabase หลับ (Auto-Pause 7 วัน)** | 1) เปลี่ยนเป็น **Local-First ด้วย IndexedDB + Offline Sync Queue** (ขายได้ทันทีแม้ออฟไลน์หรือคลาวด์กำลังตื่น)<br>2) เพิ่ม **`api/keepalive.js` + Vercel Cron (`vercel.json`)** ยิง Ping อ่านตาราง `system_health` ทุก 3 วัน | POS ไม่สะดุดแม้ฐานข้อมูลกำลังตื่น และ Supabase ไม่โดน Auto-Pause |
| **พื้นที่ PostgreSQL น้อย (500 MB)** | 1) บีบอัดรูปก่อนบันทึก และแยกระบบ Storage Adapter รองรับ **Cloudflare R2 (ฟรี 10 GB, Egress ฟรี 0 บาท)** หรือ Supabase Storage (ฟรี 1 GB)<br>2) เก็บเฉพาะ URL สั้นๆ ใน DB (`custom_image_url`) ไม่เก็บ Base64 ขนาดใหญ่ใน Postgres<br>3) ใช้ IndexedDB แทน LocalStorage (จาก 5 MB เป็นหลายร้อย MB/เครื่อง) | ลดขนาด PostgreSQL ลงกว่า **90–95%** รองรับร้านค้าได้มากขึ้น 10–20 เท่า |
| **ล็อกติดกับ Supabase เจ้าเดียว (Vendor Lock-in)** | แยกชั้นฐานข้อมูลด้วย **Database Adapter (`src/services/db/`)** ใช้มาตรฐาน PostgreSQL 100% (`migrations/001_multi_tenant_saas.sql`) | ย้ายไป **Neon**, **Self-Hosted PostgreSQL VPS**, หรือ **Cloudflare D1/Turso** ได้โดยไม่ต้องรื้อโค้ด POS |

### เปรียบเทียบทางเลือกฐานข้อมูลสำหรับงบประมาณเริ่มต้น (ไม่เกิน 500 บาท)

| ผู้ให้บริการ | พื้นที่ฟรี (DB) | อาการหลับ (Sleep) | พื้นที่เก็บรูปแนะนำ | ความเหมาะสมกับพารวย |
|---|---|---|---|---|
| **Supabase Free + R2 + Keep-Alive** *(แนะนำช่วงทดลอง 1–50 ร้าน)* | 500 MB Postgres | ป้องกันได้ด้วย `/api/keepalive` Cron + Local-First | Cloudflare R2 (ฟรี 10 GB) | มี Auth + RLS + Realtime (ใช้กับปืนสแกนมือถือได้ทันที) ต้นทุน **0 บาท/เดือน** |
| **Neon PostgreSQL Free + R2** *(ทางเลือกไม่โดน Auto-Pause 7 วัน)* | 512 MB Postgres | Scale-to-Zero แต่ **ตื่นอัตโนมัติใน ~300ms** ไม่โดน Pause ถาวร | Cloudflare R2 (ฟรี 10 GB) | เหมาะมากถ้าทำ Backend API บน Vercel/Cloudflare Workers ต้นทุน **0 บาท/เดือน** |
| **Turso (LibSQL/SQLite)** | **5 GB ฟรี** | **ไม่หลับ** | Cloudflare R2 (ฟรี 10 GB) | พื้นที่ใหญ่กว่ามาก เหมาะทำ Product Hub อ่านเร็ว แต่ไม่มี Postgres RLS ในตัว |
| **VPS PostgreSQL (เมื่อโตเกิน 100+ ร้าน)** | **40–80 GB SSD** | **ไม่หลับ 24 ชม.** | Cloudflare R2 / MinIO | Hetzner / DigitalOcean / Thai VPS เริ่มต้น **~180–350 บาท/เดือน** คุ้มค่าที่สุดในระยะยาว |

### ประมาณการต้นทุนโครงสร้างพื้นฐานตามจำนวนร้านค้า

| ขนาดธุรกิจ | Frontend Hosting | Database | รูปภาพ (Object Storage) | ประมาณการต้นทุนรวม/เดือน |
|---|---|---|---|---|
| **10 ร้าน (ช่วงทดลอง)** | Vercel Hobby (ฟรี*) | Supabase Free + Keep-Alive หรือ Neon Free | Cloudflare R2 Free (10 GB) | **0 บาท** *(หมายเหตุ: ตรวจเงื่อนไข Commercial Use ของ Vercel Hobby ก่อนเปิดเก็บเงินจริง)* |
| **100 ร้าน (เริ่มเก็บเงิน PRO)** | Cloudflare Pages (ฟรี, ใช้เชิงพาณิชย์ได้) หรือ Vercel Pro (~฿700) | VPS PostgreSQL 40GB (~฿250) หรือ Supabase Pro (~฿875) | Cloudflare R2 Free (10 GB) | **~250 – 1,575 บาท/เดือน** |
| **1,000 ร้าน (ขยายธุรกิจ)** | Cloudflare Pages / Workers (~฿175) | Managed/Dedicated PostgreSQL 160GB + Auto Backup (~฿1,500–2,500) | Cloudflare R2 (~฿100–300) | **~2,000 – 3,000 บาท/เดือน** (เฉลี่ย ~2–3 บาท/ร้าน) |

---

## 2. โครงสร้างตารางฐานข้อมูล (Multi-Tenant PostgreSQL Schema)

ไฟล์ Migration อยู่ที่ [001_multi_tenant_saas.sql](file:///c:/Users/danwi/พารวย/migrations/001_multi_tenant_saas.sql) และ Rollback อยู่ที่ [001_multi_tenant_saas.rollback.sql](file:///c:/Users/danwi/พารวย/migrations/001_multi_tenant_saas.rollback.sql)

### กลุ่มตารางหลัก

1. **ระบบสมาชิกและร้านค้า (Multi-Tenant & RBAC)**
   - `profiles`, `stores`, `branches`, `roles`, `permissions`, `store_members`
   - ป้องกันการเลื่อนสิทธิ์ตัวเอง (`profiles_self_update` ห้ามแก้ `is_platform_admin`, `store_members_owner_manage` อนุญาตเฉพาะ `store_owner`)
2. **คลังสินค้ากลาง (PARUAY Product Hub)**
   - `product_categories`, `product_sources`, `global_products`, `product_barcodes`, `product_submissions`, `product_reviews`
   - แยกออกจากข้อมูลส่วนตัวของร้านโดยสมบูรณ์ ไม่มีคอลัมน์ราคาทุน ราคาขาย หรือสต็อกของร้าน
3. **สินค้าและสต็อกของร้าน (Store Inventory + Unified Base Unit)**
   - `store_products`, `product_units`, `inventory`, `inventory_lots`, `inventory_movements`, `suppliers`, `purchase_orders`, `purchase_items`
   - สต็อกทั้งหมดเก็บเป็นหน่วยฐาน (`base_unit`) เดียวกัน เช่น ขวด; การขายยกแพ็ก (12 ขวด) จะคูณ `conversion_rate` แล้วตัดสต็อกจากกองเดียวกัน
4. **การขาย การเงิน และกะ (Money stored in BIGINT Satang)**
   - `cash_registers`, `shifts`, `sales`, `sale_items`, `payments`, `refunds`, `expenses`
   - ทุกช่องเงินเป็น `BIGINT` หน่วยสตางค์ (100 = 1.00 บาท) หลีกเลี่ยงปัญหา Floating Point
   - `sale_items` บันทึก `unit_cost_satang_snapshot` และ `unit_price_satang_snapshot` ณ เวลาที่ขาย ทำให้การปรับราคาภายหลังไม่กระทบกำไรย้อนหลัง
   - `sales` มี `UNIQUE (store_id, idempotency_key)` ป้องกันการบันทึกบิลซ้ำจากการกดย้ำหรือการซิงก์ออฟไลน์
5. **ลูกค้าและหน้าร้านออนไลน์**
   - `customers`, `loyalty_transactions`, `promotions`, `online_orders`, `online_order_items`
6. **แพ็กเกจ ระบบซิงก์ และความปลอดภัย**
   - `subscription_plans`, `subscriptions`, `notifications`, `sync_operations`, `support_tickets`, `audit_logs`, `system_health`

## 3. แนวทางการย้ายข้อมูลเดิม (Migration Strategy)

- Migration `001_multi_tenant_saas.sql` ใช้ `CREATE TABLE IF NOT EXISTS` และ **ไม่แตะต้องหรือลบตารางเดิม** (`public.products`, `public.sales`, `public.stock_movements`, `public.settings`)
- ผู้ใช้เดิมที่มีข้อมูลใน LocalStorage จะถูกย้ายอัตโนมัติเข้าสู่ IndexedDB โดยไม่สูญเสียสินค้าและประวัติการขายเดิม พร้อมฟังก์ชัน Export Backup (JSON) ก่อนทำการเปลี่ยนแปลงใดๆ
