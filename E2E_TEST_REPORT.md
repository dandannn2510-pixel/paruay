# PARUAY POS — End-to-End & Automated QA Test Report

> **วันที่ทดสอบ:** 2026-12-27  
> **สภาพแวดล้อมที่ทดสอบ:**
> 1. **Unit & Engine Suite:** Node.js `node --test tests/*.test.mjs` (17 test cases)
> 2. **Production Build & Security Audit:** `npm run build` (`vite build` production mode) + static bundle inspection (`dist/assets/*.js`)
> 3. **Live Browser E2E:** Real Chrome (`isolatedContext`) ทดสอบกับ Production Build `dist/` ผ่าน `http://127.0.0.1:4173`
>
> **นิยามสถานะ:** `PASS` (ทดสอบจริงและผ่าน) · `FAIL` (ไม่ผ่าน) · `BLOCKED` (ทดสอบไม่ได้เพราะขาดบริการ/Env ภายนอก) · `NOT TESTED` (ยังไม่ได้ทดสอบในรอบนี้)

---

## 1. Automated Unit & Business-Logic Tests (`npm test` — 17/17 PASS)

| รหัสทดสอบ | รายละเอียด | สถานะ | ผลที่ตรวจสอบได้ |
|---|---|---|---|
| `TC-01` | Integer Satang Math (`0.1 + 0.2 === 0.30`) & `Asia/Bangkok` Date Key | **PASS** | `30` สตางค์ / `2026-12-28` จาก UTC `18:30Z` |
| `TC-02 & TC-03` | Multi-Tenant Bundle Isolation (Store A vs Store B) | **PASS** | ข้อมูลแต่ละร้านแยก key ชัดเจน |
| `TC-04 & TC-05` | GTIN Check Digit, Leading Zero (`0...`), Pack Barcode Lookup & Privacy Guardrail | **PASS** | ตัด `costPrice`, `sellPrice`, `stock` ออกจาก Community Submission 100% |
| `TC-06` | Bulk CSV Import Pipeline (ตรวจซ้ำ + แถวผิดพลาด) | **PASS** | คัดแยก 1 แถวผ่าน, 2 ซ้ำ, 2 ผิดพลาดตรงตามจริง |
| `TC-07` | ขายสินค้าชั่งน้ำหนักตามงบ (หมู 160฿/กก. ซื้อ 50฿) | **PASS** | ได้ `312.5g` (`0.3125 กก.`), ตัดสต็อกเหลือ `9.6875 กก.` |
| `TC-08` | สต็อกฐานเดียวกัน แพ็ก+ชิ้น (รับ 10 แพ็ก=120 ขวด -> ขาย 1 แพ็ก 58฿ + 3 ขวด 21฿) | **PASS** | ยอด `79.00฿`, เหลือ `105 ขวด` |
| `TC-09` | บล็อกขายเมื่อสต็อกไม่พอ (`allowNegativeStock = false`) | **PASS** | คืน error `INSUFFICIENT_STOCK` |
| `TC-10 & TC-11` | คืนสินค้าพร้อมคืนสต็อก + เปลี่ยนราคาทุนใหม่ไม่กระทบกำไรบิลเก่า | **PASS** | กำไรย้อนหลังคงที่ `30.00฿` และสต็อกคืนเป็น `10` |
| `TC-13` | คำนวณเงินทอนและราคาทศนิยมเป็นสตางค์ | **PASS** | รับ `500` ยอด `137.75` ทอน `362.25฿` |
| `TC-15..17` | Offline Queue & Idempotency Key ป้องกันบิลซ้ำตอนส่งซ้ำ | **PASS** | Retry เดิมไม่ตัดสต็อกซ้ำ (`stock = 9`) |
| `TC-18` | ผู้ช่วยพารวยตอบตัวเลขจากข้อมูลจริง | **PASS** | รายงานยอดขาย `34.00฿` และรายการใกล้หมดตรงจริง |
| `TC-19` | RBAC ป้องกัน Cashier/Owner ยกระดับสิทธิ์ + PIN Hash | **PASS** | ปฏิเสธการยกระดับสิทธิ์และแยกสิทธิ์เมนูถูกต้อง |
| `TC-20` | แพ็กเกจหมดอายุลดสิทธิ์เป็น FREE โดยไม่ลบข้อมูลร้านและส่งออกได้ | **PASS** | `effectiveCode = 'free'`, `exportData = true` |
| `TC-21` | OWASP PBKDF2-HMAC-SHA256 (120,000 iterations + Random Salt) | **PASS** | รหัสเดียวกันสร้าง salt ต่างกันทุกครั้งและยืนยันถูกต้อง |
| `TC-22` | `formatStockBreakdown(105, 'ขวด', 'แพ็ก 12 ขวด', 12)` | **PASS** | บรรทัดหลัก `เหลือ 105 ขวด`, บรรทัดรอง `8 แพ็ก + 9 ขวด` |
| `TC-23` | Open Food Facts Thailand Dataset (387 รายการ) & Honest Hub Stats | **PASS** | ผ่าน GTIN Check Digit 100%, `verifiedGlobalCount = 0`, ค้นหาออฟไลน์เจอทันที |
| `TC-24` | Production Env Gating (`ALLOW_QA_ACCOUNTS === false`) | **PASS** | ปิดบัญชี QA อัตโนมัติในโหมด Production |

---

## 2. Live Chrome End-to-End Tests on Production Build (`dist/`)

> **หมายเหตุสำคัญระหว่างการทดสอบ:** การรัน Chrome E2E รอบที่ 1 ตรวจพบ **Critical Bug** (Race condition ตอนสลับจากร้านตัวอย่างไปร้านจริง ทำให้ข้อมูล Demo 18 รายการไหลเข้าร้านใหม่) และตรวจพบ Supabase Realtime แอบต่อ WebSocket ใน Demo mode — ทีมได้แก้ไขที่ต้นเหตุ (`StoreContext.jsx`, `PosView.jsx`, `SettingsView.jsx`, `initialData.js`, `productPresets.js`), Build ใหม่, และรันยืนยันซ้ำในบริบทเบราว์เซอร์ใหม่สะอาด (`isolatedContext`) จนผ่านทั้งหมด

| กรณีทดสอบ | สถานะ | ผลการสังเกตจริงบน Chrome |
|---|---|---|
| **E2E-01:** หน้า Landing Page (Headline, CTA, ลบคำ dev/placeholder) | **PASS** | แสดง `"ขายของง่ายขึ้น รู้กำไรทุกวัน"`, `"สร้างร้านฟรี"`, `"ลองใช้ร้านตัวอย่าง"`, ไม่มี `support@paruay-pos.example`, 0 Console Errors |
| **E2E-02:** หน้าเข้าสู่ระบบ (Production Security — ไม่มีบัญชี QA/รหัสผ่าน) | **PASS** | ไม่พบลิ้นชัก QA, ไม่มีปุ่มกรอกบัญชีทดสอบ, ไม่มี `Paruay@2026` ทั้งใน UI และใน `dist/assets/*.js` |
| **E2E-03:** Demo POS ขายแบบแพ็ก+ขวด (`120 -> 1 แพ็ก 58฿ + 3 ขวด 21฿ = 79฿`, รับ `100฿` ทอน `21฿`) | **PASS** | หัวบิลแยก `2 รายการ · 4 หน่วยขาย · ตัดสต็อก 15 หน่วย`, ใบเสร็จ `INV-20261227-0001`, สต็อกคงเหลือแสดง **`เหลือ 105 ขวด`** และ **`8 แพ็ก + 9 ขวด`** อย่างสะอาดตา |
| **E2E-04:** โหมดสแกนเพิ่มสินค้าต่อเนื่อง (`BulkScanModal`) | **PASS** | ปุ่ม `"สแกนเพิ่มต่อเนื่อง"` เปิดและปิด Modal ได้ปกติ |
| **E2E-05:** รายงาน (`รายงานและปิดกะ`) & ผู้ช่วยพารวย (`วันนี้ขายได้เท่าไหร่`) | **PASS** | ทั้งสองหน้าตรงกันที่ **`79.00 บาท`** (กำไรขั้นต้น `11.50 บาท`, COGS `67.50 บาท`), ไม่มีคำ `คำนวณจากข้อมูลจริง 100%` หรือ `Smart Reorder` |
| **E2E-06:** คลังสินค้ากลาง (Open Food Facts ไทย 387 + คุณภาพข้อมูล) | **PASS** | แยก 4 แท็บ (`387` / `40` / `10` / `0`), ยิงค้นหา `8851613101378` เจอ **`กะทิ 100%` (`Aroy-D`)** แบบออฟไลน์ทันที, หน้าคุณภาพข้อมูลแสดง `ตรวจเทียบฉลากจริงแล้ว: 0` อย่างซื่อสัตย์ |
| **E2E-07:** สมัครบัญชีจริง + สร้างร้านเปล่า + แยกข้อมูลจาก Demo + Reload `F5` | **PASS** *(ผ่านหลังแก้ Bug รอบ 1)* | ร้าน `ร้านทดสอบแยกข้อมูล B` มี **`ทั้งหมด (0)`** สินค้า, รายงาน **`0.00 บาท (0 บิล)`**, ชื่อร้านใน Settings **`ร้านทดสอบแยกข้อมูล B`**, และคงสถานะเดิมหลังกด `F5` |
| **E2E-08:** ตั้งค่าร้านแสดงสถานะฐานข้อมูลและ PIN อย่างซื่อสัตย์ | **PASS** | แสดง **`เฉพาะเบราว์เซอร์นี้ (ยังไม่ซิงก์ข้ามเครื่อง)`** และเตือนว่า **`ยังไม่ได้ตั้งรหัส PIN เจ้าของร้าน (ระบบไม่ใช้ 1234 อัตโนมัติสำหรับร้านจริง)`** |
| **E2E-09:** สร้างพนักงานขาย (`cashier.b@example.com`) และทดสอบ RBAC จริง | **PASS** | ล็อกอินเป็นพนักงานขายเห็นเฉพาะ `หน้าขายสินค้า`, `ปืนสแกนมือถือ`, `ลูกค้าและแต้ม` — ซ่อนและบล็อก `รายงานและปิดกะ`, `ตั้งค่าร้าน`, `คลังและสต็อก`, `ภาพรวมร้าน` ทั้งหมด |
| **E2E-10:** Supabase Realtime ไม่แอบเชื่อมต่อในโหมด Demo | **PASS** *(ผ่านหลังแก้ Bug รอบ 1)* | **0 Supabase Realtime WebSocket errors** ตลอดการใช้งาน Demo POS และหน้าขายจริง |

---

## 3. กรณีทดสอบที่ยัง `BLOCKED` หรือ `NOT TESTED` (รายงานตามความจริง)

| กรณีทดสอบ | สถานะ | เหตุผลและเงื่อนไขปลดล็อก |
|---|---|---|
| **E2E-11:** ซิงก์ข้อมูลข้าม 2 เครื่องจริงผ่าน Supabase Cloud (สมัครบน Chrome -> ล็อกอินบนมือถือ) | **BLOCKED** | โปรเจกต์ Supabase เดิมใน `.env.production` ตอบ `net::ERR_NAME_NOT_RESOLVED` — ต้องสร้าง Supabase Project ใหม่และรัน `migrations/001_multi_tenant_saas.sql` ก่อนจึงทดสอบจริงได้ |
| **E2E-12:** ทดสอบ RLS ระดับ PostgreSQL API โดยตรง (Store A ยิง REST อ่าน Store B) | **BLOCKED** | รอรัน Migration 001 บน Live Supabase Staging Project |
| **E2E-13:** ทดสอบ `/api/keepalive` บน Vercel Production | **BLOCKED** | รอตั้งค่า `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` ที่ Active บน Vercel Dashboard |
| **E2E-14:** ทดสอบกล้องมือถือสแกนบาร์โค้ดจริง & ปืนยิงบาร์โค้ด USB จริง | **NOT TESTED** | ต้องทดสอบบนอุปกรณ์มือถือ/แท็บเล็ตจริงที่มีกล้องและปืนสแกนฮาร์ดแวร์ |
| **E2E-15:** ทดสอบระบบชำระเงินค่าแพ็กเกจ (PromptPay / บัตรเครดิตอัตโนมัติ) | **NOT TESTED** | ยังไม่ได้เชื่อมต่อ Payment Gateway (ปิดปุ่มตัดเงินจริงอย่างซื่อสัตย์) |
| **E2E-16:** ตรวจเทียบฉลากสินค้าจริง 387 รายการ | **NOT TESTED** | ผ่านการตรวจ GTIN Check Digit อัตโนมัติครบ 100% แต่ยังไม่ได้เทียบกับซอง/ขวดสินค้าจริง |
