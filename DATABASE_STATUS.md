# PARUAY POS — Database Status & 10-Point Architecture Audit

> **อัปเดต 29 ธันวาคม 2569** ตรวจ paruay-prod จากค่าในเครื่องแล้ว Auth และ system_health ตอบ HTTP 200 ติดตั้ง 005–007 สำเร็จแล้ว ดู [รายงานฉบับปัจจุบัน](BETA_READINESS_TH.md) ข้อมูลด้านล่างเป็นบันทึกก่อนแก้ URL

> **หลักการรายงาน:** รายงานสถานะตามความจริง 100% แยกชัดเจนระหว่าง `ทำงานจริง`, `ทำงานเฉพาะในเครื่อง`, `ทำงานเฉพาะ Demo`, `ทำงานบางส่วน`, `ยังไม่พัฒนา` และ `ยังไม่สามารถทดสอบได้`

---

## 1. ตารางตอบคำถามตรวจสอบฐานข้อมูล 10 ข้ออย่างตรงไปตรงมา

| # | คำถามตรวจสอบ | สถานะจริงปัจจุบัน | รายละเอียดทางเทคนิค |
|---|---|---|---|
| 1 | **ปัจจุบันแอปเชื่อมต่อฐานข้อมูลคลาวด์จริงอยู่หรือไม่ และใช้ผู้ให้บริการใด?** | **ทำงานบางส่วน (รอเปลี่ยน URL Supabase ใหม่)** | โค้ดรองรับ **Supabase PostgreSQL + Auth + Realtime** (`src/utils/supabase.js`, `src/services/cloudStore.js`, `src/services/syncEngine.js`) แต่โปรเจกต์ Supabase เดิมใน `.env.production` ตอบ `net::ERR_NAME_NOT_RESOLVED` ทำให้ระบบทำงานในโหมด `local_browser` (IndexedDB) เป็นหลักจนกว่าจะตั้งค่า URL/Anon Key ใหม่ |
| 2 | **บัญชีผู้ใช้จริงถูกบันทึกไว้ที่ใด? (Cloud Auth หรือ `localStorage`)** | **ทำงานบางส่วน (Cloud Primary + Local Fallback)** | เมื่อตั้งค่า Supabase ที่ Active อยู่ `AuthContext.jsx` จะเรียก `supabase.auth.signUp` / `signInWithPassword` และ upsert `profiles` บน Cloud; หากยังไม่ได้ต่อ Cloud จะบันทึกลง `localStorage` (`paruay_saas_users_v2`) ด้วย PBKDF2-HMAC-SHA256 และแสดงป้ายเตือนชัดเจนว่า **"เฉพาะเบราว์เซอร์นี้ (ยังไม่ซิงก์ข้ามเครื่อง)"** |
| 3 | **ร้านค้าจริง, สินค้า, สต็อก, ยอดขาย, รายงาน ถูกบันทึกไว้ที่ใด?** | **ทำงานเฉพาะในเครื่อง (และพร้อมซิงก์ Cloud เมื่อเชื่อมต่อ)** | บันทึกหลักใน **IndexedDB** (`tenant_bundle_<storeId>`) + mirror บางส่วนใน `localStorage` แยกตาม `storeId`; เมื่อ `activeStore.cloudBacked === true` โค้ดจะ hydrate และ upsert ตาราง `store_products`, `sales`, `expenses`, `online_orders` บน Supabase |
| 4 | **หากสมัครและสร้างร้านบน Chrome แล้วล็อกอินเครื่องอื่น ข้อมูลตามมาหรือไม่?** | **ยังไม่สามารถทดสอบได้บน Production (ทำงานเฉพาะในเครื่องจนกว่าจะตั้งค่า Supabase ใหม่)** | โค้ด `cloudStore.js` เตรียม `fetchUserCloudStores` และ `hydrateStoreFromCloud` ไว้แล้ว แต่ยังไม่ได้รันทดสอบข้ามเครื่องจริงเพราะยังไม่มี Live Supabase Project ที่ Active และยังไม่รัน Migration 001 บน Production |
| 5 | **ตารางใน `migrations/001_multi_tenant_saas.sql` ถูกรันบนฐานข้อมูลจริงแล้วหรือยัง?** | **ยังไม่สามารถทดสอบได้ (ยังไม่ได้รันบน Live DB)** | ไฟล์ Migration (`migrations/001_multi_tenant_saas.sql`) และ Rollback (`migrations/001_multi_tenant_saas_rollback.sql`) พร้อมครบ 17 ตาราง + RLS Policies แต่ต้องให้เจ้าของโปรเจกต์รันบน Supabase SQL Editor ของโปรเจกต์ใหม่ |
| 6 | **RLS Policies และ Backend Role Enforcement ทำงานจริงแล้วหรือยัง?** | **ทำงานเฉพาะในเครื่อง (Frontend RBAC) / Cloud RLS รอรัน Migration** | ในแอปมีการบังคับสิทธิ์ตาม Role (`src/utils/rbac.js`) และทดสอบจริงบน Chrome แล้ว (พนักงานขายไม่เห็นรายงาน/ตั้งค่า/คลัง); ส่วน RLS ระดับ Database (`store_members` check) เขียนไว้ครบใน Migration 001 แต่จะมีผลจริงหลังรันบน Supabase |
| 7 | **IndexedDB Sync Queue ซิงก์ขึ้น Cloud จริง หรือแค่สลับสถานะในเครื่อง?** | **ทำงานบางส่วน** | เมื่อ `getActiveDbProvider() === 'supabase'` และเป็น UUID store จริง `syncEngine.js` จะเขียนเข้าตาราง `sales` + `sale_items` บน Supabase พร้อม `idempotency_key`; หากยังไม่เชื่อมต่อ Cloud จะบันทึกเป็น `synced_local` ในเครื่องเท่านั้น |
| 8 | **`/api/keepalive` ทำงานจริงกับ Database หรือยัง?** | **ยังไม่สามารถทดสอบได้ (รอตั้งค่า Env บน Vercel)** | ไฟล์ `api/keepalive.js` และ `vercel.json` cron (`0 2 */3 * *`) พร้อมใช้งาน และจะ query `system_health` จริงเมื่อตั้งค่า `VITE_SUPABASE_URL` และ `VITE_SUPABASE_ANON_KEY` ที่ Active บน Vercel |
| 9 | **รูปภาพสินค้าถูกเก็บไว้ที่ใด? (Base64 ใน DB หรือ Object Storage)** | **ทำงานเฉพาะในเครื่อง + ป้องกัน Base64 บวมบน Cloud** | ในเครื่องเก็บ URL หรือ Base64 ใน IndexedDB; ใน `cloudStore.js` มีตัวป้องกันไม่ส่ง Base64 ขนาดเกิน 30KB ขึ้นคอลัมน์ข้อความบน PostgreSQL (แนะนำเชื่อมต่อ Supabase Storage Bucket ในเฟสถัดไปสำหรับรูปถ่ายเอง) |
| 10 | **ระบบสำรองและกู้คืนข้อมูลทำงานกับ Cloud หรือ Local JSON?** | **ทำงานจริง (Local JSON Export / Restore)** | ผู้ใช้ส่งออกข้อมูลทั้งร้าน (สินค้า, บิล, สต็อก, ค่าใช้จ่าย, ลูกค้า) เป็นไฟล์ JSON และนำกลับมากู้คืนได้จริง; ส่วน Automatic Cloud Point-in-Time Recovery ขึ้นอยู่กับแพ็กเกจ Supabase ที่เลือกใช้งาน |

---

## 2. แผนผังสถาปัตยกรรมฐานข้อมูล (Multi-Tenant Local-First + Cloud)

```text
[Browser / Mobile / Tablet]
  ├── IndexedDB (paruay_pos_local_v2)
  │     ├── tenant_bundle_store_demo          <-- แยกขาด 100% จากร้านจริง
  │     ├── tenant_bundle_<real_store_id>     <-- ข้อมูลร้านจริงแยกตาม storeId
  │     ├── product_hub_cache                 <-- แคชผลค้นหาบาร์โค้ด (TTL)
  │     └── sync_queue                        <-- คิวออฟไลน์พร้อม Idempotency Key
  │
  └── Cloud Sync Adapter (src/services/cloudStore.js + syncEngine.js)
        └── Supabase PostgreSQL (Migration 001 + RLS)
              ├── profiles, stores, store_members, branches, subscriptions
              ├── store_products, product_units, stock_movements
              ├── sales, sale_items, expenses, shifts
              ├── customers, promotions, online_orders, online_order_items
              └── global_products (แยกข้อมูลเปิด ODbL ออกจากข้อมูลร้านค้า)
```

---

## 3. สิ่งที่ต้องทำเพื่อให้ Cloud Multi-Device ทำงานจริง 100%

1. สร้างโปรเจกต์ Supabase ใหม่ (Region: `ap-southeast-1` Singapore เพื่อความเร็วสูงสุดในไทย)
2. รันไฟล์ `migrations/001_multi_tenant_saas.sql` ใน SQL Editor
3. ใส่ `VITE_SUPABASE_URL` และ `VITE_SUPABASE_ANON_KEY` ใน Vercel Environment Variables (แยก Project ระหว่าง Staging และ Production)
4. ตรวจสอบ `GET /api/keepalive` ว่าคืน HTTP 200 และสถานะ `ok: true`
5. ทดสอบสมัครบัญชีจาก Chrome เครื่องที่ 1 -> สร้างสินค้า -> ล็อกอินบนมือถือเครื่องที่ 2 แล้วตรวจว่าสินค้าและยอดขายซิงก์ตรงกัน
