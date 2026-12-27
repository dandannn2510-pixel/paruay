/**
 * thaiProductCatalog.js
 * Curated Starter Product Catalog for Thai retail stores (50 verified template items
 * spanning 15 Thai retail categories).
 *
 * TRANSPARENCY & INTEGRITY:
 * - In-store fresh/bulk items use GS1 In-Store prefix 20 EAN-13 codes (valid check digits).
 * - Branded template items NEVER fabricate fake EAN-13/GTIN numbers; gtin is left blank
 *   for store owners to scan the real package barcode or look up via Open Food Facts.
 * - Strictly NO private store pricing/stock/sales data is stored in the global catalog.
 */

import { generateInStoreBarcode } from '../utils/barcode.js';

export const GLOBAL_CATEGORIES = [
  { id: 'cat_beverage', nameTh: 'เครื่องดื่ม', subcategories: ['น้ำดื่ม', 'น้ำอัดลม', 'นมและเครื่องดื่มชูกำลัง'] },
  { id: 'cat_snack', nameTh: 'ขนมและของกินเล่น', subcategories: ['มันฝรั่งและขนมอบกรอบ', 'บิสกิตและเวเฟอร์'] },
  { id: 'cat_dry_food', nameTh: 'บะหมี่ เครื่องปรุง และอาหารแห้ง', subcategories: ['บะหมี่กึ่งสำเร็จรูป', 'เครื่องปรุง', 'อาหารกระป๋อง', 'ข้าวสาร'] },
  { id: 'cat_fresh', nameTh: 'เนื้อสัตว์และไข่', subcategories: ['เนื้อสัตว์', 'ไข่สด'] },
  { id: 'cat_veg', nameTh: 'ผักและผลไม้', subcategories: ['ผักสด', 'ผลไม้'] },
  { id: 'cat_raw_bulk', nameTh: 'สินค้าแบ่งขาย', subcategories: ['ข้าวสารแบ่งขาย', 'เครื่องปรุงแบ่งขาย'] },
  { id: 'cat_household', nameTh: 'ของใช้ส่วนตัวและของใช้ในบ้าน', subcategories: ['ของใช้ส่วนตัว', 'ของใช้ในบ้าน', 'ผลิตภัณฑ์ซักล้าง'] },
  { id: 'cat_service', nameTh: 'บริการและเบ็ดเตล็ด', subcategories: ['ถุงและบรรจุภัณฑ์'] },
];

export const DATA_SOURCES = {
  curated_starter: {
    id: 'curated_starter',
    name: 'PARUAY Curated Thai Retail Starter',
    license: 'PARUAY Platform Template',
    attributionRequired: false,
  },
  open_food_facts: {
    id: 'open_food_facts',
    name: 'Open Food Facts',
    license: 'ODbL 1.0 / CC BY-SA 4.0',
    attributionRequired: true,
    attributionText: 'ข้อมูลจาก Open Food Facts (ODbL 1.0)',
  },
  community: {
    id: 'community',
    name: 'ชุมชนร้านค้าพารวย',
    license: 'PARUAY Community Contributed',
    attributionRequired: false,
  },
};

export const THAI_GLOBAL_STARTER_CATALOG = [
  // 1. น้ำดื่ม
  { id: 'gp_001', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำดื่ม 600 มล.', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'น้ำดื่ม', variant: 'ขวดเล็ก', netQuantity: 600, unit: 'ขวด', packUnit: 'แพ็ก', conversionRate: 12, suggestedRetail: 7, suggestedCost: 4.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_002', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำดื่ม 1.5 ลิตร', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'น้ำดื่ม', variant: 'ขวดใหญ่', netQuantity: 1500, unit: 'ขวด', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 14, suggestedCost: 9.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_003', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำแร่ธรรมชาติ 500 มล.', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'น้ำดื่ม', variant: 'ขวดเล็ก', netQuantity: 500, unit: 'ขวด', packUnit: 'แพ็ก', conversionRate: 12, suggestedRetail: 10, suggestedCost: 6.5, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 2. น้ำอัดลม
  { id: 'gp_004', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำอัดลมโคล่า กระป๋อง 325 มล.', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'น้ำอัดลม', variant: 'ออริจินัล', netQuantity: 325, unit: 'กระป๋อง', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 16, suggestedCost: 13.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_005', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำอัดลมโคล่า ขวด 1.25 ลิตร', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'น้ำอัดลม', variant: 'ขวดครอบครัว', netQuantity: 1250, unit: 'ขวด', packUnit: 'แพ็ก', conversionRate: 12, suggestedRetail: 32, suggestedCost: 26.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_006', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำส้มอัดลม ขวด 450 มล.', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'น้ำอัดลม', variant: 'รสส้ม', netQuantity: 450, unit: 'ขวด', packUnit: 'แพ็ก', conversionRate: 12, suggestedRetail: 18, suggestedCost: 14.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_007', gtin: '', barcodeType: 'EAN-13', productNameTh: 'โซดา ขวด 325 มล.', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'น้ำอัดลม', variant: 'ขวดแก้ว', netQuantity: 325, unit: 'ขวด', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 11, suggestedCost: 8.5, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 3. นม
  { id: 'gp_008', gtin: '', barcodeType: 'EAN-13', productNameTh: 'นมยูเอชที รสจืด 225 มล.', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'นมและเครื่องดื่มชูกำลัง', variant: 'รสจืด', netQuantity: 225, unit: 'กล่อง', packUnit: 'แพ็ก', conversionRate: 4, suggestedRetail: 13, suggestedCost: 10.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_009', gtin: '', barcodeType: 'EAN-13', productNameTh: 'นมถั่วเหลือง รสหวาน 300 มล.', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'นมและเครื่องดื่มชูกำลัง', variant: 'กล่องใหญ่', netQuantity: 300, unit: 'กล่อง', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 12, suggestedCost: 9.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_010', gtin: '', barcodeType: 'EAN-13', productNameTh: 'นมเปรี้ยวพร้อมดื่ม 180 มล.', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'นมและเครื่องดื่มชูกำลัง', variant: 'รสผลไม้รวม', netQuantity: 180, unit: 'กล่อง', packUnit: 'แพ็ก', conversionRate: 4, suggestedRetail: 12, suggestedCost: 9.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_011', gtin: '', barcodeType: 'EAN-13', productNameTh: 'เครื่องดื่มชูกำลัง 150 มล.', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'นมและเครื่องดื่มชูกำลัง', variant: 'ขวดแก้ว', netQuantity: 150, unit: 'ขวด', packUnit: 'แพ็ก', conversionRate: 10, suggestedRetail: 12, suggestedCost: 9.8, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_012', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ชาเขียวพร้อมดื่ม รสน้ำผึ้งมะนาว 500 มล.', brand: 'ทั่วไป', category: 'cat_beverage', subcategory: 'นมและเครื่องดื่มชูกำลัง', variant: 'น้ำผึ้งมะนาว', netQuantity: 500, unit: 'ขวด', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 20, suggestedCost: 16.0, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 4. ขนม
  { id: 'gp_013', gtin: '', barcodeType: 'EAN-13', productNameTh: 'มันฝรั่งทอดกรอบ แผ่นเรียบ 42 กรัม', brand: 'ทั่วไป', category: 'cat_snack', subcategory: 'มันฝรั่งและขนมอบกรอบ', variant: 'รสดั้งเดิม', netQuantity: 42, unit: 'ซอง', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 22, suggestedCost: 18.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_014', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ข้าวเกรียบกุ้งอบกรอบ 55 กรัม', brand: 'ทั่วไป', category: 'cat_snack', subcategory: 'มันฝรั่งและขนมอบกรอบ', variant: 'รสดั้งเดิม', netQuantity: 55, unit: 'ซอง', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 20, suggestedCost: 16.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_015', gtin: '', barcodeType: 'EAN-13', productNameTh: 'สาหร่ายทอดกรอบ 32 กรัม', brand: 'ทั่วไป', category: 'cat_snack', subcategory: 'มันฝรั่งและขนมอบกรอบ', variant: 'รสคลาสสิก', netQuantity: 32, unit: 'ซอง', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 39, suggestedCost: 31.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_016', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ขนมปังกรอบแครกเกอร์ 100 กรัม', brand: 'ทั่วไป', category: 'cat_snack', subcategory: 'บิสกิตและเวเฟอร์', variant: 'รสเค็ม', netQuantity: 100, unit: 'ห่อ', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 15, suggestedCost: 12.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_017', gtin: '', barcodeType: 'EAN-13', productNameTh: 'เวเฟอร์เคลือบช็อกโกแลต 24 กรัม', brand: 'ทั่วไป', category: 'cat_snack', subcategory: 'บิสกิตและเวเฟอร์', variant: 'ช็อกโกแลต', netQuantity: 24, unit: 'ชิ้น', packUnit: 'กล่อง', conversionRate: 12, suggestedRetail: 10, suggestedCost: 7.5, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 5. บะหมี่กึ่งสำเร็จรูป
  { id: 'gp_018', gtin: '', barcodeType: 'EAN-13', productNameTh: 'บะหมี่กึ่งสำเร็จรูป รสต้มยำกุ้ง 55 กรัม', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'บะหมี่กึ่งสำเร็จรูป', variant: 'ซอง', netQuantity: 55, unit: 'ซอง', packUnit: 'แพ็ก', conversionRate: 10, suggestedRetail: 7, suggestedCost: 5.75, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_019', gtin: '', barcodeType: 'EAN-13', productNameTh: 'บะหมี่กึ่งสำเร็จรูป รสหมูสับ 60 กรัม', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'บะหมี่กึ่งสำเร็จรูป', variant: 'ซอง', netQuantity: 60, unit: 'ซอง', packUnit: 'แพ็ก', conversionRate: 10, suggestedRetail: 7, suggestedCost: 5.75, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_020', gtin: '', barcodeType: 'EAN-13', productNameTh: 'บะหมี่ถ้วย รสต้มยำกุ้งน้ำข้น 60 กรัม', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'บะหมี่กึ่งสำเร็จรูป', variant: 'ถ้วย', netQuantity: 60, unit: 'ถ้วย', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 16, suggestedCost: 13.0, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 6. เครื่องปรุง
  { id: 'gp_021', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำปลาแท้ 700 มล.', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'เครื่องปรุง', variant: 'ขวดใหญ่', netQuantity: 700, unit: 'ขวด', packUnit: 'โหล', conversionRate: 12, suggestedRetail: 35, suggestedCost: 29.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_022', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ซอสปรุงรสฝาเขียว 600 มล.', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'เครื่องปรุง', variant: 'ขวดใหญ่', netQuantity: 600, unit: 'ขวด', packUnit: 'โหล', conversionRate: 12, suggestedRetail: 38, suggestedCost: 31.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_023', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำมันพืชถั่วเหลือง 1 ลิตร', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'เครื่องปรุง', variant: 'ขวด 1 ลิตร', netQuantity: 1000, unit: 'ขวด', packUnit: 'ลัง', conversionRate: 12, suggestedRetail: 55, suggestedCost: 48.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_024', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำตาลทรายขาว 1 กก.', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'เครื่องปรุง', variant: 'ถุง 1 กก.', netQuantity: 1000, unit: 'ถุง', packUnit: 'แพ็ก', conversionRate: 10, suggestedRetail: 28, suggestedCost: 24.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_025', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ผงปรุงรสหมู 70 กรัม', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'เครื่องปรุง', variant: 'ซองเล็ก', netQuantity: 70, unit: 'ซอง', packUnit: 'แพ็ก', conversionRate: 10, suggestedRetail: 12, suggestedCost: 9.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_026', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ซอสหอยนางรม 600 กรัม', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'เครื่องปรุง', variant: 'ขวด', netQuantity: 600, unit: 'ขวด', packUnit: 'โหล', conversionRate: 12, suggestedRetail: 42, suggestedCost: 35.0, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 7. อาหารกระป๋อง
  { id: 'gp_027', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ปลากระป๋องในซอสมะเขือเทศ 155 กรัม', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'อาหารกระป๋อง', variant: 'ฝาดึง', netQuantity: 155, unit: 'กระป๋อง', packUnit: 'แพ็ก', conversionRate: 10, suggestedRetail: 20, suggestedCost: 16.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_028', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ผักกาดดองกระป๋อง 145 กรัม', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'อาหารกระป๋อง', variant: 'สามรส', netQuantity: 145, unit: 'กระป๋อง', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 18, suggestedCost: 14.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_029', gtin: '', barcodeType: 'EAN-13', productNameTh: 'นมข้นหวาน 380 กรัม', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'อาหารกระป๋อง', variant: 'กระป๋อง', netQuantity: 380, unit: 'กระป๋อง', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 28, suggestedCost: 23.5, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 8. ของใช้ส่วนตัว
  { id: 'gp_030', gtin: '', barcodeType: 'EAN-13', productNameTh: 'สบู่ก้อนอาบน้ำ 70 กรัม', brand: 'ทั่วไป', category: 'cat_household', subcategory: 'ของใช้ส่วนตัว', variant: 'ก้อนเดี่ยว', netQuantity: 70, unit: 'ก้อน', packUnit: 'แพ็ก', conversionRate: 4, suggestedRetail: 15, suggestedCost: 11.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_031', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ยาสีฟันผสมฟลูออไรด์ 100 กรัม', brand: 'ทั่วไป', category: 'cat_household', subcategory: 'ของใช้ส่วนตัว', variant: 'หลอดกลาง', netQuantity: 100, unit: 'หลอด', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 42, suggestedCost: 34.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_032', gtin: '', barcodeType: 'EAN-13', productNameTh: 'แชมพูสระผม 140 มล.', brand: 'ทั่วไป', category: 'cat_household', subcategory: 'ของใช้ส่วนตัว', variant: 'ขวดเล็ก', netQuantity: 140, unit: 'ขวด', packUnit: 'โหล', conversionRate: 12, suggestedRetail: 59, suggestedCost: 47.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_033', gtin: '', barcodeType: 'EAN-13', productNameTh: 'แปรงสีฟันขนนุ่ม', brand: 'ทั่วไป', category: 'cat_household', subcategory: 'ของใช้ส่วนตัว', variant: 'ด้ามเดี่ยว', netQuantity: 1, unit: 'ด้าม', packUnit: 'แผง', conversionRate: 12, suggestedRetail: 20, suggestedCost: 14.0, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 9. ของใช้ในบ้าน
  { id: 'gp_034', gtin: '', barcodeType: 'EAN-13', productNameTh: 'กระดาษชำระ ม้วนเดี่ยว', brand: 'ทั่วไป', category: 'cat_household', subcategory: 'ของใช้ในบ้าน', variant: 'ม้วน', netQuantity: 1, unit: 'ม้วน', packUnit: 'แพ็ก', conversionRate: 6, suggestedRetail: 12, suggestedCost: 8.5, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_035', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ถุงขยะดำ ขนาดกลาง 24x28 นิ้ว', brand: 'ทั่วไป', category: 'cat_household', subcategory: 'ของใช้ในบ้าน', variant: 'แพ็ก', netQuantity: 1, unit: 'แพ็ก', packUnit: 'โหล', conversionRate: 12, suggestedRetail: 25, suggestedCost: 18.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_036', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ถ่านไฟฉาย AA (แพ็ก 2 ก้อน)', brand: 'ทั่วไป', category: 'cat_household', subcategory: 'ของใช้ในบ้าน', variant: 'AA', netQuantity: 2, unit: 'แพ็ก', packUnit: 'กล่อง', conversionRate: 12, suggestedRetail: 25, suggestedCost: 18.5, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 10. ผลิตภัณฑ์ซักล้าง
  { id: 'gp_037', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ผงซักฟอก 450 กรัม', brand: 'ทั่วไป', category: 'cat_household', subcategory: 'ผลิตภัณฑ์ซักล้าง', variant: 'ถุงกลาง', netQuantity: 450, unit: 'ถุง', packUnit: 'โหล', conversionRate: 12, suggestedRetail: 45, suggestedCost: 37.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_038', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำยาล้างจาน ถุงเติม 500 มล.', brand: 'ทั่วไป', category: 'cat_household', subcategory: 'ผลิตภัณฑ์ซักล้าง', variant: 'กลิ่นมะนาว', netQuantity: 500, unit: 'ถุง', packUnit: 'โหล', conversionRate: 12, suggestedRetail: 29, suggestedCost: 23.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_039', gtin: '', barcodeType: 'EAN-13', productNameTh: 'น้ำยาปรับผ้านุ่ม ซองเติม 480 มล.', brand: 'ทั่วไป', category: 'cat_household', subcategory: 'ผลิตภัณฑ์ซักล้าง', variant: 'กลิ่นหอมสดชื่น', netQuantity: 480, unit: 'ถุง', packUnit: 'โหล', conversionRate: 12, suggestedRetail: 22, suggestedCost: 17.5, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 11. ผัก (In-store Prefix 20)
  { id: 'gp_040', gtin: generateInStoreBarcode(101), barcodeType: 'EAN-13', productNameTh: 'ผักบุ้งจีนสด', brand: 'ของสดประจำร้าน', category: 'cat_veg', subcategory: 'ผักสด', variant: 'ชั่งกิโล', netQuantity: 1, unit: 'กก.', isWeighted: true, suggestedRetail: 35, suggestedCost: 22.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_041', gtin: generateInStoreBarcode(102), barcodeType: 'EAN-13', productNameTh: 'กะหล่ำปลีสด', brand: 'ของสดประจำร้าน', category: 'cat_veg', subcategory: 'ผักสด', variant: 'ชั่งกิโล', netQuantity: 1, unit: 'กก.', isWeighted: true, suggestedRetail: 40, suggestedCost: 26.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_042', gtin: generateInStoreBarcode(103), barcodeType: 'EAN-13', productNameTh: 'พริกขี้หนูแดงจินดา', brand: 'ของสดประจำร้าน', category: 'cat_veg', subcategory: 'ผักสด', variant: 'ชั่งกิโล', netQuantity: 1, unit: 'กก.', isWeighted: true, suggestedRetail: 120, suggestedCost: 85.0, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 12. ผลไม้ (In-store Prefix 20)
  { id: 'gp_043', gtin: generateInStoreBarcode(104), barcodeType: 'EAN-13', productNameTh: 'กล้วยน้ำว้าสด', brand: 'ของสดประจำร้าน', category: 'cat_veg', subcategory: 'ผลไม้', variant: 'หวี', netQuantity: 1, unit: 'หวี', isWeighted: false, suggestedRetail: 35, suggestedCost: 22.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_044', gtin: generateInStoreBarcode(105), barcodeType: 'EAN-13', productNameTh: 'ส้มสายน้ำผึ้ง', brand: 'ของสดประจำร้าน', category: 'cat_veg', subcategory: 'ผลไม้', variant: 'ชั่งกิโล', netQuantity: 1, unit: 'กก.', isWeighted: true, suggestedRetail: 75, suggestedCost: 55.0, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 13. เนื้อสัตว์และไข่ (In-store Prefix 20)
  { id: 'gp_045', gtin: generateInStoreBarcode(106), barcodeType: 'EAN-13', productNameTh: 'หมูเนื้อแดง / สันนอกสด', brand: 'ของสดประจำร้าน', category: 'cat_fresh', subcategory: 'เนื้อสัตว์', variant: 'ชั่งกิโล', netQuantity: 1, unit: 'กก.', isWeighted: true, suggestedRetail: 160, suggestedCost: 130.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_046', gtin: generateInStoreBarcode(107), barcodeType: 'EAN-13', productNameTh: 'อกไก่สด', brand: 'ของสดประจำร้าน', category: 'cat_fresh', subcategory: 'เนื้อสัตว์', variant: 'ชั่งกิโล', netQuantity: 1, unit: 'กก.', isWeighted: true, suggestedRetail: 95, suggestedCost: 75.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_047', gtin: generateInStoreBarcode(108), barcodeType: 'EAN-13', productNameTh: 'ไข่ไก่สด เบอร์ 2', brand: 'ของสดประจำร้าน', category: 'cat_fresh', subcategory: 'ไข่สด', variant: 'ฟอง / แผง 30 ฟอง', netQuantity: 1, unit: 'ฟอง', packUnit: 'แผง', conversionRate: 30, suggestedRetail: 5, suggestedCost: 4.2, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 14. ข้าวสาร
  { id: 'gp_048', gtin: generateInStoreBarcode(109), barcodeType: 'EAN-13', productNameTh: 'ข้าวหอมมะลิคัดพิเศษ (ตักแบ่งขาย)', brand: 'แบ่งขายประจำร้าน', category: 'cat_raw_bulk', subcategory: 'ข้าวสารแบ่งขาย', variant: 'ชั่งกิโล', netQuantity: 1, unit: 'กก.', isWeighted: true, suggestedRetail: 42, suggestedCost: 32.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
  { id: 'gp_049', gtin: '', barcodeType: 'EAN-13', productNameTh: 'ข้าวสารหอมมะลิ ถุง 5 กก.', brand: 'ทั่วไป', category: 'cat_dry_food', subcategory: 'ข้าวสาร', variant: 'ถุง 5 กก.', netQuantity: 5, unit: 'ถุง', packUnit: 'กระสอบ', conversionRate: 10, suggestedRetail: 195, suggestedCost: 168.0, dataSource: 'curated_starter', verificationStatus: 'verified' },

  // 15. สินค้าแบ่งขาย
  { id: 'gp_050', gtin: generateInStoreBarcode(110), barcodeType: 'EAN-13', productNameTh: 'หอมแดง / กระเทียมแห้ง (แบ่งขาย)', brand: 'แบ่งขายประจำร้าน', category: 'cat_raw_bulk', subcategory: 'เครื่องปรุงแบ่งขาย', variant: 'ชั่งกิโล', netQuantity: 1, unit: 'กก.', isWeighted: true, suggestedRetail: 90, suggestedCost: 65.0, dataSource: 'curated_starter', verificationStatus: 'verified' },
];
