# PARUAY POS ("พารวย") — Production Readiness Report (Round 2)

> **วันที่ประเมิน:** 2026-12-27  
> **เวอร์ชันโค้ด:** v2.1 (Round 2 Hardening)  
> **สถานะรวม:** **พร้อมสำหรับ Pilot / Single-Device Local-First ทันที — และพร้อมขึ้น Cloud Multi-Device ทันทีเมื่อผูก Supabase Project จริงที่ยังไม่หมดอายุและรัน Migration 001**

---

## 1. สรุปสิ่งที่แก้ไขจริงในรอบที่ 2 (อ้างอิงตาม Audit 7 Priorities)

| Priority | รายการ | สถานะจริง | หลักฐานตรวจสอบ |
|---|---|---|---|
| **1. Cloud Database & Sync** | สร้าง `src/services/cloudStore.js` เชื่อมตาราง Multi-Tenant (`profiles`, `stores`, `store_members`, `branches`, `subscriptions`, `store_products`, `sales`, `expenses`, `online_orders`) + แสดงสถานะ `authMode` อย่างซื่อสัตย์ | **พร้อมโค้ด / รอเชื่อมต่อโปรเจกต์ Supabase ที่ใช้งานได้จริง** | `src/services/cloudStore.js`, `src/context/AuthContext.jsx`, `src/views/SettingsView.jsx` |
| **2. Environment & OWASP Security** | แยก `development` / `staging` / `production` ใน `src/utils/env.js`, ตัด `qaAccounts.js` ออกจาก Production Build ด้วย Vite plugin (`vite.config.js`), เปลี่ยนแฮชจาก SHA-256 ธรรมดาเป็น **PBKDF2-HMAC-SHA256 (120,000 iterations + random salt)**, ลบ PIN ตั้งต้น `1234` ในร้านจริง, เพิ่ม Login Rate Limit 5 ครั้ง/60 วิ | **PASS (ตรวจสอบจากไฟล์ Build จริง)** | `dist/` มี 0 ไฟล์ `qaAccounts` และ 0 คำว่า `Paruay@2026` / `owner.qa@paruay` |
| **3. Real Thai Product Data & Quality** | นำเข้าข้อมูลสินค้าไทยจริงจาก Open Food Facts API v2 จำนวน **387 รายการ** (บาร์โค้ดไทย GS1 `885...` 264 รายการ, ชื่อไทย 245 รายการ, รูป CC BY-SA 4.0 379 รายการ) แยกขาดจากชุดต้นแบบ 40 รายการและรหัสร้าน `20...` 10 รายการ + เพิ่มแท็บ **คุณภาพข้อมูล** | **PASS (ตรวจสอบทั้ง Unit Test และ Chrome จริง)** | `src/data/openFoodFactsThailand.js`, `src/services/productHub.js`, `src/views/ProductHubView.jsx` |
| **4. Fast Product Entry** | เพิ่มโหมด **สแกนเพิ่มสินค้าต่อเนื่อง (`BulkScanModal.jsx`)** ตรวจซ้ำอัตโนมัติ + เก็บเข้า **คิวรอเติมข้อมูลทีหลัง (`incompleteQueue`)** ใช้งานได้ทั้งจากหน้าขายสินค้าและหน้าคลังสินค้า | **PASS** | `src/components/BulkScanModal.jsx`, `src/views/PosView.jsx`, `src/views/InventoryView.jsx` |
| **5. UI/UX & Natural Thai Copy** | แก้การแสดงผลสต็อกเป็น 2 บรรทัด (`เหลือ 105 ขวด` / `8 แพ็ก + 9 ขวด`), แยกจำนวนรายการ/หน่วยขาย/ตัดสต็อกบนหัวบิล, ลบคำสไตล์ dev/AI (`curated_starter`, `support@paruay-pos.example`, `คำนวณจากข้อมูลจริง 100%`, `Smart Reorder`) | **PASS (ตรวจสอบบน Chrome จริง)** | `src/utils/money.js`, `src/views/PosView.jsx`, `src/views/LandingView.jsx`, `src/views/AssistantView.jsx`, `src/views/ProductHubView.jsx` |
| **6. Multi-Tenant Isolation & E2E** | รัน E2E บน Chrome จริงและ **พบ+แก้บั๊กสำคัญ** ที่ State ร้านตัวอย่างรั่วไปร้านจริงตอนสลับร้าน (แก้ด้วย `hydratedStoreId` + `<StoreProviderInner key={boundaryKey}>`) และปิดการเปิด Supabase Realtime อัตโนมัติตอนไม่ได้ใช้ปืนสแกน | **PASS (ผ่านการทดสอบซ้ำบน Chrome จริง)** | `src/context/StoreContext.jsx`, `src/views/PosView.jsx`, `E2E_TEST_REPORT.md` |
| **7. Readiness Documentation** | จัดทำรายงานครบทั้ง 7 ฉบับอย่างตรงไปตรงมา ไม่ปกปิดข้อจำกัด | **PASS** | 7 ไฟล์ Markdown ใน Root Repository |

---

## 2. สิ่งที่ "พร้อมใช้งานจริงทันที" vs "สิ่งที่ยังต้องดำเนินการก่อนเปิดรับผู้ใช้สาธารณะเต็มรูปแบบ"

### พร้อมใช้งานจริงทันที (Local-First / Single-Device & Demo)
1. **หน้าขายสินค้า POS (Desktop / Tablet / Mobile):** คำนวณสตางค์จำนวนเต็ม (Integer Satang) ไร้เศษทศนิยมคลาดเคลื่อน, ขายแบบแพ็ก+ชิ้นตัดสต็อกฐานเดียวกัน (`120 -> 105 ขวด`), ขายชั่งกิโลตามงบ (`หมู 160 บาท/กก. ซื้อ 50 บาท = 312.5 กรัม`), พักบิล, เก็บเงินสด+เงินทอน, พิมพ์ใบเสร็จ, คืนสินค้าพร้อมคืนสต็อก
2. **การแยกข้อมูลหลายร้านและร้านตัวอย่าง (ในเบราว์เซอร์):** ยืนยันแล้วบน Chrome จริงว่าเมื่อออกจากร้านตัวอย่างแล้วสร้างร้านเปล่า ข้อมูลสต็อก ยอดขาย และชื่อร้านแยกขาด 100% แม้กดรีเฟรชหน้า (`F5`)
3. **คลังสินค้ากลางออฟไลน์ (387 รายการบาร์โค้ดไทยจริง):** ยิงบาร์โค้ดจริง เช่น `8851613101378` (กะทิ 100% ตราอร่อยดี) เจอข้อมูลทันทีแม้ไม่มีอินเทอร์เน็ต
4. **สำรองและกู้คืนข้อมูล (JSON Backup/Restore):** เจ้าของร้านส่งออกและกู้คืนข้อมูลทั้งร้านได้เองตลอดเวลา

### สิ่งที่ยังเป็นเงื่อนไข Block ก่อนเปิดรับลูกค้าสาธารณะข้ามเครื่อง (Public Multi-Device SaaS)
1. **ต้องเชื่อมต่อ Supabase Project จริงที่ Active อยู่:** ปัจจุบันไฟล์ `.env.production` เดิมในเครื่องชี้ไปยัง URL Supabase เก่าที่ DNS ไม่ตอบ (`net::ERR_NAME_NOT_RESOLVED`) จึงทำให้ Auth จริงสลับลงมาใช้โหมดในเบราว์เซอร์ (`local_browser`) ชั่วคราว — โปรดสร้างโปรเจกต์ Supabase ใหม่ รัน `migrations/001_multi_tenant_saas.sql` และตั้งค่า Environment Variables บน Vercel
2. **ต้องหมุนกุญแจลับเดิมที่เคยติดอยู่ใน Git History (Credential Rotation):** โปรดดูรายละเอียดและขั้นตอนใน [SECURITY_CHECKLIST.md](./SECURITY_CHECKLIST.md)
3. **ระบบเก็บเงินอัตโนมัติ (Payment Gateway):** ยังไม่ได้เชื่อมต่อ (แสดงข้อความแจ้งอย่างตรงไปตรงมาในหน้าแพ็กเกจ ไม่มีปุ่มหลอกตัดเงิน)
4. **การตรวจเทียบฉลากสินค้าจริง (Physical Label Verification):** ข้อมูล 387 รายการจาก Open Food Facts ผ่านการตรวจ Check Digit GTIN 100% แต่ยังแสดงสถานะ `ตรวจเทียบฉลากจริงแล้ว: 0` อย่างตรงไปตรงมาจนกว่าจะมีกระบวนการตรวจเทียบฉลากสินค้าจริง
