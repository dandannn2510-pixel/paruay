# PARUAY POS (พารวย) — รายงานผลการทดสอบ (Test Report)

วันที่ทดสอบ: 2026-12-27  
สภาพแวดล้อม: Local Development & Node.js v24.17.0 (`node --test`), Oxlint 1.81.0, Vite 8.3.4, Impeccable Design Detector  
*(หมายเหตุความโปร่งใส: การทดสอบรอบนี้รันในสภาพแวดล้อมทดสอบในเครื่อง ยังไม่ได้ทดสอบบนเครื่อง iPhone/Android จริง หรือบน Production Supabase)*

## 1. สรุปผลการรันคำสั่งตรวจสอบอัตโนมัติ

| รายการตรวจสอบ | คำสั่ง | ผลลัพธ์ | รายละเอียด |
|---|---|---|---|
| **Automated Unit & Integration Tests** | `npm test` (`tests/paruay_core.test.mjs`) | **PASS (13/13)** | ผ่านครบทุก Test Case ใน 234ms (พบและแก้บั๊กความละเอียด 0.5 กรัมใน `toBaseUnitQty` ระหว่างทดสอบ) |
| **Lint & React Rules of Hooks** | `npm run lint` (`oxlint src/`) | **PASS (0 Errors)** | ลด Error จาก 137 เหลือ 0 (เหลือ Warning 89 รายการในโค้ดเดิมที่ไม่กระทบการทำงาน) |
| **Production Build & Code Splitting** | `npm run build` (`vite build`) | **PASS (1.17s)** | Build ผ่านสมบูรณ์ แยก Chunk แบบ Lazy Loading กว่า 25 ไฟล์ (gzip หลักลดจาก 334 KB -> 274 KB) |
| **UI Mechanical Anti-Pattern Check** | `impeccable detect --json` | **PASS (0 Findings)** | ไม่มี anti-pattern ในหน้า Landing, POS, Dashboard และ CSS |

---

## 2. รายการตรวจสอบ 25 Test Cases ตามข้อกำหนด

| # | กรณีทดสอบ | วิธีตรวจ | สถานะ | หมายเหตุ |
|---|---|---|---|---|
| 1 | สมัครสมาชิกและสร้างร้านใหม่ | Code + AuthContext + Onboarding 4 ขั้นตอน | ผ่าน (Local) | รองรับ Supabase Auth เมื่อตั้งค่า env |
| 2 | ผู้ใช้ร้าน A อ่านข้อมูลร้าน B ไม่ได้ | Automated `TC-02` + RLS Policy ใน `001_multi_tenant_saas.sql` | ผ่าน (Unit + SQL) | ต้องรันทดสอบซ้ำบน Staging Supabase 2 บัญชี |
| 3 | ผู้ใช้ร้าน A แก้ไขข้อมูลร้าน B ไม่ได้ | Automated `TC-03` + RLS Policy | ผ่าน (Unit + SQL) | แยก `storeId` ทุกตารางและ IndexedDB key |
| 4 | เพิ่มสินค้าและค้นหาด้วยบาร์โค้ด | Automated `TC-04` (รวมบาร์โค้ดแพ็กและเลข 0 นำหน้า) | **ผ่าน (Automated)** | ตรวจสอบ GTIN Check Digit สำเร็จ |
| 5 | เพิ่มสินค้าที่ไม่มีในฐานข้อมูลกลาง | Automated `TC-05` + Privacy Strip Test | **ผ่าน (Automated)** | ตัดราคาทุน/ราคาขาย/สต็อกออกก่อนส่งชุมชน |
| 6 | นำเข้าไฟล์ที่มีข้อมูลสินค้าซ้ำ | Automated `TC-06` | **ผ่าน (Automated)** | แยก Valid / Duplicate / Error ถูกต้อง |
| 7 | ขายสินค้าแบบชั่งน้ำหนัก (หมู 160฿ ซื้อ 50฿ = 312.5g) | Automated `TC-07` | **ผ่าน (Automated)** | ตัดสต็อก 10.0000 -> 9.6875 กก. แม่นยำ |
| 8 | ขายสินค้าแบบแพ็กและรายชิ้นกองสต็อกเดียวกัน | Automated `TC-08` | **ผ่าน (Automated)** | รับ 10 แพ็ก (120 ขวด) ขาย 1 แพ็ก + 3 ขวด เหลือ 105 ขวด |
| 9 | ขายสินค้าเมื่อสต็อกไม่เพียงพอ | Automated `TC-09` | **ผ่าน (Automated)** | บล็อกเมื่อตั้งค่าไม่ให้ติดลบ / เตือนเมื่ออนุญาต |
| 10 | คืนสินค้าและตรวจสอบสต็อก | Automated `TC-10` | **ผ่าน (Automated)** | บังคับระบุเหตุผลและคืนสต็อกอัตโนมัติ |
| 11 | เปลี่ยนราคาทุนแล้วข้อมูลกำไรย้อนหลังไม่เปลี่ยน | Automated `TC-11` | **ผ่าน (Automated)** | Snapshot ต้นทุน ณ เวลาขายคงที่ 30.00 บาท |
| 12 | พักบิลและเรียกบิลกลับ | Code Verification (`StoreContext` + `ParkedBillsModal`) | ผ่าน (Code) | รองรับหลายบิลพร้อมเก็บลง IndexedDB |
| 13 | รับเงินและคำนวณเงินทอน (หน่วยสตางค์) | Automated `TC-13` | **ผ่าน (Automated)** | แม่นยำระดับสตางค์ รองรับแบ่งจ่ายหลายช่องทาง |
| 14 | เปิดกะและปิดกะ + จ่ายเงินสดระหว่างกะ | Code Verification (`StoreContext` + `ReportsView`) | ผ่าน (Code) | บันทึกประวัติปิดกะและส่วนต่างเงินสด |
| 15 | อินเทอร์เน็ตขาดระหว่างบันทึกการขาย | Automated `TC-15` (`queueOfflineOperation`) | **ผ่าน (Automated)** | บันทึกลง IndexedDB Sync Queue และซิงก์เมื่อออนไลน์ |
| 16 | ส่งคำขอบันทึกการขายซ้ำ (Idempotency) | Automated `TC-16` | **ผ่าน (Automated)** | ไม่สร้างบิลซ้ำและไม่ตัดสต็อกซ้ำ |
| 17 | ขายสินค้าพร้อมกันจากหลายอุปกรณ์ | SQL `FOR UPDATE` ใน `record_sale_atomic` + Sync Conflict | ออกแบบ/เขียน SQL แล้ว | ต้องทดสอบ Load/Concurrency จริงบน Staging Supabase |
| 18 | รายงานยอดขายและ Smart Assistant ตรงกับรายการจริง | Automated `TC-18` | **ผ่าน (Automated)** | ยอดขาย กำไร สินค้าใกล้หมด ตรง 100% |
| 19 | พนักงานเปิดเมนูที่ไม่มีสิทธิ์ไม่ได้ & ห้ามเลื่อนสิทธิ์เอง | Automated `TC-19` + PIN SHA-256 | **ผ่าน (Automated)** | Cashier เข้า Reports/Settings/SuperAdmin ไม่ได้ |
| 20 | แพ็กเกจหมดอายุแล้วข้อมูลไม่สูญหาย | Automated `TC-20` | **ผ่าน (Automated)** | ลดสิทธิ์เป็น Free แต่ส่งออกข้อมูลได้ครบ |
| 21 | การส่งออกและกู้คืนข้อมูล (JSON/CSV) | Code Verification (`exportStoreBackup`/`restoreStoreBackup`) | ผ่าน (Code) | ไม่ส่งออก Hash PIN และตรวจ schemaVersion ก่อนกู้ |
| 22 | ความถูกต้องหน้าจอมือถือ (320px–1920px) | CSS Responsive + Touch Target >=44px | ตรวจระดับ CSS | ยังไม่ได้ทดสอบบนเครื่อง iPhone/Android จริง |
| 23 | ตรวจสอบปุ่มและลิงก์ทุกหน้า | Code Review + Zero Dead Buttons | ผ่าน (Code) | ทุกปุ่มเชื่อมต่อ Handler จริง |
| 24 | Empty State, Error State, Loading Skeleton | Code Review (`ErrorBoundary`, `ViewFallback`, Empty States) | ผ่าน (Code) | ภาษาไทยเป็นธรรมชาติทุกหน้า |
| 25 | Build & Deployment Configuration | `npm run build` + `vercel.json` + `api/keepalive.js` | **ผ่าน (Build)** | พร้อม Deploy ขึ้น Staging เพื่อทดสอบจริง |
