# PARUAY PRODUCT HUB — Product Data & Quality Report

> **หลักการรายงาน:** รายงานเฉพาะจำนวนข้อมูลที่รวบรวมและตรวจสอบได้จริงเท่านั้น ไม่นับรวมแม่แบบสินค้าที่ไม่มีบาร์โค้ดเป็น "สินค้าผ่านการตรวจสอบบาร์โค้ด" และแยกข้อมูล Open Data ออกจากข้อมูลกรรมสิทธิ์และข้อมูลส่วนตัวของร้านค้าอย่างเด็ดขาด

---

## 1. สรุปตัวเลขข้อมูลสินค้าจริงปัจจุบัน (Verified Metrics)

| ประเภทชุดข้อมูล | จำนวนจริง | รูปแบบบาร์โค้ด | สถานะการตรวจสอบ | แหล่งที่มา / License |
|---|---:|---|---|---|
| **External Open Data (ไทย)** | **387 รายการ** | Global GTIN แท้ 100% (EAN-13 / EAN-8 / UPC-A ผ่าน GS1 Check Digit) | `barcode_available` (ตรวจรูปแบบบาร์โค้ดแล้ว · **ยังไม่ตรวจเทียบฉลากจริง**) | Open Food Facts API v2 (`ODbL 1.0` · รูปภาพ `CC BY-SA 4.0`) |
| — ในจำนวนนี้เป็นรหัสไทย GS1 `885...` | **264 รายการ** | EAN-13 ขึ้นต้นด้วย `885` | `barcode_available` | Open Food Facts API v2 (`ODbL 1.0`) |
| — ในจำนวนนี้มีชื่อภาษาไทย | **245 รายการ** | Global GTIN | `barcode_available` | Open Food Facts API v2 (`ODbL 1.0`) |
| — ในจำนวนนี้มีรูปภาพสินค้าจริง | **379 รายการ** | Global GTIN | รูปจาก Open Food Facts (`CC BY-SA 4.0`) | `images.openfoodfacts.org` |
| **Starter Templates (แม่แบบทั่วไป)** | **40 รายการ** | **ไม่มี GTIN** (ตั้งใจเว้นว่าง ไม่สร้างบาร์โค้ดปลอม) | `starter_template` (รอเจ้าของร้านผูกบาร์โค้ดจริง) | PARUAY Platform Template |
| **Local Store Barcode Templates (`20...`)** | **10 รายการ** | GS1 In-Store Prefix `20...` (EAN-13 ผ่าน Check Digit สำหรับของสด/แบ่งขาย) | `local_product` (ใช้ภายในร้านเท่านั้น) | PARUAY In-Store Template |
| **Verified Products (ตรวจเทียบฉลากจริง)** | **0 รายการ** | — | `verified` (เริ่มนับจาก 0 อย่างซื่อสัตย์) | PARUAY / Community Moderation |
| **รวมทั้งหมดในคลังกลาง (แยกแท็บชัดเจน)** | **437 รายการ** | มี Global GTIN จริง 387 · รหัสร้าน 10 · แม่แบบไม่มีรหัส 40 | แยกแสดงผล 4 แท็บใน `ProductHubView.jsx` | แยกแหล่งข้อมูลและ License ครบทุกแถว |

---

## 2. กระบวนการนำเข้าและคัดกรองข้อมูล (`scripts/import-off-thailand.mjs`)

- **API ที่ใช้:** `https://world.openfoodfacts.org/api/v2/search` (`countries_tags_en=thailand` + หมวดหมู่สินค้าไทย เช่น `beverages`, `snacks`, `noodles`, `dairies`, `sauces`, `waters`, `biscuits-and-cakes`, `sodas`)
- **การคัดกรองคุณภาพอัตโนมัติ:**
  - ตรวจ GS1 Check Digit ด้วย `inspectBarcode()` (`src/utils/barcode.js`) — ปฏิเสธรหัสผิดรูปแบบและปฏิเสธรหัสในร้าน `20...`
  - ตัดรายการที่ไม่มีชื่อสินค้าออก (rejected no name: 11 รายการ)
  - ตัดรายการบาร์โค้ดซ้ำออก (rejected duplicate: 174 รายการ)
  - จัดเรียงรหัสไทย `885...` ที่มีชื่อภาษาไทยขึ้นด้านบนเพื่อความสะดวกของร้านค้าไทย
- **หมายเหตุ Rate Limit / Transient 503:** ระหว่างการดึงข้อมูล Open Food Facts มีการตอบ `HTTP 503` ในบางหมวด (5 จาก 12 buckets ถูกข้ามอย่างปลอดภัยด้วย retry + backoff) จึงได้ข้อมูลสุทธิ **387 รายการ** ในรอบนี้ (สามารถรัน `node scripts/import-off-thailand.mjs` ซ้ำเพื่อ merge เพิ่มเป็น 500–1,000+ รายการได้โดยไม่ทับของเดิม)

---

## 3. Compliance, Privacy & Attribution

1. **การแยก Open Data (`ODbL 1.0`):** ข้อมูล Open Food Facts แยกเก็บในไฟล์เฉพาะ `src/data/openFoodFactsThailand.js` พร้อมฟิลด์ `dataSource: 'open_food_facts'`, `license: 'ODbL 1.0'`, `imageLicense: 'CC BY-SA 4.0'`, `shareAlike: true` และแสดงข้อความอ้างอิง `"ข้อมูลจาก Open Food Facts (ODbL 1.0)"` ชัดเจนใน UI
2. **ห้ามนำข้อมูลความลับร้านค้าเข้าคลังกลาง:** ฟังก์ชัน `submitCommunityProduct()` ใช้ Allow-list เฉพาะชื่อสินค้า ยี่ห้อ ขนาด หน่วย หมวดหมู่ และบาร์โค้ดสากล **ตัด `costPrice`, `sellPrice`, `stock`, `sales`, `supplier` ทิ้ง 100%** (ยืนยันด้วย Unit Test `TC-04 & TC-05`)
3. **ไม่สร้างบาร์โค้ดแบรนด์ปลอม และไม่ Scrape เว็บค้าปลีกที่ไม่อนุญาต:** ตรวจสอบครบ 387 รายการแล้วผ่าน GTIN Check Digit 100% (`TC-23`)

---

## 4. ลำดับการค้นหาบาร์โค้ด (Waterfall Lookup) และ Data Quality Dashboard

1. ค้นหาจากสินค้าในร้าน (รองรับทั้งบาร์โค้ดชิ้นเดี่ยวและบาร์โค้ดแพ็ก/ลัง)
2. ค้นหาจากแคชในเครื่อง (`IndexedDB`)
3. ค้นหาจากคลังชุมชนที่อนุมัติแล้ว และชุดข้อมูล Open Food Facts ไทยแบบออฟไลน์ (**387 รายการทันทีไม่ต้องรอเน็ต**)
4. ค้นหาออนไลน์จาก Open Food Facts API v2 (เมื่อต่อเน็ต)
5. อ่านฉลากด้วย OCR หรือกรอกด้วยตนเอง / เก็บเข้าคิวเติมข้อมูลทีหลัง (`BulkScanModal.jsx`)

ในหน้า **คลังสินค้ากลาง → แท็บ "คุณภาพข้อมูล"** เจ้าของร้านและผู้ดูแลสามารถดูตัวเลขจริงได้ทันที ได้แก่ จำนวนสินค้ารวม, จำนวนที่มีบาร์โค้ดสากลถูกต้อง (387), จำนวนที่ตรวจเทียบฉลากจริงแล้ว (0), อัตราค้นหาเจอ (`Hit Rate %`), และรายการบาร์โค้ดที่ร้านค้ายิงหาแล้วไม่พบล่าสุดเพื่อกดส่งเข้าคลังชุมชนได้ทันที
