# PARUAY POS (พารวย) — ผลการตรวจสอบระบบเดิม (Phase 0 Audit) & แผนพัฒนา

## ส่วนที่ 1: สรุปผลการตรวจสอบระบบเดิม 10 ประเด็น (Phase 0 Audit)

ตรวจสอบ Source Code เดิมทั้งหมดใน Workspace (`src/`, `supabase_schema.sql`, `package.json`, `vite.config.js`, `.env*`) พบรายละเอียดดังนี้:

1. **ฟังก์ชันที่ทำงานได้จริงแล้วในระบบเดิม**
   - หน้าขายสินค้า (`PosView.jsx`): ค้นหาสินค้า, เลือกหมวดหมู่, สแกนบาร์โค้ดด้วยกล้อง (`CameraScannerModal`), เครื่องยิงบาร์โค้ด USB/Bluetooth (`useHardwareScanner`), เชื่อมต่อมือถือเป็นปืนสแกนไร้สาย (`MobileScannerView` + `remoteScannerService`), ชั่งน้ำหนักและคำนวณย้อนกลับจากจำนวนเงิน (`WeightCalculatorModal`), พักบิล/เรียกคืนบิล, รับเงินสดและแสดงรูป QR พร้อมเพย์, คลังสินค้า/รับของเข้า/ตรวจนับสต็อก, พิมพ์สติกเกอร์ EAN-13 (`BarcodeStickerModal`), ถ่าย 2 รูปเพิ่มสินค้า (`TwoShotAddProductModal`)
2. **ฟังก์ชันที่เป็น Mockup / Mock Data หรือยังไม่ครบ**
   - ยังไม่มีหน้า Landing Page สำหรับบุคคลทั่วไป (เข้าหน้า POS ทันที)
   - ยังไม่มีระบบสมาชิก (Auth), Multi-Tenant, Onboarding, หรือ Demo Mode แยกจากร้านจริง
   - ระบบสิทธิ์ (`userRole: 'owner' | 'cashier'`) เป็นแค่ปุ่มกดสลับใน Frontend ไม่มี Backend/DB enforcement
   - รายงานยอดขาย (`ReportsView.jsx`) ไม่มีตัวกรองช่วงเวลา, ไม่มีคำนวณกำไรขั้นต้น/ต้นทุน (COGS)/ค่าใช้จ่ายดำเนินงาน, ปุ่มพิมพ์ใบเสร็จในตารางประวัติถูกปิดไว้ (`ReceiptModal` ถูก import แต่ไม่ได้เรียกใช้)
   - ยังไม่มีระบบคืนสินค้า/ยกเลิกบิล, แปลงหน่วยสินค้าแบบกองสต็อกเดียวกัน (แพ็ก vs ชิ้น), Product Hub กลาง, Smart Assistant, เครื่องมือฟรี 10 อย่าง, หน้าร้านออนไลน์, ระบบลูกค้า/สะสมแต้ม, PWA Service Worker, แพ็กเกจ/Super Admin
3. **การจัดเก็บข้อมูลปัจจุบัน**
   - จัดเก็บหลักใน `localStorage` (จำกัด ~5 MB ต่อโดเมน เสี่ยง QuotaExceededError เมื่อมีรูป Base64 และประวัติบิลจำนวนมาก)
   - ซิงก์แบบ Best-effort ไปยัง Supabase ตารางเดียว (`products`, `sales`, `stock_movements`, `settings`) โดยไม่มี `store_id`
4. **การรองรับผู้ใช้หลายคนและหลายร้าน**
   - **ยังไม่รองรับ** — `supabase_schema.sql` เปิด RLS `FOR ALL USING (true) WITH CHECK (true)` ทุกเครื่องที่ใช้ URL เดียวกันเห็นและแก้ข้อมูลร้านเดียวกันทั้งหมด
5. **ความถูกต้องของการตัดสต็อกและคำนวณยอดเงิน**
   - ใช้ JavaScript Floating Point (`parseFloat`, `Number((...).toFixed(2))`) โดยตรง เสี่ยงคลาดเคลื่อนทางบัญชี
   - การตัดสต็อกบน Supabase ทำทีละ `UPDATE` นอก Transaction ไม่มี `idempotency_key` (เสี่ยงตัดสต็อกซ้ำหรือขาดเมื่อเน็ตหลุด/กดซ้ำ)
   - แยกสินค้าแพ็กกับขวดเป็นคนละเรคอร์ด (`prod_16` vs `prod_17`) ทำให้สต็อกไม่สัมพันธ์กันเมื่อแกะแพ็กแบ่งขาย
   - `restockProduct` ไม่บันทึก `stockMovements` ลงประวัติ
   - `DashboardView` ใช้ `new Date().toISOString().slice(0, 10)` ซึ่งเป็น UTC ไม่ใช่เวลาไทย (`Asia/Bangkok`) ทำให้ยอดขายช่วง 00:00–06:59 น. ถูกนับผิดวัน!
6. **การรองรับการใช้งานบนมือถือ**
   - มี Responsive CSS พื้นฐานและ Bottom Cart Drawer แต่บางปุ่มมีขนาดเล็กกว่า 44px (`btn-sm`, `btn-xs`, `icon-tool-btn` 36px) และตารางบางจุดแน่นบนจอ 320–375px
7. **บั๊กและโครงสร้างโค้ดที่ต้องแก้ด่วน**
   - **Critical Runtime Crash:** `src/views/SettingsView.jsx` ลืม `import React, { useState, useRef } from 'react'` ทำให้เปิดหน้าตั้งค่าแล้วแอปล่มทันที
   - **Critical Security Leak:** `src/utils/aiVisionScanner.js` ฝัง API Key แบบ Base64 (`CENTRAL_DEFAULT_KEY`) ใน Source Code, `src/utils/supabase.js` ฝัง Default URL/Key, `.gitignore` ไม่ได้กัน `.env` และ `.env.production`, รหัส `adminPin` เก็บเป็น Plain Text (`'1234'`)
   - **React Hooks Violations:** `oxlint` พบ **137 errors และ 432 warnings** โดยเฉพาะการเรียก `useState`/`useEffect` หลัง `if (!isOpen) return null` ในหลาย Modal (`ProductEditModal`, `PaymentModal`, `WeightCalculatorModal`, `EasyAddProductModal`, `TwoShotAddProductModal`, `UnregisteredItemModal`, `ReceiptModal`)
   - **Dead Code:** `src/App.css` เป็นไฟล์เทมเพลต Vite เดิมที่ไม่ได้ใช้
8. **ปัญหา Performance และขนาด Bundle**
   - `dist/assets/index-*.js` ขนาด **1,260 KB** ในก้อนเดียว (ไม่มี Lazy Loading / Code Splitting)
   - เก็บรูป Base64 ลงในตาราง DB และ `localStorage` โดยตรง ทำให้โหลดและซิงก์ช้า
9. **ระบบสำรองและกู้คืนข้อมูล**
   - ยังไม่มีระบบ Export Backup ทั้งร้าน (JSON) และ Restore พร้อมตรวจสอบความถูกต้อง มีเพียง Export CSV เฉพาะประวัติการขาย และปุ่มรีเซ็ตล้าง LocalStorage
10. **ต้นทุนการให้บริการเมื่อผู้ใช้เพิ่มขึ้น**
    - Supabase Free Tier 500 MB + Auto-Pause 7 วัน ไม่เหมาะหากยังเก็บรูป Base64 ใน DB
    - ต้องเปลี่ยนไปใช้ IndexedDB Local-First + แยกรูปไป Object Storage (Cloudflare R2 ฟรี 10 GB) + Keep-Alive Cron / รองรับย้ายไป Neon หรือ VPS PostgreSQL

---

## ส่วนที่ 2: ลำดับการพัฒนา (Phase 0 – Phase 5)

- **PHASE 0 — Audit & Architecture:** บันทึกผลตรวจสอบ, ออกแบบ Multi-Tenant Schema (`migrations/001_multi_tenant_saas.sql` + Rollback), แก้ปัญหา Supabase Sleep & Storage, จัดทำเอกสารมาตรฐาน
- **PHASE 1 — Core Platform:** แก้บั๊ก Crash/Security/Hooks ทั้งหมด, ระบบคำนวณเงิน Satang + เวลา `Asia/Bangkok`, IndexedDB + Offline Queue + DB Adapter, ระบบ Auth + Multi-Tenant Store + Onboarding 4 ขั้นตอน + RBAC + PIN Hashing, หน้า Landing Page + Demo Mode ("ร้านตัวอย่าง") แยกขาดจากร้านจริง
- **PHASE 2 — Product Intelligence:** PARUAY Product Hub, Barcode Lookup Waterfall (Store -> Cache -> Hub -> Open Food Facts -> OCR -> Manual), GTIN Check Digit Validation, Community Submission & Moderation, Data Import Pipeline (CSV/JSON/TSV + Preview + Duplicate Detection + Undo), ระบบแปลงหน่วยสินค้า (Base Unit & Conversion Rate)
- **PHASE 3 — Retail Experience:** ปรับ Design System ใหม่ทั้งหมด (IBM Plex Sans Thai + Inter, `#C62828`, Lucide Icons, ไม่มี Emoji แทนไอคอน, ภาษาไทยเป็นธรรมชาติ), อัปเกรด POS (ขายหน่วย/แพ็ก, ส่วนลดรายชิ้น/ท้ายบิล, คืนสินค้า/ยกเลิกบิลพร้อมเหตุผล, แบ่งจ่ายหลายช่องทาง, พิมพ์ใบเสร็จ, Keyboard Shortcuts), ระบบสต็อกครบวงจร + Smart Reorder, Dashboard & รายงานการเงิน (COGS คงที่ ณ เวลาขาย, ค่าใช้จ่ายดำเนินงานแยกจากซื้อสต็อก, ช่วงเวลาไทย), PWA Manifest + Service Worker
- **PHASE 4 — Growth:** เครื่องมือฟรี 10 ชนิด (ไม่ต้องสมัครสมาชิก), SEO (`robots.txt`, `sitemap.xml`, Meta/OG/Structured Data), หน้าร้านออนไลน์ (`/shop/:slug`) พร้อมระบบจองสต็อก/คืนสต็อกเมื่อยกเลิก, ระบบสมาชิกของร้านค้า/สะสมแต้ม/โปรโมชั่น, ศูนย์ช่วยเหลือและหน้ากฎหมาย (Privacy/Terms/PDPA Export & Delete)
- **PHASE 5 — Monetization & Operations:** แพ็กเกจ FREE / PRO / BUSINESS + Feature Flags, ระบบลดสิทธิ์เมื่อหมดอายุโดยไม่ลบข้อมูล, Super Admin Dashboard (Least Privilege + Audit Log), PARUAY Smart Assistant (Rule-based Query จากข้อมูลจริง), Multi-Branch Support
